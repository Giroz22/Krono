-- Krono · vista de partidos con reloj y marcador, y programación del partido
-- Normativo:
--   * docs/SCOPE-V1.md §4.0 — reloj del servidor; el listado muestra el estado real.
--   * docs/SCOPE-V1.md §3 — programación de cancha y horario (acá solo la fecha y hora).
--
-- Decisiones:
--   * `match_overview` es `security_invoker`: la RLS de `matches` sigue decidiendo qué se ve. Trae
--     el reloj calculado y el marcador de goles no anulados, para que la lista no haga una consulta
--     por partido.
--   * Programar el partido es una acción de la mesa: `update_match_schedule` valida permiso y que
--     no esté terminado.

-- La vista es `security_invoker`, así que corre con los permisos de quien consulta: el cálculo del
-- reloj tiene que estar disponible para ese rol.
grant execute on function app.match_clock_ms(public.matches) to anon, authenticated;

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
      and e.annulled_at is null and e.team_id = m.away_team_id) as away_score
from public.matches m;

comment on view public.match_overview is
  'Partido con reloj calculado y marcador de goles no anulados. security_invoker: la RLS de matches decide qué se ve. docs/SCOPE-V1.md §4.0.';

revoke all on public.match_overview from anon;
grant select on public.match_overview to authenticated;

create or replace function public.update_match_schedule(
  p_match_id uuid,
  p_scheduled_at timestamptz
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

comment on function public.update_match_schedule(uuid, timestamptz) is
  'Programa fecha y hora del partido. Lo hace la mesa; un partido terminado no se reprograma. Errores: KR012, KR050, KR070, KR074. docs/SCOPE-V1.md §3.';

revoke all on function public.update_match_schedule(uuid, timestamptz) from public, anon;
grant execute on function public.update_match_schedule(uuid, timestamptz) to authenticated;
