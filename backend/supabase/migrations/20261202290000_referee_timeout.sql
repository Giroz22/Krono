-- Krono · tiempo de jueces
-- Normativo: docs/rules-cmas.md 15.3 — el tiempo de jueces lo pide el árbitro cuando quiere, sin
-- cuota del equipo. Se registra desde los controles del partido, no desde la acción del equipo.
--
-- Decisión: pausa el reloj del partido (con él paran el período y los relojes de los expulsados,
-- que se sirven en tiempo de juego) y arranca una cuenta aparte con la duración del torneo. Queda
-- en el historial general del partido con `team_id` nulo: no es de ninguno de los dos equipos.

create or replace function public.record_referee_timeout(p_match_id uuid)
returns public.matches
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_match public.matches;
  v_seconds smallint;
  v_result public.matches;
begin
  v_match := app.require_scoreable(p_match_id);

  if v_match.clock_state = 'idle' then
    raise exception 'match_not_started' using errcode = 'KR073';
  end if;
  if v_match.clock_state = 'finished' then
    raise exception 'match_finished' using errcode = 'KR074';
  end if;

  select t.timeout_seconds into v_seconds
  from public.tournaments t where t.id = v_match.tournament_id;

  update public.matches m
     set elapsed_ms = app.match_clock_ms(v_match),
         running_since = null,
         clock_state = case when m.clock_state = 'running' then 'paused' else m.clock_state end,
         timeout_ends_at = clock_timestamp() + make_interval(secs => coalesce(v_seconds, 60)),
         timeout_team_id = null
   where m.id = p_match_id
  returning * into v_result;

  insert into public.match_events (
    match_id, tournament_id, kind, team_id, period, clock_ms, duration_seconds, created_by
  ) values (
    p_match_id, v_match.tournament_id, 'timeout', null,
    greatest(v_match.period, 1), app.match_clock_ms(v_match), coalesce(v_seconds, 60), v_actor
  );

  return v_result;
end;
$$;

comment on function public.record_referee_timeout(uuid) is
  'Tiempo de jueces (15.3): pausa el reloj del partido y arranca la cuenta del torneo. Sin cuota por equipo. Errores: KR012, KR050, KR070, KR073, KR074.';

-- El reloj ahora también dice si hay un tiempo en curso y de quién, para que la mesa vea la cuenta.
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
  timeout_team_id uuid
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
      v_match.timeout_team_id;
end;
$$;

comment on function public.match_clock(uuid) is
  'Reloj y marcador del partido, calculados por el servidor: total, período, duración y el tiempo muerto en curso. docs/SCOPE-V1.md §4.0; rules-cmas 14.2, 15.3.';

revoke all on function public.record_referee_timeout(uuid) from public, anon;
grant execute on function public.record_referee_timeout(uuid) to authenticated;
revoke all on function public.match_clock(uuid) from public;
grant execute on function public.match_clock(uuid) to anon, authenticated;
