-- Krono · duración del período y reloj acotado
-- Normativo:
--   * docs/rules-cmas.md 14.2 — el partido regular son dos períodos de 15 minutos; 15.1.5 pide
--     aviso audible 30 s antes de cada período.
--   * docs/rules-cmas.md 15.3.3 — la detención del reloj es discrecional del árbitro: por eso el
--     final del período avisa y pausa, pero la mesa puede reanudar si el árbitro manda seguir.
--   * docs/SCOPE-V1.md §4.0 — reloj del servidor.
--
-- Decisiones:
--   * `tournaments.period_minutes` es la duración de cada período (15 por defecto, 14.2) y la
--     define el organizador en la configuración del torneo.
--   * Se guarda `period_started_ms`: el tiempo total acumulado al empezar el período actual. El
--     reloj del período es `elapsed - period_started_ms`, calculado en la base.
--   * El período es **acotado**: cuando el reloj del período llega a cero, la aplicación avisa y
--     pausa. No es un cronómetro abierto esperando que alguien lo corte.

alter table public.tournaments
  add column period_minutes smallint not null default 15
    check (period_minutes between 1 and 30);

comment on column public.tournaments.period_minutes is
  'Duración de cada período en minutos. 15 por defecto (rules-cmas 14.2); la define el organizador.';

alter table public.matches
  add column period_started_ms bigint not null default 0 check (period_started_ms >= 0);

comment on column public.matches.period_started_ms is
  'Tiempo total acumulado al empezar el período actual. El reloj del período es la diferencia con `elapsed_ms`.';

-- La vista del panel agrega la columna al final: la pantalla de configuración la necesita.
create or replace view public.my_tournaments
with (security_invoker = true) as
select
  t.id, t.slug, t.name, t.category, t.format, t.status, t.is_public, t.owner_id, t.venue,
  t.starts_on, t.ends_on, t.squad_max, t.lineup_max, t.self_registration,
  t.created_at, t.updated_at,
  case
    when t.owner_id = auth.uid() then 'owner'
    else (
      select s.role::text
      from public.tournament_staff s
      where s.tournament_id = t.id and s.profile_id = auth.uid()
    )
  end as my_role,
  t.published_at, t.registration_open, t.registration_closes_on, t.team_mode,
  t.period_minutes
from public.tournaments t
where t.owner_id = auth.uid()
   or exists (
     select 1 from public.tournament_staff s
     where s.tournament_id = t.id and s.profile_id = auth.uid()
   );

-- ---------------------------------------------------------------------------
-- Configuración: la duración del período se edita con los demás ajustes
-- ---------------------------------------------------------------------------

-- Cambian la firma y el tipo de retorno: hay que soltar las versiones anteriores.
drop function if exists public.match_clock(uuid);
drop function if exists public.update_tournament_settings(uuid, public.team_mode, boolean, date);

create or replace function public.update_tournament_settings(
  p_id uuid,
  p_team_mode public.team_mode,
  p_registration_open boolean,
  p_registration_closes_on date default null,
  p_period_minutes smallint default null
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

  update public.tournaments t
     set team_mode = p_team_mode,
         registration_open = p_registration_open,
         registration_closes_on = p_registration_closes_on,
         period_minutes = coalesce(p_period_minutes, t.period_minutes)
   where t.id = p_id
  returning * into v_tournament;

  return v_tournament;
end;
$$;

comment on function public.update_tournament_settings(uuid, public.team_mode, boolean, date, smallint) is
  'Ajustes del torneo: quién crea equipos, ventana de inscripción y duración del período (1–30 min, 15 por defecto). Errores: KR007, KR012, KR013, KR079.';

-- ---------------------------------------------------------------------------
-- Arranque de período: sella desde qué tiempo total empieza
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
         -- Si el período arranca de cero, el período empieza acá.
         period_started_ms = case when m.period = 0 then m.elapsed_ms else m.period_started_ms end,
         running_since = clock_timestamp(),
         started_at = coalesce(m.started_at, clock_timestamp())
   where m.id = p_match_id
  returning * into v_result;

  return v_result;
end;
$$;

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

  v_elapsed := app.match_clock_ms(v_match);

  update public.matches m
     set period = m.period + 1,
         elapsed_ms = v_elapsed,
         period_started_ms = v_elapsed,
         running_since = clock_timestamp(),
         clock_state = 'running'
   where m.id = p_match_id
  returning * into v_result;

  return v_result;
end;
$$;

-- ---------------------------------------------------------------------------
-- Lectura del reloj: período acotado y total
-- ---------------------------------------------------------------------------

create or replace function public.match_clock(p_match_id uuid)
returns table (
  clock_state public.match_clock_state,
  period smallint,
  elapsed_ms bigint,
  period_ms bigint,
  period_minutes smallint,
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
      v_match.started_at;
end;
$$;

comment on function public.match_clock(uuid) is
  'Reloj y marcador del partido, calculados por el servidor: total, tiempo del período actual y duración del período. docs/SCOPE-V1.md §4.0; rules-cmas 14.2.';
