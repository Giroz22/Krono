-- Krono · el reloj se cierra solo, sin depender de una pestaña abierta
-- Normativo: `docs/rules-cmas.md` 14.2 — el partido son dos períodos de `period_minutes`, con
-- `intermission_minutes` de entretiempo. Cumplido el tiempo del segundo período, el partido terminó:
-- el reloj no sigue y la **duración** del partido queda sellada ahí.
--
-- El problema que esto corrige: el cierre de período, el entretiempo, el arranque del período 2 y el
-- final del partido eran efectos de la pantalla de la mesa. Con el panel cerrado —o con la ficha
-- pública abierta— el reloj seguía sumando: un partido quedó en 62 minutos de «total» porque nadie
-- tenía el navegador de la mesa a la vista. El estado del reloj no puede depender de quién mira.
--
-- Decisión: el estado del reloj es una **función del tiempo**, no una secuencia de botones.
--   * `app.match_effective(m)` deduce, sin escribir, cómo está el reloj en este instante: qué período,
--     cuánto se jugó, si el período terminó, si corre el entretiempo, si el partido terminó.
--   * `app.settle_match_clock(id)` **materializa** esa deducción en la fila. Solo lo llaman las RPC
--     de la mesa (`app.require_scoreable`) y `start_match`: leer nunca escribe, y el anónimo sigue
--     sin poder tocar nada.
--   * Las vistas (`match_overview`, `standings`, `player_match_history`) usan la deducción, así que
--     listas, tabla y estadísticas cuentan el partido como terminado en el mismo instante en que el
--     reloj lo da por terminado, sin esperar a que alguien lo cierre a mano.
--
-- Transiciones (las mismas que hacía la mesa a mano):
--   * período cumplido y no es el último → entretiempo (`intermission_minutes`), reloj detenido;
--   * terminado el entretiempo → período siguiente, reloj corriendo desde el fin del entretiempo;
--   * período cumplido y es el último → partido terminado, con la hora del **cumplimiento** del
--     tiempo y no la de la última lectura: la duración del partido es la que fue;
--   * terminado un tiempo muerto de equipo → el reloj sigue desde el fin del tiempo muerto;
--   * el tiempo de jueces no tiene hora de fin: nadie lo cierra solo (lo termina el árbitro).
--
-- El tiempo cumplido se calcula sobre la pared: el reloj de juego avanza 1:1 mientras corre, así que
-- el instante en que el período se cumple es `running_since + (fin_del_período − elapsed_ms)`. Eso
-- permite reconstruir el historial exacto aunque la primera lectura llegue media hora después.

-- ---------------------------------------------------------------------------
-- Duración reglamentaria
-- ---------------------------------------------------------------------------

create or replace function app.match_period_ms(p_tournament_id uuid)
returns bigint
language sql
stable
set search_path = public, pg_temp
as $$
  select greatest(1, coalesce(t.period_minutes, 15))::bigint * 60000
  from public.tournaments t
  where t.id = p_tournament_id;
$$;

comment on function app.match_period_ms(uuid) is
  'Duración de un período en milisegundos (14.2: `period_minutes` del torneo).';

create or replace function app.match_capacity_ms(p_tournament_id uuid)
returns bigint
language sql
stable
set search_path = public, pg_temp
as $$
  -- Dos períodos regulares (14.2). El alargue y la muerte súbita son otra regla y todavía no están
  -- en el alcance (docs/SCOPE-V1.md §4.1).
  select app.match_period_ms(p_tournament_id) * 2;
$$;

comment on function app.match_capacity_ms(uuid) is
  'Tiempo de juego de un partido completo: dos períodos (14.2). Es el techo del reloj y de la duración.';

-- ---------------------------------------------------------------------------
-- app.match_effective: cómo está el reloj en este instante, sin escribir nada
-- ---------------------------------------------------------------------------

