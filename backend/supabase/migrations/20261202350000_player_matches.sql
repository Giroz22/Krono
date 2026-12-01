-- Krono · historial de partidos del deportista
-- Para que la ficha no quede vacía: los partidos de su equipo en el torneo, con el resultado y lo
-- que hizo en cada uno.
--
-- Decisión: el modelo todavía no guarda la alineación de cada partido (`docs/SCOPE-V1.md`), así que
-- el historial es el de su **equipo** y las columnas de aporte dicen cuántos eventos registró él. No
-- se inventa quién jugó: cuando exista la alineación, esta vista suma esa condición.

drop view if exists public.player_match_history;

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

comment on view public.player_match_history is
  'Partidos del equipo de cada deportista con el resultado y sus aportes (goles, faltas, expulsiones). `security_invoker`.';

grant select on public.player_match_history to authenticated;
