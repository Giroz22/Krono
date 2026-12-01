-- Krono · dos períodos y entretiempo automático
-- Normativo: docs/rules-cmas.md 14.2 — un partido son **dos períodos** de la duración del torneo,
-- con un entretiempo entre ellos. No hay tercer ni cuarto período: si hace falta desempate, la
-- regla 14.2.4 lo trata aparte y todavía no está en el alcance.
--
-- Decisión: la mesa no elige «siguiente período». Cuando el período llega a su fin, el sistema
-- arranca el **entretiempo** (los minutos del torneo) y, al terminarse, abre el período 2 solo.
-- `next_period` queda como la transición del servidor, con tope de dos períodos.

alter table public.matches
  add column intermission_started_at timestamptz,
  add column intermission_ends_at timestamptz;

comment on column public.matches.intermission_ends_at is
  'Cuándo termina el entretiempo en curso; nulo si no hay ninguno. Minutos del torneo (14.2).';

-- Arranca el entretiempo: reloj detenido y cuenta de los minutos del torneo.
create or replace function public.start_intermission(p_match_id uuid)
returns public.matches
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_match public.matches;
  v_minutes smallint;
  v_result public.matches;
begin
  v_match := app.require_scoreable(p_match_id);

  if v_match.clock_state = 'idle' then
    raise exception 'match_not_started' using errcode = 'KR073';
  end if;
  if v_match.clock_state = 'finished' then
    raise exception 'match_finished' using errcode = 'KR074';
  end if;

  -- Dos períodos como máximo: después del segundo no hay entretiempo.
  if v_match.period >= 2 then
    raise exception 'period_limit' using errcode = 'KR083';
  end if;

  select t.intermission_minutes into v_minutes
  from public.tournaments t where t.id = v_match.tournament_id;

  update public.matches m
     set elapsed_ms = app.match_clock_ms(v_match),
         running_since = null,
         clock_state = 'paused',
         referee_timeout_started_at = null,
         intermission_started_at = coalesce(m.intermission_started_at, clock_timestamp()),
         intermission_ends_at = coalesce(
           m.intermission_ends_at,
           clock_timestamp() + make_interval(mins => coalesce(v_minutes, 3))
         )
   where m.id = p_match_id
  returning * into v_result;

  return v_result;
end;
$$;

comment on function public.start_intermission(uuid) is
  'Arranca el entretiempo con los minutos del torneo (14.2) y deja el reloj detenido. Errores: KR012, KR050, KR070, KR073, KR074, KR083.';

drop function if exists public.next_period(uuid);

create or replace function public.next_period(p_match_id uuid)
returns public.matches
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_match public.matches;
  v_result public.matches;
  v_elapsed bigint;
begin
  v_match := app.require_scoreable(p_match_id);

  if v_match.clock_state = 'idle' then
    raise exception 'match_not_started' using errcode = 'KR073';
  end if;
  if v_match.clock_state = 'finished' then
    raise exception 'match_finished' using errcode = 'KR074';
  end if;

  -- Un partido tiene dos períodos (14.2): no hay tercero.
  if v_match.period >= 2 then
    raise exception 'period_limit' using errcode = 'KR083';
  end if;

  v_elapsed := app.match_clock_ms(v_match);

  update public.matches m
     set period = m.period + 1,
         elapsed_ms = v_elapsed,
         period_started_ms = v_elapsed,
         running_since = clock_timestamp(),
         clock_state = 'running',
         intermission_started_at = null,
         intermission_ends_at = null
   where m.id = p_match_id
  returning * into v_result;

  return v_result;
end;
$$;

comment on function public.next_period(uuid) is
  'Abre el período siguiente (máximo dos, 14.2), cerrando el entretiempo. Errores: KR012, KR050, KR070, KR073, KR074, KR083.';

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
  intermission_ends_at timestamptz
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
      v_match.intermission_ends_at;
end;
$$;

revoke all on function public.start_intermission(uuid) from public, anon;
grant execute on function public.start_intermission(uuid) to authenticated;
revoke all on function public.next_period(uuid) from public, anon;
grant execute on function public.next_period(uuid) to authenticated;
revoke all on function public.match_clock(uuid) from public;
grant execute on function public.match_clock(uuid) to anon, authenticated;
