-- Krono · operación en vivo del partido: reloj autoritativo y eventos de solo agregado
-- Alcance: el estado de reloj de un partido y el registro de lo que pasa mientras se juega.
--
-- Normativo:
--   * docs/SCOPE-V1.md §4.0 — reabierto por decisión del usuario: reloj en la base, control por
--     período, gol/penal/expulsión durante el juego, corrección por anulación visible.
--   * docs/rules-cmas.md §2 (composición) y 17.3 (penales de tiempo: 1, 2 o 5 minutos).
--
-- Decisiones:
--   * **El reloj es del servidor**: `elapsed_ms` acumula lo jugado y `running_since` marca desde
--     cuándo corre. El tiempo del partido se calcula acá; el cliente solo lo muestra. Si quien
--     opera pierde la conexión, el reloj no se detiene.
--   * **Un solo partido en curso por torneo**: la mesa opera de a uno; dos relojes abiertos en el
--     mismo torneo son un error de operación, no una funcionalidad.
--   * **Los eventos no se editan**: corregir es **anular** con motivo; la anulación sella quién y
--     cuándo y deja el original en el registro. Un evento anulado no cuenta.
--   * **La mesa escribe; el resto mira**: opera quien tiene `app.can_score_tournament` (dueño,
--     admin o anotador).
--
-- Códigos de error (rango 070–079):
--   KR007  tournament_not_found     — el torneo no existe
--   KR012  not_authenticated        — no hay sesión, o el actor no tiene perfil
--   KR013  tournament_not_editable  — hay sesión, pero no administra este torneo
--   KR050  match_not_found          — el partido no existe
--   KR070  match_not_scoreable      — el actor no opera este partido (no es mesa)
--   KR071  match_already_running    — el torneo ya tiene un partido con el reloj corriendo
--   KR072  match_not_running        — el reloj no está corriendo
--   KR073  match_not_started        — el partido no empezó
--   KR074  match_finished           — el partido ya terminó
--   KR075  period_invalid           — el período pedido no es válido
--   KR076  event_invalid            — el evento no tiene sentido en ese estado (sin equipo, sin
--                                     jugador cuando corresponde, duración fuera de 1/2/5)
--   KR077  event_not_found          — el evento no existe
--   KR078  event_already_annulled   — el evento ya estaba anulado

create type public.match_clock_state as enum ('idle', 'running', 'paused', 'finished');

create type public.match_event_kind as enum ('goal', 'penalty', 'expulsion');

alter table public.matches
  add column clock_state public.match_clock_state not null default 'idle',
  add column period smallint not null default 0 check (period >= 0),
  add column elapsed_ms bigint not null default 0 check (elapsed_ms >= 0),
  add column running_since timestamptz,
  add column started_at timestamptz,
  add column finished_at timestamptz;

comment on column public.matches.elapsed_ms is
  'Tiempo jugado acumulado, en milisegundos. Con `running_since` da el reloj del partido; es la única fuente de verdad.';
comment on column public.matches.running_since is
  'Desde cuándo corre el reloj. NULL si está pausado o sin empezar.';

create table public.match_events (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches (id) on delete cascade,
  tournament_id uuid not null references public.tournaments (id) on delete cascade,
  kind public.match_event_kind not null,
  team_id uuid references public.teams (id) on delete set null,
  player_id uuid references public.players (id) on delete set null,
  period smallint not null check (period >= 1),
  -- Tiempo de partido al momento del evento, calculado por el servidor.
  clock_ms bigint not null check (clock_ms >= 0),
  -- Penal de tiempo (17.3): 1, 2 o 5 minutos. Nulo en gol y expulsión.
  duration_minutes smallint check (duration_minutes in (1, 2, 5)),
  note text check (char_length(coalesce(note, '')) <= 200),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  annulled_at timestamptz,
  annulled_by uuid references public.profiles (id) on delete set null,
  annul_reason text check (char_length(coalesce(annul_reason, '')) <= 200)
);

comment on table public.match_events is
  'Evento de un partido en vivo: gol, penal o expulsión, sellado con el tiempo de partido del servidor. Se corrige anulando, no editando. docs/SCOPE-V1.md §4.0.';

create index match_events_match_idx on public.match_events (match_id, created_at);
create index match_events_tournament_idx on public.match_events (tournament_id, created_at);

alter table public.match_events enable row level security;

create policy match_events_select on public.match_events
  for select to anon, authenticated
  using (
    app.can_score_tournament(tournament_id)
    or exists (
      select 1 from public.tournaments t
      where t.id = match_events.tournament_id and t.is_public and t.status <> 'draft'
    )
  );

-- Sin políticas de escritura: la mesa escribe por RPC.

-- ---------------------------------------------------------------------------
-- app.match_clock_ms: el reloj del partido, calculado en la base
-- ---------------------------------------------------------------------------

create or replace function app.match_clock_ms(p_match public.matches)
returns bigint
language sql
stable
as $$
  select p_match.elapsed_ms
    + case
        when p_match.clock_state = 'running' and p_match.running_since is not null
          then (extract(epoch from (clock_timestamp() - p_match.running_since)) * 1000)::bigint
        else 0
      end;
