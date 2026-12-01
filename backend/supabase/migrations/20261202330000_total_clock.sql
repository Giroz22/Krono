-- Krono · el total del partido es tiempo de pared
-- El reloj del período mide tiempo de juego (se detiene en las pausas); el **total** mide lo que
-- duró el partido de verdad, desde el arranque hasta ahora (o hasta el final), con tiempos muertos,
-- tiempos de jueces y entretiempos adentro. `elapsed_ms` sigue siendo tiempo de juego y es el que
-- descuenta las expulsiones.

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
  total_ms bigint
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_match public.matches;
  v_elapsed bigint;
  v_period_minutes smallint;
begin
  select * into v_match from public.matches m where m.id = p_match_id;
  if not found then
    raise exception 'match_not_found: %', p_match_id using errcode = 'KR050';
  end if;

  v_elapsed := app.match_clock_ms(v_match);
  select t.period_minutes into v_period_minutes
  from public.tournaments t where t.id = v_match.tournament_id;

  return query
    select
      v_match.clock_state,
      v_match.period,
      v_elapsed,
      greatest(0::bigint, v_elapsed - v_match.period_started_ms),
      coalesce(v_period_minutes, 15::smallint),
      (select count(*)::int from public.match_events e
        where e.match_id = p_match_id and e.kind = 'goal'
          and e.annulled_at is null and e.team_id = v_match.home_team_id),
      (select count(*)::int from public.match_events e
        where e.match_id = p_match_id and e.kind = 'goal'
          and e.annulled_at is null and e.team_id = v_match.away_team_id),
      v_match.started_at,
      v_match.timeout_ends_at,
      v_match.timeout_team_id,
      v_match.referee_timeout_started_at,
      v_match.intermission_ends_at,
      -- Duración real del partido: reloj de pared desde el arranque, con pausas y tiempos adentro.
      case
        when v_match.started_at is null then 0
        else greatest(
          0,
          round(extract(epoch from (coalesce(v_match.finished_at, clock_timestamp()) - v_match.started_at)) * 1000)::bigint
        )
      end;
end;
$$;

revoke all on function public.start_intermission(uuid) from public, anon;
grant execute on function public.start_intermission(uuid) to authenticated;
revoke all on function public.next_period(uuid) from public, anon;
grant execute on function public.next_period(uuid) to authenticated;
revoke all on function public.match_clock(uuid) from public;
grant execute on function public.match_clock(uuid) to anon, authenticated;
