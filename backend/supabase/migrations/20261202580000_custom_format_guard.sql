-- Krono · cambiar de o hacia formato personalizado exige un fixture vacío
-- Alcance: un guardia en `public.update_tournament`. Entrar al formato personalizado con partidos
-- ya cargados dejaría dos cuadros superpuestos en el mismo mapa (la tarjeta de grupo y el nodo
-- personalizado nacen en la misma columna); salir del personalizado con cruces cargados deja
-- partidos que ningún motor va a volver a dibujar. Las dos transiciones se rechazan hasta que el
-- fixture esté vacío.
--
-- Normativo:
--   * docs/SCOPE-V1.md §11 — «cuando el torneo está en formato personalizado el fixture está
--     personalizado»: un mapa no puede mostrar dos cuadros a la vez.
--   * docs/SCOPE-V1.md §1 — los formatos automáticos siguen intercambiándose como antes; el
--     reemplazo del cuadro lo resuelve `generate_fixture(..., p_replace => true)`.
--
-- Decisiones:
--   * **El guardia no toca el intercambio entre formatos automáticos.** Pasar de round robin a
--     grupos + playoff con partidos cargados sigue permitido: el generador reemplaza el cuadro y
--     se niega si hay resultados (`KR042`). Lo que se bloquea es la frontera del personalizado,
--     que no tiene generador que reemplace nada.
--   * **Vaciar el fixture personalizado es borrar sus cruces** desde el canva (uno por uno, con
--     `delete_custom_match`). No hay un borrado masivo que pudiera llevarse resultados.
--   * **El permiso se valida antes que el formato**: quien no administra recibe `KR013`, no un
--     mensaje sobre un torneo que no puede tocar.
--
-- Código de error nuevo (rango libre 040–049):
--   KR048  format_needs_empty_fixture — el torneo tiene partidos y el cambio toca el personalizado

create or replace function public.update_tournament(
  p_id uuid,
  p_name text,
  p_category public.tournament_category,
  p_format public.tournament_format,
  p_starts_on date default null,
  p_ends_on date default null,
  p_venue text default null
)
returns public.tournaments
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_name text := btrim(coalesce(p_name, ''));
  v_venue text := nullif(btrim(coalesce(p_venue, '')), '');
  v_current public.tournament_format;
  v_tournament public.tournaments;
begin
  if v_actor is null or not exists (select 1 from public.profiles p where p.id = v_actor) then
    raise exception 'not_authenticated' using errcode = 'KR012';
  end if;

  select t.format into v_current from public.tournaments t where t.id = p_id;
  if not found then
    raise exception 'tournament_not_found: %', p_id using errcode = 'KR007';
  end if;

  if not app.can_manage_tournament(p_id) then
    raise exception 'tournament_not_editable: %', p_id using errcode = 'KR013';
  end if;

  if char_length(v_name) < 3 or char_length(v_name) > 120 then
    raise exception 'tournament_name_invalid' using errcode = 'KR009';
  end if;

  if p_starts_on is not null and p_ends_on is not null and p_ends_on < p_starts_on then
    raise exception 'tournament_dates_invalid' using errcode = 'KR010';
  end if;

  if char_length(v_venue) > 120 then
    raise exception 'tournament_venue_too_long' using errcode = 'KR011';
  end if;

  -- La frontera del personalizado solo se cruza con el cuadro vacío: un mapa no muestra dos
  -- cuadros a la vez y no hay motor que reemplace los cruces a mano.
  if p_format is distinct from v_current
     and (p_format = 'custom' or v_current = 'custom')
     and exists (select 1 from public.matches m where m.tournament_id = p_id) then
    raise exception 'format_needs_empty_fixture: %', p_id using errcode = 'KR048';
  end if;

  update public.tournaments t
     set name = v_name,
         category = p_category,
         format = p_format,
         venue = v_venue,
         starts_on = p_starts_on,
         ends_on = p_ends_on
   where t.id = p_id
  returning * into v_tournament;

  return v_tournament;
end;
$$;

comment on function public.update_tournament(
  uuid,
  text,
  public.tournament_category,
  public.tournament_format,
  date,
  date,
  text
) is
  'Edición de los datos de un torneo por quien lo administra (dueño o staff admin). Corrige nombre, categoría, formato, fechas y sede; no toca slug, estado, dueño ni parámetros de plantel. Entrar o salir del formato personalizado exige un fixture vacío. Errores: KR007 torneo inexistente, KR009 nombre fuera de 3–120, KR010 ends_on < starts_on, KR011 sede de más de 120, KR012 sin sesión, KR013 sin permiso sobre el torneo, KR048 el cambio toca el personalizado y hay partidos. docs/SCOPE-V1.md §1 y §11.';

revoke all on function public.update_tournament(
  uuid,
  text,
  public.tournament_category,
  public.tournament_format,
  date,
  date,
  text
) from public, anon;
grant execute on function public.update_tournament(
  uuid,
  text,
  public.tournament_category,
  public.tournament_format,
  date,
  date,
  text
) to authenticated;