$$;

revoke all on function app.match_clock_ms(public.matches) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- public.match_clock: lectura pública del reloj de un partido
-- ---------------------------------------------------------------------------

create or replace function public.match_clock(p_match_id uuid)
returns table (
  clock_state public.match_clock_state,
  period smallint,
  elapsed_ms bigint,
  home_score integer,
  away_score integer,
  started_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_match public.matches;
begin
  select * into v_match from public.matches m where m.id = p_match_id;
  if not found then
    raise exception 'match_not_found: %', p_match_id using errcode = 'KR050';
  end if;

  return query
    select
      v_match.clock_state,
      v_match.period,
      app.match_clock_ms(v_match),
      (select count(*)::int from public.match_events e
        where e.match_id = p_match_id and e.kind = 'goal'
          and e.annulled_at is null and e.team_id = v_match.home_team_id),
      (select count(*)::int from public.match_events e
        where e.match_id = p_match_id and e.kind = 'goal'
          and e.annulled_at is null and e.team_id = v_match.away_team_id),
      v_match.started_at;
end;
$$;

comment on function public.match_clock(uuid) is
  'Reloj y marcador de un partido, calculados por el servidor. El marcador son los goles no anulados de cada equipo. docs/SCOPE-V1.md §4.0.';

revoke all on function public.match_clock(uuid) from public;
grant execute on function public.match_clock(uuid) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- app.require_scoreable: la puerta de la mesa
-- ---------------------------------------------------------------------------

create or replace function app.require_scoreable(p_match_id uuid)
returns public.matches
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_match public.matches;
begin
  if auth.uid() is null or not exists (select 1 from public.profiles p where p.id = auth.uid()) then
    raise exception 'not_authenticated' using errcode = 'KR012';
  end if;

  select * into v_match from public.matches m where m.id = p_match_id for update;
  if not found then
    raise exception 'match_not_found: %', p_match_id using errcode = 'KR050';
  end if;

  if not app.can_score_tournament(v_match.tournament_id) then
    raise exception 'match_not_scoreable: %', p_match_id using errcode = 'KR070';
  end if;

  return v_match;
end;
$$;

revoke all on function app.require_scoreable(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Control del reloj
-- ---------------------------------------------------------------------------

create or replace function public.start_match(p_match_id uuid)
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

  if exists (
    select 1 from public.matches m
    where m.tournament_id = v_match.tournament_id
      and m.id <> p_match_id
      and m.clock_state = 'running'
  ) then
    raise exception 'match_already_running' using errcode = 'KR071';
  end if;

  update public.matches m
     set clock_state = 'running',
         period = greatest(m.period, 1),
         running_since = clock_timestamp(),
         started_at = coalesce(m.started_at, now())
   where m.id = p_match_id
  returning * into v_result;

  return v_result;
end;
$$;

comment on function public.start_match(uuid) is
  'Arranca el reloj de un partido (o lo reanuda). Un solo partido corriendo por torneo. Errores: KR012, KR050, KR070, KR071, KR074. docs/SCOPE-V1.md §4.0.';

create or replace function public.pause_match(p_match_id uuid)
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

  if v_match.clock_state <> 'running' then
    raise exception 'match_not_running' using errcode = 'KR072';
  end if;

  update public.matches m
     set elapsed_ms = app.match_clock_ms(v_match),
         running_since = null,
         clock_state = 'paused'
   where m.id = p_match_id
  returning * into v_result;

  return v_result;
end;
$$;

comment on function public.pause_match(uuid) is
  'Pausa el reloj y acumula lo jugado. Errores: KR012, KR050, KR070, KR072. docs/SCOPE-V1.md §4.0.';

create or replace function public.next_period(p_match_id uuid)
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
     set period = m.period + 1,
         elapsed_ms = app.match_clock_ms(v_match),
         running_since = clock_timestamp(),
         clock_state = 'running'
   where m.id = p_match_id
  returning * into v_result;

  return v_result;
end;
$$;

comment on function public.next_period(uuid) is
  'Cierra el período actual y arranca el siguiente con el reloj corriendo. Errores: KR012, KR050, KR070, KR073, KR074. docs/SCOPE-V1.md §4.0.';

create or replace function public.finish_match(p_match_id uuid)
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
         clock_state = 'finished',
         finished_at = now(),
         home_score = (
           select count(*)::int from public.match_events e
           where e.match_id = p_match_id and e.kind = 'goal'
             and e.annulled_at is null and e.team_id = v_match.home_team_id
         ),
         away_score = (
           select count(*)::int from public.match_events e
           where e.match_id = p_match_id and e.kind = 'goal'
             and e.annulled_at is null and e.team_id = v_match.away_team_id
         )
   where m.id = p_match_id
  returning * into v_result;

  return v_result;
end;
$$;

comment on function public.finish_match(uuid) is
  'Cierra el partido: detiene el reloj y sella el marcador con los goles no anulados. Errores: KR012, KR050, KR070, KR073, KR074. docs/SCOPE-V1.md §4.0.';

-- ---------------------------------------------------------------------------
-- Eventos
-- ---------------------------------------------------------------------------

create or replace function public.record_match_event(
  p_match_id uuid,
  p_kind public.match_event_kind,
  p_team_id uuid,
  p_player_id uuid default null,
  p_duration_minutes smallint default null,
  p_note text default null
)
returns public.match_events
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_match public.matches;
  v_event public.match_events;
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

  if p_player_id is not null and not exists (
    select 1 from public.players p where p.id = p_player_id and p.team_id = p_team_id
  ) then
    raise exception 'event_invalid' using errcode = 'KR076';
  end if;

  if p_kind = 'penalty' and p_duration_minutes is null then
    raise exception 'event_invalid' using errcode = 'KR076';
  end if;
  if p_duration_minutes is not null and p_duration_minutes not in (1, 2, 5) then
    -- 17.3: el penal de tiempo es de 1, 2 o 5 minutos; cualquier otro valor no existe.
    raise exception 'event_invalid' using errcode = 'KR076';
  end if;
  if p_kind <> 'penalty' and p_duration_minutes is not null then
    raise exception 'event_invalid' using errcode = 'KR076';
  end if;

  insert into public.match_events (
    match_id, tournament_id, kind, team_id, player_id, period, clock_ms,
    duration_minutes, note, created_by
  ) values (
    p_match_id, v_match.tournament_id, p_kind, p_team_id, p_player_id,
    greatest(v_match.period, 1), app.match_clock_ms(v_match),
    p_duration_minutes, nullif(btrim(coalesce(p_note, '')), ''), v_actor
  )
  returning * into v_event;

  return v_event;
end;
$$;

comment on function public.record_match_event(uuid, public.match_event_kind, uuid, uuid, smallint, text) is
  'Registra un gol, un penal (1, 2 o 5 minutos) o una expulsión, sellado con el tiempo de partido del servidor. Errores: KR012, KR050, KR070, KR073, KR074, KR076. docs/SCOPE-V1.md §4.0; rules-cmas 17.3.';

create or replace function public.annul_match_event(p_event_id uuid, p_reason text)
returns public.match_events
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_event public.match_events;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  if v_actor is null or not exists (select 1 from public.profiles p where p.id = v_actor) then
    raise exception 'not_authenticated' using errcode = 'KR012';
  end if;

  select * into v_event from public.match_events e where e.id = p_event_id for update;
  if not found then
    raise exception 'event_not_found: %', p_event_id using errcode = 'KR077';
  end if;

  if not app.can_score_tournament(v_event.tournament_id) then
    raise exception 'match_not_scoreable: %', v_event.match_id using errcode = 'KR070';
  end if;

  if v_event.annulled_at is not null then
    raise exception 'event_already_annulled' using errcode = 'KR078';
  end if;

  if v_reason is null then
    raise exception 'event_invalid' using errcode = 'KR076';
  end if;

  update public.match_events e
     set annulled_at = now(), annulled_by = v_actor, annul_reason = v_reason
   where e.id = p_event_id
  returning * into v_event;

  -- Si el partido ya está cerrado, el marcador sellado se recalcula: una anulación posterior
  -- corrige el resultado, y el registro de la anulación queda como rastro.
  update public.matches m
     set home_score = (
           select count(*)::int from public.match_events e
           where e.match_id = m.id and e.kind = 'goal'
             and e.annulled_at is null and e.team_id = m.home_team_id
         ),
         away_score = (
           select count(*)::int from public.match_events e
           where e.match_id = m.id and e.kind = 'goal'
             and e.annulled_at is null and e.team_id = m.away_team_id
         )
   where m.id = v_event.match_id and m.clock_state = 'finished';

  return v_event;
end;
$$;

comment on function public.annul_match_event(uuid, text) is
  'Anula un evento con motivo: queda el original, quién lo anuló y cuándo. No se borra ni se edita. Errores: KR012, KR070, KR076 sin motivo, KR077, KR078. docs/SCOPE-V1.md §4.0.';

-- ---------------------------------------------------------------------------
-- Privilegios
-- ---------------------------------------------------------------------------

revoke all on function public.start_match(uuid) from public, anon;
revoke all on function public.pause_match(uuid) from public, anon;
revoke all on function public.next_period(uuid) from public, anon;
revoke all on function public.finish_match(uuid) from public, anon;
revoke all on function public.record_match_event(uuid, public.match_event_kind, uuid, uuid, smallint, text) from public, anon;
revoke all on function public.annul_match_event(uuid, text) from public, anon;

grant execute on function public.start_match(uuid) to authenticated;
grant execute on function public.pause_match(uuid) to authenticated;
grant execute on function public.next_period(uuid) to authenticated;
grant execute on function public.finish_match(uuid) to authenticated;
grant execute on function public.record_match_event(uuid, public.match_event_kind, uuid, uuid, smallint, text) to authenticated;
grant execute on function public.annul_match_event(uuid, text) to authenticated;
