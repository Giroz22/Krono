-- Krono · faltas y decisión del juez
-- Normativo: docs/rules-cmas.md §4 — una falta la registra la mesa; el árbitro decide si además es
-- penal de tiempo (1, 2 o 5 minutos, 17.3) y si hay expulsión. La mesa no inventa la sanción.
--
-- Decisión: la falta es el hecho; `is_penalty` marca que el juez la sancionó con penal. No se pide
-- duración ni jugador al registrarla: en pileta el árbitro canta el número y la sanción.

alter type public.match_event_kind add value if not exists 'foul';

alter table public.match_events
  add column is_penalty boolean not null default false;

comment on column public.match_events.is_penalty is
  'La falta que el árbitro sancionó como penal de tiempo. Sin duración: la canta el juez (17.3).';

-- La duración deja de ser obligatoria en el penal: ahora el penal es una marca de la falta.
alter table public.match_events
  drop constraint if exists match_events_duration_minutes_check;

alter table public.match_events
  add constraint match_events_duration_minutes_check
  check (duration_minutes is null or duration_minutes in (1, 2, 5));

drop function if exists public.record_match_event(uuid, public.match_event_kind, uuid, uuid, smallint, text);

create or replace function public.record_match_event(
  p_match_id uuid,
  p_kind public.match_event_kind,
  p_team_id uuid,
  p_player_id uuid default null,
  p_duration_minutes smallint default null,
  p_note text default null,
  p_is_penalty boolean default false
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

  if p_duration_minutes is not null and p_duration_minutes not in (1, 2, 5) then
    raise exception 'event_invalid' using errcode = 'KR076';
  end if;

  insert into public.match_events (
    match_id, tournament_id, kind, team_id, player_id, period, clock_ms,
    duration_minutes, note, created_by, is_penalty
  ) values (
    p_match_id, v_match.tournament_id, p_kind, p_team_id, p_player_id,
    greatest(v_match.period, 1), app.match_clock_ms(v_match),
    p_duration_minutes, nullif(btrim(coalesce(p_note, '')), ''), v_actor,
    case when p_kind = 'foul' then coalesce(p_is_penalty, false) else false end
  )
  returning * into v_event;

  return v_event;
end;
$$;

comment on function public.record_match_event(uuid, public.match_event_kind, uuid, uuid, smallint, text, boolean) is
  'Registra gol, falta (con `is_penalty` si el juez dio penal), expulsión o tiempo, sellado con el tiempo del servidor. Errores: KR012, KR050, KR070, KR073, KR074, KR076. docs/SCOPE-V1.md §4.0; rules-cmas 17.3.';

revoke all on function public.record_match_event(uuid, public.match_event_kind, uuid, uuid, smallint, text, boolean) from public, anon;
grant execute on function public.record_match_event(uuid, public.match_event_kind, uuid, uuid, smallint, text, boolean) to authenticated;
