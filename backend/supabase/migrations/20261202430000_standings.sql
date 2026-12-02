-- Krono · tabla de posiciones
-- Reabierto por el usuario: la tabla con desempates es lo único que le faltaba a un torneo publicado
-- para leerse completo.
--
-- Normativo: `docs/SCOPE-V1.md` §3 — «Tabla de posiciones por grupo, con criterios de desempate
-- configurables por torneo en orden de prioridad. No hay un orden fijo en el código: es
-- configuración del torneo». Criterios de la v1: puntos, diferencia de goles, goles a favor, goles
-- en contra, resultado entre los equipos empatados (head-to-head) y sorteo.
--
-- Decisiones:
--   * El **puntaje de la tabla no lo fija el reglamento CMAS codificado** (`docs/rules-cmas.md`
--     regula el juego, no la clasificación). Queda como configuración del torneo, con 3–1–0 por
--     defecto: victoria, empate, derrota.
--   * Los números salen de una vista (`public.standings`) y **no se guardan**: anular un gol mueve la
--     tabla sola, igual que las estadísticas. Solo cuenta lo jugado (`clock_state = 'finished'`).
--   * El orden de desempate se guarda como arreglo de claves (`standings_order`) y se resuelve en el
--     cliente (`rankStandings`), que también ordena el head-to-head entre los equipos que quedaron
--     iguales. El `sorteo` **no lo hace el sistema**: deja el empate como empate (pregunta abierta 5
--     de `docs/SCOPE-V1.md`); ordenar a mano es decisión del organizador.

alter table public.tournaments
  add column points_win smallint not null default 3 check (points_win between 0 and 10),
  add column points_draw smallint not null default 1 check (points_draw between 0 and 10),
  add column points_loss smallint not null default 0 check (points_loss between 0 and 10),
  add column standings_order text[] not null
    default array['points', 'goal_difference', 'goals_for', 'goals_against', 'head_to_head', 'draw'];

comment on column public.tournaments.points_win is
  'Puntos por victoria en la tabla. No lo fija el reglamento: es configuración del torneo.';
comment on column public.tournaments.points_draw is 'Puntos por empate en la tabla.';
comment on column public.tournaments.points_loss is 'Puntos por derrota en la tabla.';
comment on column public.tournaments.standings_order is
  'Criterios de desempate en orden de prioridad. Claves: points, goal_difference, goals_for, goals_against, head_to_head, draw.';

/**
 * Tabla de posiciones por grupo: los números crudos, sin ordenar.
 *
 * Entra un equipo por cada grupo en el que tenga partidos de fase regular (`phase <> 'playoff'`). Un
 * torneo de eliminación directa no tiene tabla y la vista no devuelve filas para él. Los equipos que
 * todavía no jugaron aparecen en cero: una tabla vacía antes del primer partido no informa nada.
 */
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
  where m.clock_state = 'finished'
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
  'Tabla por grupo: jugados, ganados, empatados, perdidos, goles y puntos, calculados desde los partidos terminados. security_invoker. docs/SCOPE-V1.md §3.';

grant select on public.standings to anon, authenticated;

/**
 * Guarda cómo se ordena la tabla.
 *
 * `p_standings_order` es el arreglo de criterios en orden de prioridad. Se valida entero: una clave
 * desconocida, una repetida o un arreglo sin `points` se rechazan (KR086), porque una tabla con un
 * orden a medio escribir es peor que un error claro.
 */
create or replace function public.update_standings_rules(
  p_id uuid,
  p_points_win smallint,
  p_points_draw smallint,
  p_points_loss smallint,
  p_standings_order text[]
)
returns public.tournaments
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_allowed constant text[] := array[
    'points', 'goal_difference', 'goals_for', 'goals_against', 'head_to_head', 'draw'
  ];
  v_result public.tournaments;
begin
  if not app.can_manage_tournament(p_id) then
    raise exception 'tournament_not_editable: %', p_id using errcode = 'KR013';
  end if;

  if p_points_win is null or p_points_draw is null or p_points_loss is null then
    raise exception 'standings_rules_invalid' using errcode = 'KR086';
  end if;

  if p_standings_order is null or cardinality(p_standings_order) = 0 then
    raise exception 'standings_rules_invalid' using errcode = 'KR086';
  end if;

  if exists (
    select 1 from unnest(p_standings_order) as criterion
    where criterion <> all (v_allowed)
  ) then
    raise exception 'standings_rules_invalid' using errcode = 'KR086';
  end if;

  if (select count(distinct criterion) from unnest(p_standings_order) as criterion)
     <> cardinality(p_standings_order) then
    raise exception 'standings_rules_invalid' using errcode = 'KR086';
  end if;

  if not ('points' = any (p_standings_order)) then
    raise exception 'standings_rules_invalid' using errcode = 'KR086';
  end if;

  if p_points_win < 0 or p_points_win > 10
     or p_points_draw < 0 or p_points_draw > 10
     or p_points_loss < 0 or p_points_loss > 10 then
    raise exception 'standings_rules_invalid' using errcode = 'KR086';
  end if;

  update public.tournaments t
     set points_win = p_points_win,
         points_draw = p_points_draw,
         points_loss = p_points_loss,
         standings_order = p_standings_order
   where t.id = p_id
  returning * into v_result;

  return v_result;
end;
$$;

comment on function public.update_standings_rules(uuid, smallint, smallint, smallint, text[]) is
  'Guarda el puntaje y el orden de desempate de la tabla. Errores: KR012, KR013, KR086.';

revoke all on function public.update_standings_rules(uuid, smallint, smallint, smallint, text[]) from public, anon;
grant execute on function public.update_standings_rules(uuid, smallint, smallint, smallint, text[]) to authenticated;

-- La vista del panel suma la configuración para que la ventana de edición la lea.
create or replace view public.my_tournaments
with (security_invoker = true) as
select
  t.id, t.slug, t.name, t.category, t.format, t.status, t.is_public, t.owner_id, t.venue,
  t.starts_on, t.ends_on, t.squad_max, t.lineup_max, t.self_registration,
  t.created_at, t.updated_at,
  case
    when t.owner_id = auth.uid() then 'owner'
    else (
      select s.role::text from public.tournament_staff s
      where s.tournament_id = t.id and s.profile_id = auth.uid()
    )
  end as my_role,
  t.published_at, t.registration_open, t.registration_closes_on, t.team_mode,
  t.period_minutes, t.timeout_seconds, t.intermission_minutes, t.timeouts_per_period,
  t.slot_buffer_minutes,
  t.points_win, t.points_draw, t.points_loss, t.standings_order
from public.tournaments t
where t.owner_id = auth.uid()
   or exists (
     select 1 from public.tournament_staff s
     where s.tournament_id = t.id and s.profile_id = auth.uid()
   );
