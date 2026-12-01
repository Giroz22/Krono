-- Krono · catálogo de infracciones (regla 17.7.1) y falta completa
-- Normativo: docs/rules-cmas.md §5.4 — las 24 infracciones de la tabla 17.7.1 con su escalado.
-- Es **dato**, no código: se carga como catálogo semilla y la falta lo referencia.
--
-- Decisiones:
--   * La falta guarda **qué** pasó (`offense_code`), **a quién** (`player_id`, opcional) y la
--     decisión del árbitro: si fue penal de tiempo (`is_penalty`) y si hubo expulsión
--     (`is_expulsion`, con minutos opcionales). El sistema no decide la sanción: la registra.
--   * El catálogo es de solo lectura desde el cliente: lo carga la migración.

create table public.offenses (
  code text primary key,
  label text not null,
  sort_order smallint not null
);

comment on table public.offenses is
  'Catálogo de infracciones de rules-cmas 17.7.1 (docs/rules-cmas.md §5.4). Dato normativo, no configurable por torneo.';

insert into public.offenses (code, label, sort_order) values
  ('16.3.1', 'Pararse o impulsarse del área de juego', 1),
  ('16.3.3', 'Retrasar el juego', 2),
  ('16.3.4', 'Más de 6 en el agua o sustitución ilegal', 3),
  ('16.3.5', 'Avanzar el puck ilegalmente', 4),
  ('16.3.6', 'Manipular el puck con la mano', 5),
  ('16.3.7', 'Levantar o llevar el puck', 6),
  ('16.3.8', 'Obstrucción (carga, bloqueo, defensa)', 7),
  ('16.3.9', 'Conducta antideportiva', 8),
  ('16.3.10', 'Detener ilegalmente un gol', 9),
  ('16.3.11', 'Cubrir u obstruir el puck', 10),
  ('16.3.12', 'Obtener el puck obstruyendo', 11),
  ('16.3.13', 'Sujetar a un rival', 12),
  ('16.3.14', 'Quitarse el equipamiento', 13),
  ('16.3.15', 'Insultos', 14),
  ('16.3.16', 'Rechazar la decisión del árbitro', 15),
  ('16.3.17', 'Agresión', 16),
  ('16.3.18', 'Agarrarse de barreras o arcos', 17),
  ('16.3.19', 'Uso ilegal del brazo libre', 18),
  ('16.3.20', 'Sacar el puck del arco a propósito', 19),
  ('16.3.21', 'Juego peligroso (incluye golpes en la cabeza)', 20),
  ('16.3.22', 'Salir mal del banco de penales', 21),
  ('16.3.23', 'Infracciones de stick', 22),
  ('16.3.24', 'Sacar el puck fuera de la cancha', 23)
on conflict (code) do nothing;

alter table public.offenses enable row level security;
create policy offenses_select_all on public.offenses for select to anon, authenticated using (true);

alter table public.match_events
  add column offense_code text references public.offenses (code) on delete set null,
  add column is_expulsion boolean not null default false,
  add column expulsion_minutes smallint check (expulsion_minutes is null or expulsion_minutes between 1 and 20);

drop function if exists public.record_match_event(uuid, public.match_event_kind, uuid, uuid, smallint, text, boolean);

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

  -- Una falta tiene que decir cuál de las 24 infracciones es (17.7.1).
  if p_kind = 'foul' and (p_offense_code is null or not exists (
    select 1 from public.offenses o where o.code = p_offense_code
  )) then
    raise exception 'event_invalid' using errcode = 'KR076';
  end if;

  insert into public.match_events (
    match_id, tournament_id, kind, team_id, player_id, period, clock_ms,
    duration_minutes, note, created_by, is_penalty, offense_code, is_expulsion, expulsion_minutes
  ) values (
    p_match_id, v_match.tournament_id, p_kind, p_team_id, p_player_id,
    greatest(v_match.period, 1), app.match_clock_ms(v_match),
    p_duration_minutes, nullif(btrim(coalesce(p_note, '')), ''), v_actor,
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
  'Registra un evento. En la falta: infracción del catálogo 17.7.1, jugador, y la decisión del árbitro (penal y/o expulsión). Errores: KR012, KR050, KR070, KR073, KR074, KR076.';

revoke all on function public.record_match_event(uuid, public.match_event_kind, uuid, uuid, smallint, text, boolean, text, boolean, smallint) from public, anon;
grant execute on function public.record_match_event(uuid, public.match_event_kind, uuid, uuid, smallint, text, boolean, text, boolean, smallint) to authenticated;
