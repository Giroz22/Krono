-- Krono · tiempo de jueces como cronómetro, no como cuenta regresiva
-- Normativo: docs/rules-cmas.md 15.3 — el tiempo de jueces es la pausa que pide el árbitro para
-- consultar con los otros jueces qué falta pitar. No tiene tope: se mide cuánto tardó.
--
-- Decisión: arranca en cero y sube hasta que la mesa lo termina. Al terminarlo se registra el
-- evento con lo que duró, en el historial general del partido.

alter table public.matches
  add column referee_timeout_started_at timestamptz;

comment on column public.matches.referee_timeout_started_at is
  'Cuándo arrancó el tiempo de jueces en curso; nulo si no hay ninguno. Dura lo que los jueces necesiten (15.3).';

drop function if exists public.record_referee_timeout(uuid);

create or replace function public.record_referee_timeout(p_match_id uuid)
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

  if v_match.clock_state = 'idle' then
    raise exception 'match_not_started' using errcode = 'KR073';
  end if;
  if v_match.clock_state = 'finished' then
    raise exception 'match_finished' using errcode = 'KR074';
  end if;

  update public.matches m
     set elapsed_ms = app.match_clock_ms(v_match),
         running_since = null,
         clock_state = case when m.clock_state = 'running' then 'paused' else m.clock_state end,
         referee_timeout_started_at = coalesce(m.referee_timeout_started_at, clock_timestamp())
   where m.id = p_match_id
  returning * into v_result;

  return v_result;
end;
$$;

create or replace function public.end_referee_timeout(p_match_id uuid)
returns public.matches
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_match public.matches;
  v_seconds int;
  v_result public.matches;
begin
  v_match := app.require_scoreable(p_match_id);

  update public.matches m
     set referee_timeout_started_at = null
   where m.id = p_match_id
  returning * into v_result;

  if v_match.referee_timeout_started_at is null then
    return v_result;
  end if;

  v_seconds := greatest(
    0,
    round(extract(epoch from (clock_timestamp() - v_match.referee_timeout_started_at)))::int
  );

  insert into public.match_events (
    match_id, tournament_id, kind, team_id, period, clock_ms, duration_seconds, created_by
  ) values (
    p_match_id, v_match.tournament_id, 'timeout', null,
    greatest(v_match.period, 1), app.match_clock_ms(v_match), v_seconds, v_actor
  );

  return v_result;
end;
$$;

comment on function public.record_referee_timeout(uuid) is
  'Arranca el tiempo de jueces (15.3): pausa el reloj del partido y echa a andar el cronómetro. Sin tope. Errores: KR012, KR050, KR070, KR073, KR074.';

comment on function public.end_referee_timeout(uuid) is
  'Termina el tiempo de jueces y registra cuánto duró en el historial general del partido. Errores: KR012, KR050, KR070.';

-- El reloj informa el cronómetro en curso.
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
  referee_timeout_started_at timestamptz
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
      v_match.referee_timeout_started_at;
end;
$$;

comment on function public.match_clock(uuid) is
  'Reloj y marcador del partido, calculados por el servidor: total, período, duración, tiempo muerto de equipo y cronómetro de jueces. docs/SCOPE-V1.md §4.0; rules-cmas 14.2, 15.3.';

revoke all on function public.record_referee_timeout(uuid) from public, anon;
revoke all on function public.end_referee_timeout(uuid) from public, anon;
grant execute on function public.record_referee_timeout(uuid) to authenticated;
grant execute on function public.end_referee_timeout(uuid) to authenticated;
revoke all on function public.match_clock(uuid) from public;
grant execute on function public.match_clock(uuid) to anon, authenticated;
