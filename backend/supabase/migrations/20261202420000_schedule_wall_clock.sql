-- Krono · el horario del partido es hora de la pileta, no un instante universal
-- Defecto encontrado al verificar el vivo público: un día de 09:00 se veía 04:00 en un navegador en
-- UTC−5. La causa no era el formato sino el tipo: `scheduled_at` era `timestamptz` y el calendario se
-- armaba con `día + hora` (sin zona), así que el cast lo interpretaba en la zona de la base —UTC— y
-- quedaba guardado como 09:00 UTC, un instante que no es el que el organizador escribió.
--
-- Decisión: **el calendario es hora de la sede y no un instante**. `scheduled_at` pasa a `timestamp`
-- sin zona, igual que `tournament_days.day + starts_at`, que ya era naive. Consecuencias:
--   * Todos ven la misma hora: la mesa, el público en otra provincia y el navegador con otro huso. Se
--     formatea sin convertir (ver `scheduleTimeLabel` en el frontend).
--   * No hace falta que el torneo declare una zona: la sede es una sola y la hora es la suya.
--   * `started_at` y `finished_at` siguen siendo `timestamptz`: miden el reloj del partido, eso sí es
--     un instante real.
-- Los valores ya guardados se reinterpretan como hora de la sede (`using scheduled_at`, que usa la
-- zona de la sesión, UTC): el 09:00 de demo sigue siendo 09:00 y no salta cinco horas.

drop function if exists public.update_match_schedule(uuid, timestamptz);
drop view if exists public.match_overview;
drop view if exists public.player_match_history;

alter table public.matches
  alter column scheduled_at type timestamp without time zone using scheduled_at;

comment on column public.matches.scheduled_at is
  'Fecha y hora del partido en la pared de la sede, sin zona. No es un instante: no se convierte al huso de quien mira.';

create view public.player_match_history
with (security_invoker = true) as
select
  p.id as player_id,
  m.tournament_id,
  m.id as match_id,
  m.scheduled_at,
  m.phase,
  m.round,
  m.slot,
  m.clock_state,
  m.home_team_id,
  m.away_team_id,
  m.home_label,
  m.away_label,
  (p.team_id = m.home_team_id) as is_home,
  (select count(*)::int from public.match_events e
    where e.match_id = m.id and e.kind = 'goal'
      and e.annulled_at is null and e.team_id = m.home_team_id) as home_score,
  (select count(*)::int from public.match_events e
    where e.match_id = m.id and e.kind = 'goal'
      and e.annulled_at is null and e.team_id = m.away_team_id) as away_score,
  (select count(*)::int from public.match_events e
    where e.match_id = m.id and e.player_id = p.id
      and e.kind = 'goal' and e.annulled_at is null) as goals,
  (select count(*)::int from public.match_events e
    where e.match_id = m.id and e.player_id = p.id
      and e.kind = 'foul' and e.annulled_at is null) as fouls,
  (select count(*)::int from public.match_events e
    where e.match_id = m.id and e.player_id = p.id and e.annulled_at is null
      and (e.is_expulsion or e.kind = 'expulsion')) as expulsions
from public.players p
join public.matches m
  on m.tournament_id = p.tournament_id
 and (m.home_team_id = p.team_id or m.away_team_id = p.team_id);

grant select on public.player_match_history to authenticated;

create view public.match_overview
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
  m.clock_state,
  m.period,
  m.started_at,
  m.finished_at,
  app.match_clock_ms(m) as elapsed_ms,
  (select count(*)::int from public.match_events e
    where e.match_id = m.id and e.kind = 'goal'
      and e.annulled_at is null and e.team_id = m.home_team_id) as home_score,
  (select count(*)::int from public.match_events e
    where e.match_id = m.id and e.kind = 'goal'
      and e.annulled_at is null and e.team_id = m.away_team_id) as away_score,
  m.court_id,
  c.name as court_name
from public.matches m
left join public.tournament_courts c on c.id = m.court_id;

comment on view public.match_overview is
  'Partido con reloj calculado, marcador de goles no anulados, cancha y horario de sede. security_invoker: la RLS de matches decide qué se ve. docs/SCOPE-V1.md §4.0.';

grant select on public.match_overview to authenticated;
grant select on public.match_overview to anon;

create or replace function public.update_match_schedule(
  p_match_id uuid,
  p_scheduled_at timestamp without time zone
)
returns public.matches
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_match public.matches;
  v_result public.matches;
begin
  v_match := app.require_scoreable(p_match_id);

  if v_match.clock_state = 'finished' then
    raise exception 'match_finished' using errcode = 'KR074';
  end if;

  update public.matches m
     set scheduled_at = p_scheduled_at
   where m.id = p_match_id
  returning * into v_result;

  return v_result;
end;
$$;

comment on function public.update_match_schedule(uuid, timestamp) is
  'Mueve un partido a otro horario de la sede (hora local, sin zona). Errores: KR050, KR070, KR074.';

revoke all on function public.update_match_schedule(uuid, timestamp) from public, anon;
grant execute on function public.update_match_schedule(uuid, timestamp) to authenticated;
