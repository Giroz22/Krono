-- Krono · color de gorro del partido: un lado blanco y el otro negro
-- Alcance: una columna en `matches`, el reparto automático al generar el fixture, la RPC que lo
-- cambia a mano antes de que arranque, el parámetro nuevo en las dos RPCs del cruce personalizado y
-- la columna nueva al final de las dos vistas que muestran el partido. Ninguna tabla nueva.
--
-- Normativo:
--   * docs/SCOPE-V1.md §3 (Fixture) — el fixture es del torneo y el organizador decide cómo se lee
--     el cuadro; el color del gorro es parte de esa grilla, no del equipo.
--   * docs/SCOPE-V1.md §4.0 (Operación en vivo) — la mesa y la ficha pública muestran el partido
--     con lo que dice la base: qué lado viste blanco lo decide el partido, no la pantalla.
--   * docs/SCOPE-V1.md §11 (Fixture personalizado) — un cruce personalizado es un partido real:
--     comparte la mesa, el reloj, la programación y el color con cualquier otro cruce, y lo arma
--     quien administra el torneo (`app.can_manage_tournament`).
--   * docs/ARCHITECTURE.md § Autorización — la regla de permiso es `app.can_manage_tournament`, que
--     ya reúne dueño, staff `admin` y administración de plataforma. No se repite ni se reimplementa.
--   * docs/ARCHITECTURE.md § Autorización — no hay tabla nueva: la RLS que cubre esto es la de
--     `public.matches` (lectura por dueño, staff o torneo publicado y público; escritura solo por
--     RPC `security definer`).
--
-- Decisiones:
--   * **El color es del partido, no del equipo.** Una sola columna `white_side` de un enum de dos
--     valores: el otro lado viste negro. Dos columnas `white_team_id`/`black_team_id` serían el
--     mismo dato dos veces y podrían contradecirse después de mover equipos.
--   * **`home`/`away` siguen siendo los lados del marcador.** El color no reordena nada: `home`
--     sigue siendo el local en la lectura, el marcador y el acta. `white_side` solo dice cuál de
--     los dos se pone el gorro blanco.
--   * **El reparto automático es determinístico y equilibrado.** Al generar el fixture, cada partido
--     con los dos equipos conocidos le da el blanco al que hasta ese momento acumula menos partidos
--     de blanco (empate → `home`), recorriendo el cuadro en orden estable. Un lado sin resolver —una
--     siembra, un origen que todavía no se jugó— queda `home`, porque el color pertenece a la
--     casilla y no se puede decidir por un equipo que aún no existe.
--   * **Resolver el cuadro después no repinta nada.** `app.resolve_bracket_core` completa equipos y
--     `swap_match_teams` mueve equipos entre casillas; ninguno de los dos toca `white_side`: el color
--     sigue a la casilla, no al equipo arrastrado. Cambiarlo es una decisión del organizador
--     (`set_match_white_side`), no un efecto colateral.
--   * **Cambiar de color es editar el partido, no la cancha.** `set_match_white_side` no mueve
--     horario ni cancha y se cierra igual que el resto de la edición: un partido con marcador o con
--     el reloj fuera de `idle` ya se está jugando o se jugó (`KR051`).
--   * **El aviso del próximo partido también lleva el color**: `match_overview` y
--     `player_match_history` suman la columna al final, así la lista, el mapa y la ficha del
--     deportista la leen sin otra consulta. Agregar al final conserva el orden anterior entero.
--
-- Códigos de error (no se inventa ninguno: se reusan los de la familia del partido):
--   KR012  not_authenticated         — no hay sesión, o el actor no tiene perfil
--   KR013  tournament_not_editable   — hay sesión, pero no administra este torneo
--   KR050  match_not_found           — el partido no existe
--   KR051  match_locked              — el partido tiene marcador o el reloj no está en `idle`
--   KR055  slot_invalid              — el lado pedido no es `home` ni `away` (acá: nulo)

create type public.match_side as enum ('home', 'away');

alter table public.matches
  add column white_side public.match_side not null default 'home';

comment on column public.matches.white_side is
  'Lado del partido que viste gorros blancos; el otro lado viste negro. Es un atributo del partido, no del equipo: sigue a la casilla cuando los equipos se mueven. `home`/`away` siguen siendo los lados del marcador y del orden de lectura. docs/SCOPE-V1.md §3, §4.0 y §11.';

-- ---------------------------------------------------------------------------
-- 1. Reparto automático del color al generar el fixture
-- ---------------------------------------------------------------------------

