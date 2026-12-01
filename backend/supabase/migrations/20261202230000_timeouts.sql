-- Krono · tiempos muertos y tiempos pedidos
-- Normativo:
--   * docs/rules-cmas.md 14.2.6 — un tiempo muerto por equipo y por período, de 60 segundos, con
--     aviso audible a los 45 s; no se permite en alargue ni en muerte súbita.
--   * docs/rules-cmas.md 14.2 — entretiempo de 3 minutos.
--   * docs/SCOPE-V1.md §4.0 — la operación en vivo y su configuración son del organizador.
--
-- Decisiones:
--   * La duración del tiempo muerto y del entretiempo se configuran por torneo, con los valores del
--     reglamento por defecto (60 s y 3 min).
--   * Un tiempo muerto **pausa el reloj** y queda como evento del partido; el original no se edita.
--   * Un tiempo de equipo exige equipo; el tiempo de jueces no. Un equipo puede pedir uno por
--     período (14.2.6) y el servidor lo verifica.

alter table public.tournaments
  add column timeout_seconds smallint not null default 60
    check (timeout_seconds between 10 and 300),
  add column intermission_minutes smallint not null default 3
    check (intermission_minutes between 1 and 15);

comment on column public.tournaments.timeout_seconds is
  'Duración del tiempo muerto de un equipo. 60 s por defecto (rules-cmas 14.2.6).';
comment on column public.tournaments.intermission_minutes is
  'Entretiempo entre períodos. 3 minutos por defecto (rules-cmas 14.2).';

alter type public.match_event_kind add value if not exists 'timeout';

alter table public.match_events
  add column duration_seconds integer check (duration_seconds is null or duration_seconds > 0);

alter table public.matches
  add column timeout_ends_at timestamptz,
  add column timeout_team_id uuid references public.teams (id) on delete set null;

comment on column public.matches.timeout_ends_at is
  'Fin del tiempo muerto en curso. NULL si no hay ninguno.';

create or replace function public.record_timeout(
  p_match_id uuid,
  p_team_id uuid default null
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

  if p_team_id is not null then
    if not exists (
      select 1 from public.teams t
      where t.id = p_team_id and t.tournament_id = v_match.tournament_id
    ) then
      raise exception 'event_invalid' using errcode = 'KR076';
    end if;

    -- 14.2.6: un tiempo muerto por equipo y por período.
    if exists (
      select 1 from public.match_events e
      where e.match_id = p_match_id
        and e.kind = 'timeout'
        and e.annulled_at is null
        and e.team_id = p_team_id
        and e.period = greatest(v_match.period, 1)
    ) then
      raise exception 'timeout_already_used' using errcode = 'KR080';
    end if;
  end if;

  -- El reloj se detiene mientras corre el tiempo muerto.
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
  'Registra un tiempo muerto (equipo, o de jueces si no hay equipo), pausa el reloj y fija su fin. Un tiempo de equipo por período (14.2.6). Errores: KR012, KR050, KR070, KR073, KR074, KR076, KR080.';

-- El reloj expone si hay un tiempo muerto en curso. La vista se rehace (cambia el orden de las
-- columnas), así que hay que soltarla primero.
drop view if exists public.match_overview;

create or replace view public.match_overview
with (security_invoker = true) as
select
  m.id, m.tournament_id, m.phase, m.round, m.slot, m.group_name,
  m.home_team_id, m.away_team_id, m.home_label, m.away_label,
  m.home_source_match_id, m.away_source_match_id,
  m.scheduled_at, m.clock_state, m.period, m.started_at, m.finished_at,
  m.timeout_ends_at, m.timeout_team_id,
  app.match_clock_ms(m) as elapsed_ms,
  (select count(*)::int from public.match_events e
    where e.match_id = m.id and e.kind = 'goal'
      and e.annulled_at is null and e.team_id = m.home_team_id) as home_score,
  (select count(*)::int from public.match_events e
    where e.match_id = m.id and e.kind = 'goal'
      and e.annulled_at is null and e.team_id = m.away_team_id) as away_score
from public.matches m;

grant select on public.match_overview to authenticated;

revoke all on function public.record_timeout(uuid, uuid) from public, anon;
grant execute on function public.record_timeout(uuid, uuid) to authenticated;