create or replace function app.match_effective(p_match public.matches)
returns table (
  clock_state public.match_clock_state,
  period smallint,
  elapsed_ms bigint,
  anchor_ms bigint,
  period_started_ms bigint,
  period_ms bigint,
  running_since timestamptz,
  intermission_started_at timestamptz,
  intermission_ends_at timestamptz,
  timeout_ends_at timestamptz,
  timeout_team_id uuid,
  referee_timeout_started_at timestamptz,
  finished_at timestamptz
)
language plpgsql
stable
set search_path = public, pg_temp
as $$
declare
  v_now timestamptz := clock_timestamp();
  v_state public.match_clock_state := p_match.clock_state;
  v_period smallint := p_match.period;
  v_anchor bigint := p_match.elapsed_ms;
  v_started bigint := p_match.period_started_ms;
  v_running timestamptz := p_match.running_since;
  v_intermission_start timestamptz := p_match.intermission_started_at;
  v_intermission_end timestamptz := p_match.intermission_ends_at;
  v_timeout_end timestamptz := p_match.timeout_ends_at;
  v_timeout_team uuid := p_match.timeout_team_id;
  v_finished timestamptz := p_match.finished_at;
  v_period_ms bigint;
  v_intermission_minutes smallint;
  v_period_end_at timestamptz;
  v_guard int := 0;
begin
  select app.match_period_ms(t.id), coalesce(t.intermission_minutes, 3)
    into v_period_ms, v_intermission_minutes
  from public.tournaments t
  where t.id = p_match.tournament_id;

  -- Un partido sin empezar o ya terminado no tiene nada que deducir.
  if v_state not in ('running', 'paused') then
    return query
      select v_state, v_period, v_anchor, v_anchor, v_started,
             greatest(0::bigint, v_anchor - v_started),
             v_running, v_intermission_start, v_intermission_end,
             v_timeout_end, v_timeout_team, p_match.referee_timeout_started_at, v_finished;
    return;
  end if;

  -- Se recorre la línea de tiempo: cada vuelta consume una transición que ya ocurrió y la siguiente
  -- puede haber ocurrido también, si la lectura llega tarde. El tope evita un bucle sin salida.
  loop
    v_guard := v_guard + 1;
    exit when v_guard > 8;

    if v_state = 'running' and v_running is not null then
      -- Instante de pared en que el reloj de juego llega al final del período.
      v_period_end_at := v_running
        + make_interval(secs => greatest(0::bigint, v_started + v_period_ms - v_anchor) / 1000.0);

      exit when v_period_end_at > v_now;

      v_anchor := v_started + v_period_ms;
      v_running := null;

      if v_period >= 2 then
        -- Cumplido el segundo período, el partido terminó: no hay tercero (14.2).
        v_state := 'finished';
        v_finished := v_period_end_at;
        exit;
      end if;

      v_state := 'paused';
      v_intermission_start := coalesce(v_intermission_start, v_period_end_at);
      v_intermission_end := coalesce(
        v_intermission_end,
        v_period_end_at + make_interval(mins => v_intermission_minutes)
      );
      continue;
    end if;

    exit when v_state <> 'paused';

    if v_intermission_end is not null and v_intermission_end <= v_now then
      -- Terminado el entretiempo, el período siguiente arranca solo, desde el fin del entretiempo.
      v_period := v_period + 1;
      v_started := v_anchor;
      v_running := v_intermission_end;
      v_state := 'running';
      v_intermission_start := null;
      v_intermission_end := null;
      v_timeout_end := null;
      v_timeout_team := null;
      continue;
    end if;

    -- Un tiempo muerto de equipo termina solo; el de jueces lo termina el árbitro.
    exit when v_timeout_end is null or v_timeout_end > v_now;

    v_running := v_timeout_end;
    v_state := 'running';
    v_timeout_end := null;
    v_timeout_team := null;
  end loop;

  return query
    select v_state,
           v_period,
           -- Tiempo de juego en este instante; la fila guarda el ancla (lo jugado al arrancar).
           case
             when v_state = 'running' and v_running is not null then v_anchor
               + (extract(epoch from (v_now - v_running)) * 1000)::bigint
             else v_anchor
           end,
           v_anchor,
           v_started,
           case
             when v_state = 'running' and v_running is not null then v_anchor
               + (extract(epoch from (v_now - v_running)) * 1000)::bigint - v_started
             else greatest(0::bigint, v_anchor - v_started)
           end,
           v_running,
           v_intermission_start,
           v_intermission_end,
           v_timeout_end,
           v_timeout_team,
           p_match.referee_timeout_started_at,
           v_finished;
end;
$$;

comment on function app.match_effective(public.matches) is
  'Estado del reloj en este instante, deducido del tiempo transcurrido y no de botones: período, tiempo jugado, entretiempo y final. No escribe. docs/rules-cmas.md 14.2.';