/**
 * Reparte el color de gorro de un torneo recién generado.
 *
 * Recorre los partidos del torneo en orden estable —fase (round robin, grupos, cruces a mano,
 * playoff), grupo, ronda, casilla e id— y le da el blanco al equipo que hasta ese momento acumula
 * menos partidos de blanco; con los contadores iguales, al lado `home`. Un partido con un lado sin
 * resolver queda `home`, porque la casilla todavía no sabe qué equipo juega.
 *
 * Es determinística: el mismo conjunto de equipos produce el mismo reparto. Corre dentro de la
 * transacción del generador, así que un fixture a medio hacer nunca se ve con colores mezclados.
 */
create function app.assign_match_white_sides(p_tournament_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_match record;
  v_counts jsonb := '{}'::jsonb;
  v_home_count int;
  v_away_count int;
  v_white public.match_side;
  v_white_team uuid;
begin
  for v_match in
    select m.id, m.home_team_id, m.away_team_id
    from public.matches m
    where m.tournament_id = p_tournament_id
    order by
      case m.phase
        when 'round_robin' then 1
        when 'group' then 2
        when 'custom' then 3
        else 4
      end,
      m.group_name nulls first,
      m.round,
      m.slot,
      m.id
  loop
    -- Un lado sin resolver no elige color: la casilla nace con el blanco del lado `home`.
    if v_match.home_team_id is null or v_match.away_team_id is null then
      update public.matches m
         set white_side = 'home'
       where m.id = v_match.id
         and m.white_side <> 'home';
      continue;
    end if;

    v_home_count := coalesce((v_counts ->> v_match.home_team_id::text)::int, 0);
    v_away_count := coalesce((v_counts ->> v_match.away_team_id::text)::int, 0);

    v_white := case when v_away_count < v_home_count then 'away' else 'home' end;
    v_white_team := case
      when v_white = 'home' then v_match.home_team_id
      else v_match.away_team_id
    end;

    update public.matches m
       set white_side = v_white
     where m.id = v_match.id
       and m.white_side <> v_white;

    v_counts := jsonb_set(
      v_counts,
      array[v_white_team::text],
      to_jsonb(coalesce((v_counts ->> v_white_team::text)::int, 0) + 1)
    );
  end loop;

  return;
end;
$$;

comment on function app.assign_match_white_sides(uuid) is
  'Reparte el color de gorro del fixture de un torneo: blanco al equipo con menos partidos de blanco acumulados en el recorrido estable (empate → home); un lado sin resolver queda home. Determinística y transaccional con el generador. docs/SCOPE-V1.md §3.';

revoke all on function app.assign_match_white_sides(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. El generador reparte el color después del layout
-- ---------------------------------------------------------------------------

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
  -- El permiso se consulta acá para no cambiar la respuesta de quien no administra: para esa
  -- persona la puerta sigue cerrando en `KR013` dentro del generador, sin filtrar el formato.
  if exists (
    select 1
    from public.tournaments t
    where t.id = p_tournament_id
      and t.format = 'custom'
  ) and app.can_manage_tournament(p_tournament_id) then
    raise exception 'fixture_custom_manual: %', p_tournament_id using errcode = 'KR043';
  end if;

  -- Todo pasa en la misma transacción: partidos, posiciones y colores se ven juntos o no se ven.
  v_created := app.generate_fixture_core(p_tournament_id, p_replace);
  perform app.fixture_layout(p_tournament_id);
  perform app.assign_match_white_sides(p_tournament_id);
  return v_created;
end;
$$;

comment on function public.generate_fixture(uuid, boolean) is
  'Genera el fixture del torneo según su formato, lo reparte en el mapa y reparte el color de gorro (blanco al equipo con menos blancos acumulados; un lado sin resolver queda home). Un torneo personalizado no se genera: rechaza con KR043 y el cuadro se arma con create_custom_match. Reproducible: los equipos se ordenan por nombre. Errores: KR007, KR012, KR013, KR040, KR041, KR042, KR043. docs/SCOPE-V1.md §3 y §11.';

revoke all on function public.generate_fixture(uuid, boolean) from public, anon;
grant execute on function public.generate_fixture(uuid, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. El organizador cambia el color de un partido
-- ---------------------------------------------------------------------------

/**
 * Cambia el lado que viste blanco en un partido.
 *
 * No mueve cancha ni horario: el color es un atributo del partido. Se cierra cuando el partido ya
 * dejó de estar esperando (marcador o reloj fuera de `idle`): cambiar el gorro con el partido en
 * cancha no es una corrección, es otro partido.
 */
create function public.set_match_white_side(
  p_match_id uuid,
  p_white_side public.match_side
)
returns public.matches
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_match public.matches;
begin
  if v_actor is null or not exists (select 1 from public.profiles p where p.id = v_actor) then
    raise exception 'not_authenticated' using errcode = 'KR012';
  end if;

  -- El tipo valida el valor; un nulo no es un lado y se rechaza con el código que ya existe.
  if p_white_side is null then
    raise exception 'slot_invalid' using errcode = 'KR055';
  end if;

  select * into v_match from public.matches m where m.id = p_match_id for update;
  if not found then
    raise exception 'match_not_found: %', p_match_id using errcode = 'KR050';
  end if;

  if not app.can_manage_tournament(v_match.tournament_id) then
    raise exception 'tournament_not_editable: %', v_match.tournament_id using errcode = 'KR013';
  end if;

  if v_match.home_score is not null or v_match.away_score is not null
     or v_match.clock_state <> 'idle' then
    raise exception 'match_locked' using errcode = 'KR051';
  end if;

  update public.matches m
     set white_side = p_white_side
   where m.id = p_match_id
  returning * into v_match;

  return v_match;
end;
$$;

comment on function public.set_match_white_side(uuid, public.match_side) is
  'Cambia el lado con gorros blancos de un partido (el otro viste negro) sin tocar cancha ni horario. Solo quien administra el torneo y solo antes de que el partido arranque. Errores: KR012 sin sesión, KR055 lado nulo, KR050 el partido no existe, KR013 no administra, KR051 tiene marcador o el reloj no está en idle. docs/SCOPE-V1.md §3, §4.0 y §11.';

revoke all on function public.set_match_white_side(uuid, public.match_side) from public, anon;
grant execute on function public.set_match_white_side(uuid, public.match_side) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. El cruce personalizado nace con su color y lo puede cambiar
-- ---------------------------------------------------------------------------

-- La firma crece al final: `create or replace` no agrega parámetros, así que la versión de dieciséis
-- argumentos se retira antes de crear la de diecisiete. Si quedaran las dos, cualquier llamada de
-- dieciséis sería ambigua.
drop function if exists public.create_custom_match(
  uuid, smallint, uuid, uuid, text, uuid, timestamp, uuid, uuid, uuid, uuid, smallint, uuid, smallint,
  public.match_source_outcome, public.match_source_outcome
);

create function public.create_custom_match(
  p_tournament_id uuid,
  p_round smallint,
  p_home_team_id uuid default null,
  p_away_team_id uuid default null,
  p_title text default null,
  p_court_id uuid default null,
  p_scheduled_at timestamp default null,
  p_custom_group_id uuid default null,
  p_home_source_match_id uuid default null,
  p_away_source_match_id uuid default null,
  p_home_source_group_id uuid default null,
  p_home_source_group_position smallint default null,
  p_away_source_group_id uuid default null,
  p_away_source_group_position smallint default null,
  p_home_source_outcome public.match_source_outcome default 'winner',
  p_away_source_outcome public.match_source_outcome default 'winner',
  p_white_side public.match_side default 'home'
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_tournament public.tournaments;
  v_title text;
  v_slot smallint;
  v_number integer;
  v_x integer;
  v_y integer;
  v_match_id uuid;
begin
  if v_actor is null or not exists (select 1 from public.profiles p where p.id = v_actor) then
    raise exception 'not_authenticated' using errcode = 'KR012';
  end if;

  -- El torneo se bloquea antes de elegir casilla y número: dos altas a la vez no pueden coincidir.
  select * into v_tournament from public.tournaments t where t.id = p_tournament_id for update;
  if not found then
    raise exception 'tournament_not_found: %', p_tournament_id using errcode = 'KR007';
  end if;

  if v_tournament.format <> 'custom' then
    raise exception 'fixture_not_custom: %', p_tournament_id using errcode = 'KR044';
  end if;

  if not app.can_manage_tournament(p_tournament_id) then
    raise exception 'tournament_not_editable: %', p_tournament_id using errcode = 'KR013';
  end if;

  perform app.check_custom_round(p_round);
  v_title := app.normalize_match_title(p_title);
  perform app.check_custom_group(p_tournament_id, p_custom_group_id);
  perform app.check_custom_side(
    p_tournament_id, null,
    p_home_team_id, p_home_source_match_id, p_home_source_group_id, p_home_source_group_position,
    p_home_source_outcome
  );
  perform app.check_custom_side(
    p_tournament_id, null,
    p_away_team_id, p_away_source_match_id, p_away_source_group_id, p_away_source_group_position,
    p_away_source_outcome
  );
  perform app.check_custom_match(
    p_tournament_id, null, p_home_team_id, p_away_team_id, p_court_id, p_scheduled_at
  );

  select (coalesce(max(m.slot), 0) + 1)::smallint into v_slot
  from public.matches m
  where m.tournament_id = p_tournament_id
    and m.phase = 'custom'
    and m.round = p_round;

  select coalesce(max(m.custom_number), 0) + 1 into v_number
  from public.matches m
  where m.tournament_id = p_tournament_id;

  v_x := case
    when exists (select 1 from public.custom_groups g where g.tournament_id = p_tournament_id)
      then 360
    else 40
  end + (p_round - 1) * 280;
  v_y := 40 + (v_slot - 1) * 124;

  insert into public.matches (
    tournament_id, phase, round, slot, custom_number,
    home_team_id, away_team_id, title, court_id, scheduled_at,
    custom_group_id,
    home_source_match_id, away_source_match_id,
    home_source_group_id, home_source_group_position,
    away_source_group_id, away_source_group_position,
    home_source_outcome, away_source_outcome,
    white_side,
    position_x, position_y
  ) values (
    p_tournament_id, 'custom', p_round, v_slot, v_number,
    p_home_team_id, p_away_team_id, v_title, p_court_id, p_scheduled_at,
    p_custom_group_id,
    p_home_source_match_id, p_away_source_match_id,
    p_home_source_group_id, p_home_source_group_position,
    p_away_source_group_id, p_away_source_group_position,
    coalesce(p_home_source_outcome, 'winner'), coalesce(p_away_source_outcome, 'winner'),
    coalesce(p_white_side, 'home'),
    v_x, v_y
  )
  returning id into v_match_id;

  return v_match_id;
end;
$$;

comment on function public.create_custom_match(uuid, smallint, uuid, uuid, text, uuid, timestamp, uuid, uuid, uuid, uuid, smallint, uuid, smallint, public.match_source_outcome, public.match_source_outcome, public.match_side) is
  'Agrega un cruce al cuadro personalizado: los dos lados pueden quedar por definir, llevar equipo, origen por partido (ganador o perdedor) o origen por grupo con posición, y el cruce nace con su lado de gorro blanco (`home` por defecto). El slot, el número estable y la posición del nodo los asigna la base. Errores: KR012, KR007, KR044, KR013, KR046, KR047, KR057, KR050, KR069, KR024, KR099, KR088, KR053, KR058, KR052, KR059. docs/SCOPE-V1.md §11.';

revoke all on function public.create_custom_match(uuid, smallint, uuid, uuid, text, uuid, timestamp, uuid, uuid, uuid, uuid, smallint, uuid, smallint, public.match_source_outcome, public.match_source_outcome, public.match_side)
  from public, anon;
grant execute on function public.create_custom_match(uuid, smallint, uuid, uuid, text, uuid, timestamp, uuid, uuid, uuid, uuid, smallint, uuid, smallint, public.match_source_outcome, public.match_source_outcome, public.match_side)
  to authenticated;

drop function if exists public.update_custom_match(
  uuid, smallint, uuid, uuid, text, uuid, timestamp, uuid, uuid, uuid, uuid, smallint, uuid, smallint,
  public.match_source_outcome, public.match_source_outcome
);

create function public.update_custom_match(
  p_match_id uuid,
  p_round smallint,
  p_home_team_id uuid default null,
  p_away_team_id uuid default null,
  p_title text default null,
  p_court_id uuid default null,
  p_scheduled_at timestamp default null,
  p_custom_group_id uuid default null,
  p_home_source_match_id uuid default null,
  p_away_source_match_id uuid default null,
  p_home_source_group_id uuid default null,
  p_home_source_group_position smallint default null,
  p_away_source_group_id uuid default null,
  p_away_source_group_position smallint default null,
  p_home_source_outcome public.match_source_outcome default 'winner',
  p_away_source_outcome public.match_source_outcome default 'winner',
  p_white_side public.match_side default 'home'
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_match public.matches;
  v_title text;
  v_slot smallint;
begin
  if v_actor is null or not exists (select 1 from public.profiles p where p.id = v_actor) then
    raise exception 'not_authenticated' using errcode = 'KR012';
  end if;

  select * into v_match from public.matches m where m.id = p_match_id;
  if not found then
    raise exception 'match_not_found: %', p_match_id using errcode = 'KR050';
  end if;

  if v_match.phase <> 'custom' then
    raise exception 'match_not_custom: %', p_match_id using errcode = 'KR045';
  end if;

  if not app.can_manage_tournament(v_match.tournament_id) then
    raise exception 'tournament_not_editable: %', v_match.tournament_id using errcode = 'KR013';
  end if;

  -- Mismo orden de bloqueo que el alta (torneo y después partido) para no cruzarse con un alta
  -- simultánea del mismo torneo. La fila releída con lock es la que manda de acá en adelante.
  perform 1 from public.tournaments t where t.id = v_match.tournament_id for update;

  select * into v_match from public.matches m where m.id = p_match_id for update;
  if not found then
    raise exception 'match_not_found: %', p_match_id using errcode = 'KR050';
  end if;

  if v_match.home_score is not null or v_match.away_score is not null
     or v_match.clock_state <> 'idle' then
    raise exception 'match_locked' using errcode = 'KR051';
  end if;

  perform app.check_custom_round(p_round);
  v_title := app.normalize_match_title(p_title);
  perform app.check_custom_group(v_match.tournament_id, p_custom_group_id);
  perform app.check_custom_side(
    v_match.tournament_id, p_match_id,
    p_home_team_id, p_home_source_match_id, p_home_source_group_id, p_home_source_group_position,
    p_home_source_outcome
  );
  perform app.check_custom_side(
    v_match.tournament_id, p_match_id,
    p_away_team_id, p_away_source_match_id, p_away_source_group_id, p_away_source_group_position,
    p_away_source_outcome
  );
  perform app.check_custom_match(
    v_match.tournament_id, p_match_id,
    p_home_team_id, p_away_team_id, p_court_id, p_scheduled_at
  );

  v_slot := v_match.slot;
  if p_round <> v_match.round then
    select (coalesce(max(m.slot), 0) + 1)::smallint into v_slot
    from public.matches m
    where m.tournament_id = v_match.tournament_id
      and m.phase = 'custom'
      and m.round = p_round
      and m.id <> p_match_id;
  end if;

  update public.matches m
     set round = p_round,
         slot = v_slot,
         home_team_id = p_home_team_id,
         away_team_id = p_away_team_id,
         title = v_title,
         court_id = p_court_id,
         scheduled_at = p_scheduled_at,
         custom_group_id = p_custom_group_id,
         home_source_match_id = p_home_source_match_id,
         away_source_match_id = p_away_source_match_id,
         home_source_group_id = p_home_source_group_id,
         home_source_group_position = p_home_source_group_position,
         away_source_group_id = p_away_source_group_id,
         away_source_group_position = p_away_source_group_position,
         home_source_outcome = coalesce(p_home_source_outcome, 'winner'),
         away_source_outcome = coalesce(p_away_source_outcome, 'winner'),
         white_side = coalesce(p_white_side, v_match.white_side)
   where m.id = p_match_id;
end;
$$;

comment on function public.update_custom_match(uuid, smallint, uuid, uuid, text, uuid, timestamp, uuid, uuid, uuid, uuid, smallint, uuid, smallint, public.match_source_outcome, public.match_source_outcome, public.match_side) is
  'Edita los lados (equipo y origen, con su desempate ganador/perdedor), el agrupador, la fecha, el nombre, la cancha, el horario y el lado con gorros blancos de un cruce personalizado. Conserva el número y la posición del nodo; el slot se conserva salvo que cambie la fecha. Errores: KR012, KR050, KR045, KR013, KR051, KR046, KR047, KR057, KR069, KR024, KR099, KR088, KR053, KR058, KR052, KR059. docs/SCOPE-V1.md §11.';

revoke all on function public.update_custom_match(uuid, smallint, uuid, uuid, text, uuid, timestamp, uuid, uuid, uuid, uuid, smallint, uuid, smallint, public.match_source_outcome, public.match_source_outcome, public.match_side)
  from public, anon;
grant execute on function public.update_custom_match(uuid, smallint, uuid, uuid, text, uuid, timestamp, uuid, uuid, uuid, uuid, smallint, uuid, smallint, public.match_source_outcome, public.match_source_outcome, public.match_side)
  to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Las vistas que muestran el partido llevan el color
-- ---------------------------------------------------------------------------

-- `create or replace view` solo acepta columnas nuevas al final: todo el orden anterior se conserva
-- entero y `white_side` se suma como última columna.
create or replace view public.match_overview
with (security_invoker = true) as
select
  m.id,
  m.tournament_id,
  m.phase,
  m.round,
  m.slot,
  m.group_name,
  m.home_team_id,
  m.away_team_id,
  m.home_label,
  m.away_label,
  m.home_source_match_id,
  m.away_source_match_id,
  m.scheduled_at,
  e.clock_state,
  e.period,
  m.started_at,
  e.finished_at,
  e.elapsed_ms,
  (select count(*)::int from public.match_events ev
    where ev.match_id = m.id and ev.kind = 'goal'
      and ev.annulled_at is null and ev.team_id = m.home_team_id) as home_score,
  (select count(*)::int from public.match_events ev
    where ev.match_id = m.id and ev.kind = 'goal'
      and ev.annulled_at is null and ev.team_id = m.away_team_id) as away_score,
  m.court_id,
  c.name as court_name,
  m.title,
  m.custom_number,
  m.custom_group_id,
  m.home_source_group_id,
  m.home_source_group_position,
  m.away_source_group_id,
  m.away_source_group_position,
  hg.title as home_source_group_title,
  ag.title as away_source_group_title,
  cg.title as custom_group_title,
  (m.scheduled_at at time zone t.time_zone) as scheduled_at_utc,
  (m.scheduled_at at time zone t.time_zone) - app.match_starts_soon_lead() as starts_soon_at,
  (m.scheduled_at at time zone t.time_zone) + app.match_late_grace() as late_at,
  t.time_zone as tournament_time_zone,
  m.home_source_outcome,
  m.away_source_outcome,
  m.white_side
from public.matches m
cross join lateral app.match_effective(m) e
join public.tournaments t on t.id = m.tournament_id
left join public.tournament_courts c on c.id = m.court_id
left join public.custom_groups hg on hg.id = m.home_source_group_id
left join public.custom_groups ag on ag.id = m.away_source_group_id
left join public.custom_groups cg on cg.id = m.custom_group_id;

comment on view public.match_overview is
  'Partido con reloj deducido del tiempo, marcador de goles no anulados, cancha, horario de sede convertido a instante con el huso del torneo (`scheduled_at_utc`, `starts_soon_at`, `late_at`), los agrupadores del armador personalizado con su título resuelto, el desempate del origen de cada lado (`winner`/`loser`) y el lado con gorros blancos (`white_side`; el otro viste negro). security_invoker: la RLS de matches, tournaments y custom_groups deciden qué se ve. docs/SCOPE-V1.md §3, §4.0 y §11.';

grant select on public.match_overview to anon, authenticated;

create or replace view public.player_match_history
with (security_invoker = true) as
select
  p.id as player_id,
  m.tournament_id,
  m.id as match_id,
  m.scheduled_at,
  m.phase,
  m.round,
  m.slot,
  e.clock_state,
  m.home_team_id,
  m.away_team_id,
  m.home_label,
  m.away_label,
  (p.team_id = m.home_team_id) as is_home,
  (select count(*)::int from public.match_events ev
    where ev.match_id = m.id and ev.kind = 'goal'
      and ev.annulled_at is null and ev.team_id = m.home_team_id) as home_score,
  (select count(*)::int from public.match_events ev
    where ev.match_id = m.id and ev.kind = 'goal'
      and ev.annulled_at is null and ev.team_id = m.away_team_id) as away_score,
  (select count(*)::int from public.match_events ev
    where ev.match_id = m.id and ev.player_id = p.id
      and ev.kind = 'goal' and ev.annulled_at is null) as goals,
  (select count(*)::int from public.match_events ev
    where ev.match_id = m.id and ev.player_id = p.id
      and ev.kind = 'foul' and ev.annulled_at is null) as fouls,
  (select count(*)::int from public.match_events ev
    where ev.match_id = m.id and ev.player_id = p.id and ev.annulled_at is null
      and (ev.is_expulsion or ev.kind = 'expulsion')) as expulsions,
  m.white_side
from public.players p
join public.matches m
  on m.tournament_id = p.tournament_id
 and (m.home_team_id = p.team_id or m.away_team_id = p.team_id)
cross join lateral app.match_effective(m) e;

comment on view public.player_match_history is
  'Historial de un deportista en los partidos de su equipo, con el estado del reloj deducido del tiempo y el lado con gorros blancos del partido (`white_side`). security_invoker. docs/SCOPE-V1.md §4.0.';

grant select on public.player_match_history to authenticated;
