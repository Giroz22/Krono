-- Krono · cuántos tiempos muertos puede pedir cada equipo por período
-- Normativo: docs/rules-cmas.md 14.2.6 — un tiempo muerto por equipo y por período, de 60 s. El
-- valor del reglamento es el default; el organizador puede permitir más por torneo.
--
-- Decisión: el tiempo de jueces no se registra desde la mesa: el árbitro lo pide cuando quiere y no
-- es una cuota del equipo. La acción «Tiempo» es solo del equipo y gasta una de sus cuotas.

alter table public.tournaments
  add column timeouts_per_period smallint not null default 1
    check (timeouts_per_period between 1 and 5);

comment on column public.tournaments.timeouts_per_period is
  'Tiempos muertos que cada equipo puede pedir por período. 1 por defecto (rules-cmas 14.2.6).';

-- Firma con los mismos tipos y otro default: hay que soltar la anterior antes (42P13).
drop function if exists public.record_timeout(uuid, uuid);

create or replace function public.record_timeout(
  p_match_id uuid,
  p_team_id uuid
)
returns public.matches
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_match public.matches;
  v_seconds smallint;
  v_limit smallint;
  v_used int;
  v_result public.matches;
begin
  v_match := app.require_scoreable(p_match_id);

  if v_match.clock_state = 'idle' then
    raise exception 'match_not_started' using errcode = 'KR073';
  end if;
  if v_match.clock_state = 'finished' then
    raise exception 'match_finished' using errcode = 'KR074';
  end if;

  if p_team_id is null or not exists (
    select 1 from public.teams t
    where t.id = p_team_id and t.tournament_id = v_match.tournament_id
  ) then
    raise exception 'event_invalid' using errcode = 'KR076';
  end if;

  select t.timeout_seconds, t.timeouts_per_period into v_seconds, v_limit
  from public.tournaments t where t.id = v_match.tournament_id;

  select count(*) into v_used
  from public.match_events e
  where e.match_id = p_match_id
    and e.kind = 'timeout'
    and e.annulled_at is null
    and e.team_id = p_team_id
    and e.period = greatest(v_match.period, 1);

  if v_used >= coalesce(v_limit, 1) then
    raise exception 'timeout_already_used' using errcode = 'KR080';
  end if;

  update public.matches m
     set elapsed_ms = app.match_clock_ms(v_match),
         running_since = null,
         clock_state = case when m.clock_state = 'running' then 'paused' else m.clock_state end,
         timeout_ends_at = clock_timestamp() + make_interval(secs => v_seconds),
         timeout_team_id = p_team_id
   where m.id = p_match_id
  returning * into v_result;

  insert into public.match_events (
    match_id, tournament_id, kind, team_id, period, clock_ms, duration_seconds, created_by
  ) values (
    p_match_id, v_match.tournament_id, 'timeout', p_team_id,
    greatest(v_match.period, 1), app.match_clock_ms(v_match), v_seconds, v_actor
  );

  return v_result;
end;
$$;

comment on function public.record_timeout(uuid, uuid) is
  'Tiempo muerto de un equipo: pausa el reloj y descuenta una de sus cuotas del período (14.2.6; `timeouts_per_period`). Errores: KR012, KR050, KR070, KR073, KR074, KR076, KR080.';

drop function if exists public.update_tournament_settings(uuid, public.team_mode, boolean, date, smallint, smallint, smallint);

create or replace function public.update_tournament_settings(
  p_id uuid,
  p_team_mode public.team_mode,
  p_registration_open boolean,
  p_registration_closes_on date default null,
  p_period_minutes smallint default null,
  p_timeout_seconds smallint default null,
  p_intermission_minutes smallint default null,
  p_timeouts_per_period smallint default null
)
returns public.tournaments
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_tournament public.tournaments;
begin
  if v_actor is null or not exists (select 1 from public.profiles p where p.id = v_actor) then
    raise exception 'not_authenticated' using errcode = 'KR012';
  end if;

  if not exists (select 1 from public.tournaments t where t.id = p_id) then
    raise exception 'tournament_not_found: %', p_id using errcode = 'KR007';
  end if;

  if not app.can_manage_tournament(p_id) then
    raise exception 'tournament_not_editable: %', p_id using errcode = 'KR013';
  end if;

  if p_period_minutes is not null and (p_period_minutes < 1 or p_period_minutes > 30) then
    raise exception 'period_invalid' using errcode = 'KR079';
  end if;

  if p_timeout_seconds is not null and (p_timeout_seconds < 10 or p_timeout_seconds > 300) then
    raise exception 'timeout_invalid' using errcode = 'KR081';
  end if;

  if p_intermission_minutes is not null
     and (p_intermission_minutes < 1 or p_intermission_minutes > 15) then
    raise exception 'intermission_invalid' using errcode = 'KR082';
  end if;

  if p_timeouts_per_period is not null
     and (p_timeouts_per_period < 1 or p_timeouts_per_period > 5) then
    raise exception 'timeout_invalid' using errcode = 'KR081';
  end if;

  update public.tournaments t
     set team_mode = p_team_mode,
         registration_open = p_registration_open,
         registration_closes_on = p_registration_closes_on,
         period_minutes = coalesce(p_period_minutes, t.period_minutes),
         timeout_seconds = coalesce(p_timeout_seconds, t.timeout_seconds),
         intermission_minutes = coalesce(p_intermission_minutes, t.intermission_minutes),
         timeouts_per_period = coalesce(p_timeouts_per_period, t.timeouts_per_period)
   where t.id = p_id
  returning * into v_tournament;

  return v_tournament;
end;
$$;

drop view if exists public.my_tournaments;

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
  t.period_minutes, t.timeout_seconds, t.intermission_minutes, t.timeouts_per_period
from public.tournaments t
where t.owner_id = auth.uid()
   or exists (
     select 1 from public.tournament_staff s
     where s.tournament_id = t.id and s.profile_id = auth.uid()
   );

revoke all on function public.record_timeout(uuid, uuid) from public, anon;
grant execute on function public.record_timeout(uuid, uuid) to authenticated;
grant select on public.my_tournaments to authenticated;
grant execute on function public.update_tournament_settings(uuid, public.team_mode, boolean, date, smallint, smallint, smallint, smallint) to authenticated;