-- La deducción la usan las vistas que lee el público: no puede quedar detrás de `authenticated`.
grant execute on function app.match_period_ms(uuid) to anon, authenticated;
grant execute on function app.match_capacity_ms(uuid) to anon, authenticated;
grant execute on function app.match_effective(public.matches) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- app.settle_match_clock: materializar la deducción en la fila
-- ---------------------------------------------------------------------------

create or replace function app.settle_match_clock(p_match_id uuid)
returns public.matches
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_match public.matches;
  v_effective record;
  v_result public.matches;
  v_changed boolean;
begin
  select * into v_match from public.matches m where m.id = p_match_id for update;
  if not found then
    raise exception 'match_not_found: %', p_match_id using errcode = 'KR050';
  end if;

  select * into v_effective from app.match_effective(v_match);

  v_changed := v_effective.clock_state is distinct from v_match.clock_state
    or v_effective.period is distinct from v_match.period
    or v_effective.anchor_ms is distinct from v_match.elapsed_ms
    or v_effective.period_started_ms is distinct from v_match.period_started_ms
    or v_effective.running_since is distinct from v_match.running_since
    or v_effective.intermission_started_at is distinct from v_match.intermission_started_at
    or v_effective.intermission_ends_at is distinct from v_match.intermission_ends_at
    or v_effective.timeout_ends_at is distinct from v_match.timeout_ends_at
    or v_effective.timeout_team_id is distinct from v_match.timeout_team_id
    or v_effective.finished_at is distinct from v_match.finished_at;

  if not v_changed then
    return v_match;
  end if;

  update public.matches m
     set clock_state = v_effective.clock_state,
         period = v_effective.period,
         elapsed_ms = v_effective.anchor_ms,
         period_started_ms = v_effective.period_started_ms,
         running_since = v_effective.running_since,
         intermission_started_at = v_effective.intermission_started_at,
         intermission_ends_at = v_effective.intermission_ends_at,
         timeout_ends_at = v_effective.timeout_ends_at,
         timeout_team_id = v_effective.timeout_team_id,
         finished_at = v_effective.finished_at,
         -- Cerrar por tiempo sella el marcador igual que cerrarlo a mano.
         home_score = case
           when v_effective.clock_state = 'finished' then (
             select count(*)::int from public.match_events e
             where e.match_id = p_match_id and e.kind = 'goal'
               and e.annulled_at is null and e.team_id = m.home_team_id
           )
           else m.home_score
         end,
         away_score = case
           when v_effective.clock_state = 'finished' then (
             select count(*)::int from public.match_events e
             where e.match_id = p_match_id and e.kind = 'goal'
               and e.annulled_at is null and e.team_id = m.away_team_id
           )
           else m.away_score
         end
   where m.id = p_match_id
  returning * into v_result;

  return v_result;
end;
$$;

comment on function app.settle_match_clock(uuid) is
  'Materializa en la fila el estado que el tiempo ya determinó (fin de período, entretiempo, final). Idempotente. Solo lo llaman las RPC de la mesa: leer nunca escribe.';

