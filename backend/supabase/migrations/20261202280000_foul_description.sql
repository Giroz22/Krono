-- Krono · la falta se puede describir cuando el catálogo no alcanza
-- Normativo: docs/rules-cmas.md 17.7.1 lista las infracciones; la mesa a veces ve algo que no
-- encaja en ninguna fila. En ese caso describe la falta con sus palabras.
--
-- Decisión: la falta exige **infracción del catálogo o descripción**, no las dos. El texto va a
-- `note` (no es el motivo de anulación, que vive en su propia columna) y se ve en la lista.

drop function if exists public.record_match_event(uuid, public.match_event_kind, uuid, uuid, smallint, text, boolean, text, boolean, smallint);

create or replace function public.record_match_event(
  p_match_id uuid,
  p_kind public.match_event_kind,
  p_team_id uuid,
  p_player_id uuid default null,
  p_duration_minutes smallint default null,
  p_note text default null,
  p_is_penalty boolean default false,
  p_offense_code text default null,
  p_is_expulsion boolean default false,
  p_expulsion_minutes smallint default null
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
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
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
    -- 17.3: el penal de tiempo es de 1, 2 o 5 minutos.
    raise exception 'event_invalid' using errcode = 'KR076';
  end if;

  -- La falta se identifica por la infracción del catálogo o por la descripción de la mesa.
  if p_kind = 'foul' then
    if p_offense_code is not null and not exists (
      select 1 from public.offenses o where o.code = p_offense_code
    ) then
      raise exception 'event_invalid' using errcode = 'KR076';
    end if;
    if p_offense_code is null and v_note is null then
      raise exception 'event_invalid' using errcode = 'KR076';
    end if;
  end if;

  insert into public.match_events (
    match_id, tournament_id, kind, team_id, player_id, period, clock_ms,
    duration_minutes, note, created_by, is_penalty, offense_code, is_expulsion, expulsion_minutes
  ) values (
    p_match_id, v_match.tournament_id, p_kind, p_team_id, p_player_id,
    greatest(v_match.period, 1), app.match_clock_ms(v_match),
    p_duration_minutes, v_note, v_actor,
    case when p_kind = 'foul' then coalesce(p_is_penalty, false) else false end,
    case when p_kind = 'foul' then p_offense_code else null end,
    case when p_kind = 'foul' then coalesce(p_is_expulsion, false) else false end,
    case when p_kind = 'foul' then p_expulsion_minutes else null end
  )
  returning * into v_event;

  return v_event;
end;
$$;

comment on function public.record_match_event(uuid, public.match_event_kind, uuid, uuid, smallint, text, boolean, text, boolean, smallint) is
  'Registra un evento. En la falta: infracción del catálogo 17.7.1 **o** descripción propia, jugador, y la decisión del árbitro (penal y/o expulsión). Errores: KR012, KR050, KR070, KR073, KR074, KR076.';

revoke all on function public.record_match_event(uuid, public.match_event_kind, uuid, uuid, smallint, text, boolean, text, boolean, smallint) from public, anon;
grant execute on function public.record_match_event(uuid, public.match_event_kind, uuid, uuid, smallint, text, boolean, text, boolean, smallint) to authenticated;
