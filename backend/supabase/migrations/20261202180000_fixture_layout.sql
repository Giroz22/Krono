-- Krono · posición de los cruces en el mapa y guardado del recorrido
-- Alcance: dos columnas de coordenadas en `matches`, un layout inicial al generar el fixture y la
-- RPC que persiste dónde dejó cada nodo el organizador.
--
-- Normativo:
--   * docs/SCOPE-V1.md §3 (Fixture) — el organizador decide qué equipo se enfrenta con quién y cómo
--     se lee el cuadro. El mapa es su herramienta, no un adorno.
--   * docs/ARCHITECTURE.md § Autorización — solo quien administra el torneo mueve nodos; el resto
--     ve el mapa en la posición en que quedó.
--
-- Decisiones:
--   * **La posición es un dato del torneo, no del navegador**: se guarda en `matches` y la ven
--     todos. Un mapa que se reacomoda en cada visita no sirve para mostrarle el torneo a nadie.
--   * El layout inicial es determinista —columnas por fase y ronda, filas por casilla—, así el
--     primer dibujo ya es legible antes de que alguien mueva nada.
--   * Guardar posiciones es un lote: el cliente manda las que cambiaron y el servidor las aplica
--     juntas. Nada de una llamada por nodo.
--
-- Códigos de error (rango 050–059):
--   KR007  tournament_not_found    — el torneo no existe
--   KR012  not_authenticated       — no hay sesión, o el actor no tiene perfil
--   KR013  tournament_not_editable — hay sesión, pero no administra este torneo
--   KR050  match_not_found         — un cruce del lote no existe en el torneo

alter table public.matches
  add column position_x integer not null default 40,
  add column position_y integer not null default 40;

comment on column public.matches.position_x is
  'Coordenada del nodo en el mapa del torneo. La mueve quien administra y la ven todos.';
comment on column public.matches.position_y is
  'Coordenada del nodo en el mapa del torneo.';

-- ---------------------------------------------------------------------------
-- Layout inicial: grupos en columnas a la izquierda, playoff a la derecha
-- ---------------------------------------------------------------------------

create or replace function app.fixture_layout(p_tournament_id uuid)
returns void
language sql
security definer
set search_path = public, pg_temp
as $$
  -- Los grupos se dibujan como una tarjeta por grupo con su lista de partidos; el playoff, como
  -- nodos. El desplazamiento horizontal deja la tarjeta a la izquierda y el cuadro a la derecha.
  with ordered as (
    select
      m.id,
      m.phase,
      m.group_name,
      m.round,
      m.slot,
      row_number() over (
        partition by m.phase, m.group_name
        order by m.round, m.slot
      ) as row_in_block
    from public.matches m
    where m.tournament_id = p_tournament_id
      -- Solo los que siguen en la posición inicial: el layout no pisa lo que ya movió alguien.
      and m.position_x = 40
      and m.position_y = 40
  )
  update public.matches m
     set position_x = case
           when o.phase = 'group' then
             40 + (case o.group_name when 'A' then 0 when 'B' then 1 when 'C' then 2 else 3 end) * 320
           when o.phase = 'playoff' then
             40 + 440 + (o.round - 1) * 280
           else 40
         end,
         position_y = 40 + (o.row_in_block - 1) * 124
    from ordered o
   where m.id = o.id;
$$;

comment on function app.fixture_layout(uuid) is
  'Reparte los cruces recién generados en columnas por grupo y ronda. Solo toca los que siguen en la posición inicial.';

revoke all on function app.fixture_layout(uuid) from public, anon, authenticated;

-- El generador se muda a `app`: el cuerpo no cambia, pero ahora la puerta pública reparte el
-- layout después de insertar. Se renombra en vez de duplicarlo.
alter function public.generate_fixture(uuid, boolean) set schema app;
alter function app.generate_fixture(uuid, boolean) rename to generate_fixture_core;
revoke all on function app.generate_fixture_core(uuid, boolean) from public, anon, authenticated;

create or replace function public.generate_fixture(
  p_tournament_id uuid,
  p_replace boolean default false
)
returns int
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_created int;
begin
  v_created := app.generate_fixture_core(p_tournament_id, p_replace);
  perform app.fixture_layout(p_tournament_id);
  return v_created;
end;
$$;

comment on function public.generate_fixture(uuid, boolean) is
  'Genera el fixture del torneo según su formato y lo reparte en el mapa. Reproducible: los equipos se ordenan por nombre. Errores: KR007, KR012, KR013, KR040, KR041, KR042. docs/SCOPE-V1.md §3.';

-- La puerta pública hereda los privilegios de la función anterior: hay que recortarlos otra vez.
revoke all on function public.generate_fixture(uuid, boolean) from public, anon;
grant execute on function public.generate_fixture(uuid, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- Guardar el recorrido
-- ---------------------------------------------------------------------------

create or replace function public.save_match_positions(
  p_tournament_id uuid,
  p_positions jsonb
)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_item jsonb;
  v_match uuid;
  v_updated int := 0;
begin
  if v_actor is null or not exists (select 1 from public.profiles p where p.id = v_actor) then
    raise exception 'not_authenticated' using errcode = 'KR012';
  end if;

  if not exists (select 1 from public.tournaments t where t.id = p_tournament_id) then
    raise exception 'tournament_not_found: %', p_tournament_id using errcode = 'KR007';
  end if;

  if not app.can_manage_tournament(p_tournament_id) then
    raise exception 'tournament_not_editable: %', p_tournament_id using errcode = 'KR013';
  end if;

  for v_item in select * from jsonb_array_elements(p_positions) loop
    v_match := (v_item ->> 'id')::uuid;

    if not exists (
      select 1 from public.matches m
      where m.id = v_match and m.tournament_id = p_tournament_id
    ) then
      raise exception 'match_not_found: %', v_match using errcode = 'KR050';
    end if;

    update public.matches m
       set position_x = greatest(0, (v_item ->> 'x')::int),
           position_y = greatest(0, (v_item ->> 'y')::int)
     where m.id = v_match;

    v_updated := v_updated + 1;
  end loop;

  return v_updated;
end;
$$;

comment on function public.save_match_positions(uuid, jsonb) is
  'Guarda en lote las posiciones de los nodos del mapa: [{"id": uuid, "x": int, "y": int}]. Solo quien administra el torneo. Errores: KR007, KR012, KR013, KR050. docs/SCOPE-V1.md §3.';

revoke all on function public.save_match_positions(uuid, jsonb) from public, anon;
grant execute on function public.save_match_positions(uuid, jsonb) to authenticated;