revoke all on function app.settle_match_clock(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- La puerta de la mesa liquida el reloj antes de decidir
-- ---------------------------------------------------------------------------

create or replace function app.require_scoreable(p_match_id uuid)
returns public.matches
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_match public.matches;
begin
  if auth.uid() is null or not exists (select 1 from public.profiles p where p.id = auth.uid()) then
    raise exception 'not_authenticated' using errcode = 'KR012';
  end if;

  select * into v_match from public.matches m where m.id = p_match_id for update;
  if not found then
    raise exception 'match_not_found: %', p_match_id using errcode = 'KR050';
  end if;

  if not app.can_score_tournament(v_match.tournament_id) then
    raise exception 'match_not_scoreable: %', p_match_id using errcode = 'KR070';
  end if;

  -- La operación siempre parte del reloj al día: si el tiempo ya cerró el período o el partido, la
  -- acción se evalúa contra ese estado y no contra una fila que quedó vieja.
  return app.settle_match_clock(p_match_id);
end;
$$;

revoke all on function app.require_scoreable(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Un partido terminado por tiempo no bloquea el siguiente
-- ---------------------------------------------------------------------------

create or replace function public.start_match(p_match_id uuid)
returns public.matches
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_match public.matches;
  v_result public.matches;
  v_other uuid;
begin
  v_match := app.require_scoreable(p_match_id);

  -- El torneo se opera de a un partido: antes de reclamar el reloj, se cierran los que el tiempo ya
  -- terminó. Si no, un partido viejo bloquea el que la mesa quiere arrancar.
  for v_other in
    select m.id from public.matches m
    where m.tournament_id = v_match.tournament_id
      and m.id <> p_match_id
      and m.clock_state in ('running', 'paused')
  loop
    perform app.settle_match_clock(v_other);
  end loop;

  v_match := app.require_scoreable(p_match_id);

  if v_match.clock_state = 'finished' then
    raise exception 'match_finished' using errcode = 'KR074';
  end if;

  if exists (
    select 1 from public.matches m
    where m.tournament_id = v_match.tournament_id
      and m.id <> p_match_id
      and m.clock_state = 'running'
  ) then
    raise exception 'match_already_running' using errcode = 'KR071';
  end if;

  update public.matches m
     set clock_state = 'running',
         period = greatest(m.period, 1),
         running_since = clock_timestamp(),
         started_at = coalesce(m.started_at, now()),
         -- Reanudar cierra el tiempo muerto: la cuenta que mostraba la mesa ya no corre.
         timeout_ends_at = null,
         timeout_team_id = null
   where m.id = p_match_id
  returning * into v_result;

  return v_result;
end;
$$;

comment on function public.start_match(uuid) is
  'Arranca el reloj de un partido (o lo reanuda). Liquida los relojes vencidos del torneo y exige un solo partido corriendo. Errores: KR012, KR050, KR070, KR071, KR074. docs/SCOPE-V1.md §4.0.';

-- ---------------------------------------------------------------------------
-- Lectura del reloj: la deducción, sin escribir
-- ---------------------------------------------------------------------------

drop function if exists public.match_clock(uuid);

create or replace function public.match_clock(p_match_id uuid)
returns table (
  clock_state public.match_clock_state,
  period smallint,
  elapsed_ms bigint,
  period_ms bigint,
  period_minutes smallint,
  home_score integer,
  away_score integer,
  started_at timestamptz,
  timeout_ends_at timestamptz,
  timeout_team_id uuid,
  referee_timeout_started_at timestamptz,
  intermission_ends_at timestamptz,
  total_ms bigint,
  capacity_ms bigint
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_match public.matches;
  v_effective record;
  v_period_minutes smallint;
  v_capacity bigint;
begin
  select * into v_match from public.matches m where m.id = p_match_id;
  if not found then
    raise exception 'match_not_found: %', p_match_id using errcode = 'KR050';
  end if;

  select * into v_effective from app.match_effective(v_match);

  select coalesce(t.period_minutes, 15) into v_period_minutes
  from public.tournaments t where t.id = v_match.tournament_id;
  v_capacity := app.match_capacity_ms(v_match.tournament_id);

  return query
    select
      v_effective.clock_state,
      v_effective.period,
      v_effective.elapsed_ms,
      v_effective.period_ms,
      v_period_minutes,
      (select count(*)::int from public.match_events e
        where e.match_id = p_match_id and e.kind = 'goal'
          and e.annulled_at is null and e.team_id = v_match.home_team_id),
      (select count(*)::int from public.match_events e
        where e.match_id = p_match_id and e.kind = 'goal'
          and e.annulled_at is null and e.team_id = v_match.away_team_id),
      v_match.started_at,
      v_effective.timeout_ends_at,
      v_effective.timeout_team_id,
      v_effective.referee_timeout_started_at,
      v_effective.intermission_ends_at,
      -- Duración real del partido: tiempo de pared desde el arranque, con pausas y entretiempos
      -- adentro. Cumplido el tiempo reglamentario, el final es el del **cumplimiento**: la cifra queda
      -- sellada y no sigue subiendo aunque nadie cierre el partido a mano.
      case
        when v_match.started_at is null then 0
        else greatest(
          0,
          round(extract(epoch from (
            coalesce(v_effective.finished_at, clock_timestamp()) - v_match.started_at
          )) * 1000)::bigint
        )
      end,
      v_capacity;
end;
$$;

comment on function public.match_clock(uuid) is
  'Reloj y marcador de un partido, deducidos del tiempo: el período se cierra solo y el partido también (14.2). `total_ms` queda sellado al cumplirse el tiempo reglamentario. docs/SCOPE-V1.md §4.0.';

revoke all on function public.match_clock(uuid) from public;
grant execute on function public.match_clock(uuid) to anon, authenticated;


-- ---------------------------------------------------------------------------
-- Las vistas leen la deducción: lista, tabla e historial no esperan a nadie
-- ---------------------------------------------------------------------------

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
      and (ev.is_expulsion or ev.kind = 'expulsion')) as expulsions
from public.players p
join public.matches m
  on m.tournament_id = p.tournament_id
 and (m.home_team_id = p.team_id or m.away_team_id = p.team_id)
cross join lateral app.match_effective(m) e;

comment on view public.player_match_history is
  'Historial de un deportista en los partidos de su equipo, con el estado del reloj deducido del tiempo. security_invoker.';

grant select on public.player_match_history to authenticated;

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
  c.name as court_name
from public.matches m
cross join lateral app.match_effective(m) e
left join public.tournament_courts c on c.id = m.court_id;

comment on view public.match_overview is
  'Partido con reloj deducido del tiempo, marcador de goles no anulados, cancha y horario de sede. security_invoker: la RLS de matches decide qué se ve. docs/SCOPE-V1.md §4.0.';

grant select on public.match_overview to anon, authenticated;

create or replace view public.standings
with (security_invoker = true) as
with scored as (
  select
    m.id,
    m.tournament_id,
    m.phase,
    m.group_name,
    m.home_team_id,
    m.away_team_id,
    (select count(*)::int from public.match_events e
      where e.match_id = m.id and e.kind = 'goal'
        and e.annulled_at is null and e.team_id = m.home_team_id) as home_goals,
    (select count(*)::int from public.match_events e
      where e.match_id = m.id and e.kind = 'goal'
        and e.annulled_at is null and e.team_id = m.away_team_id) as away_goals
  from public.matches m
  cross join lateral app.match_effective(m) clock
  where clock.clock_state = 'finished'
    and m.home_team_id is not null
    and m.away_team_id is not null
),
sides as (
  select tournament_id, group_name, home_team_id as team_id,
         home_goals as goals_for, away_goals as goals_against
  from scored
  union all
  select tournament_id, group_name, away_team_id as team_id,
         away_goals as goals_for, home_goals as goals_against
  from scored
),
totals as (
  select
    s.tournament_id,
    s.group_name,
    s.team_id,
    count(*)::int as played,
    count(*) filter (where s.goals_for > s.goals_against)::int as won,
    count(*) filter (where s.goals_for = s.goals_against)::int as drawn,
    count(*) filter (where s.goals_for < s.goals_against)::int as lost,
    coalesce(sum(s.goals_for), 0)::int as goals_for,
    coalesce(sum(s.goals_against), 0)::int as goals_against
  from sides s
  group by s.tournament_id, s.group_name, s.team_id
),
enrolled as (
  select distinct
    t.id as team_id,
    t.tournament_id,
    m.group_name
  from public.teams t
  join public.matches m
    on m.tournament_id = t.tournament_id
   and (m.home_team_id = t.id or m.away_team_id = t.id)
   and m.phase <> 'playoff'
)
select
  e.tournament_id,
  e.group_name,
  e.team_id,
  coalesce(totals.played, 0) as played,
  coalesce(totals.won, 0) as won,
  coalesce(totals.drawn, 0) as drawn,
  coalesce(totals.lost, 0) as lost,
  coalesce(totals.goals_for, 0) as goals_for,
  coalesce(totals.goals_against, 0) as goals_against,
  coalesce(totals.goals_for, 0) - coalesce(totals.goals_against, 0) as goal_difference,
  (
    coalesce(totals.won, 0) * t.points_win
    + coalesce(totals.drawn, 0) * t.points_draw
    + coalesce(totals.lost, 0) * t.points_loss
  )::int as points
from enrolled e
join public.tournaments t on t.id = e.tournament_id
left join totals
  on totals.tournament_id = e.tournament_id
 and totals.team_id = e.team_id
 and totals.group_name is not distinct from e.group_name;

comment on view public.standings is
  'Tabla por grupo: jugados, ganados, empatados, perdidos, goles y puntos, calculados desde los partidos terminados (por reloj, no por botón). security_invoker. docs/SCOPE-V1.md §3.';

grant select on public.standings to anon, authenticated;
