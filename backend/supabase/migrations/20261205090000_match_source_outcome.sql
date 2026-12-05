-- Krono · el origen de un lado puede ser el ganador **o el perdedor** de otro cruce
-- Alcance: dos columnas de desempate en `matches`, la validación del lado y las dos RPCs del cruce
-- personalizado. Ninguna tabla nueva.
--
-- Normativo:
--   * docs/SCOPE-V1.md §11 — un lado elige equipo u origen («Ganador de un partido» o la posición de
--     un agrupador). El tercer puesto de cualquier cuadro necesita el complemento: **el perdedor de
--     la semifinal**. Hasta acá el organizador lo escribía como etiqueta de siembra («Perdedor #9»)
--     y la línea del mapa se colgaba de un origen que decía «Ganador».
--   * docs/SCOPE-V1.md §11 — quién arma: `app.can_manage_tournament`. No se reimplementa.
--
-- Decisiones:
--   * **El desempate va en una columna propia, no en el texto.** `home_source_outcome` /
--     `away_source_outcome` son un enum de dos valores (`winner`, `loser`) con `default 'winner'`:
--     todos los cruces que ya existen —y los que crea el generador automático— siguen significando
--     lo mismo sin tocar una fila. Un etiqueta se puede escribir mal y no se puede validar; esto sí.
--   * **`loser` exige partido de origen.** Un perdedor de la nada no existe: el CHECK de la tabla lo
--     rechaza y `app.check_custom_side` lo explica antes con `KR088`. Tampoco se admite `loser` con
--     origen por agrupador —ahí el lado ya es una posición de la tabla, no el resto de un cruce.
--   * **Una regla, un lugar.** La validación nueva vive en `app.check_custom_side`, que ya valida
--     equipo, origen por partido y origen por agrupador: el alta y la edición la comparten como
--     antes. El CHECK de la tabla es la red de seguridad para quien escriba sin pasar por la RPC.
--   * **Las firmas crecen al final.** `create or replace` no agrega parámetros: las dos RPCs se
--     dropean y se recrean con el mismo orden de siempre más `p_home_source_outcome` y
--     `p_away_source_outcome` al final, con `default 'winner'`, así una llamada vieja —la del
--     frontend ya publicado— sigue funcionando y sigue significando «ganador».
--   * **`match_overview` suma las dos columnas al final** para que la lista y el mapa lean el
--     desempate sin otra consulta. `create or replace view` solo acepta columnas nuevas al final:
--     el orden anterior se conserva entero.

create type public.match_source_outcome as enum ('winner', 'loser');

alter table public.matches
  add column home_source_outcome public.match_source_outcome not null default 'winner',
  add column away_source_outcome public.match_source_outcome not null default 'winner';

alter table public.matches
  -- Un «perdedor» sin partido del que salir no significa nada.
  add constraint matches_home_source_outcome check (
    home_source_match_id is not null or home_source_outcome = 'winner'
  ),
  add constraint matches_away_source_outcome check (
    away_source_match_id is not null or away_source_outcome = 'winner'
  );

comment on column public.matches.home_source_outcome is
  'Si el lado local sale del ganador o del perdedor de `home_source_match_id`. Solo se aparta de `winner` cuando hay partido de origen. docs/SCOPE-V1.md §11.';
comment on column public.matches.away_source_outcome is
  'Si el lado visitante sale del ganador o del perdedor de `away_source_match_id`. Solo se aparta de `winner` cuando hay partido de origen. docs/SCOPE-V1.md §11.';

-- ---------------------------------------------------------------------------
-- 1. Validación del lado: el desempate del origen
-- ---------------------------------------------------------------------------

-- La firma cambia (un parámetro más): se retira la vieja antes de crear la nueva, o quedan las dos
-- y cualquier llamada de seis argumentos se vuelve ambigua.
drop function if exists app.check_custom_side(uuid, uuid, uuid, uuid, uuid, smallint);

create function app.check_custom_side(
  p_tournament_id uuid,
  p_match_id uuid,
  p_team_id uuid,
  p_source_match_id uuid,
  p_source_group_id uuid,
  p_source_group_position smallint,
  p_source_outcome public.match_source_outcome default 'winner'
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if p_team_id is not null and not exists (
    select 1 from public.teams t
    where t.id = p_team_id and t.tournament_id = p_tournament_id
  ) then
    raise exception 'team_not_in_tournament' using errcode = 'KR057';
  end if;

  perform app.check_custom_source(p_tournament_id, p_match_id, p_source_match_id);

  -- El perdedor de un cruce que no existe no es un lado: es un texto suelto.
  if coalesce(p_source_outcome, 'winner') = 'loser'
     and p_source_match_id is null then
    raise exception 'custom_source_outcome_invalid' using errcode = 'KR088';
  end if;

  if p_source_group_id is not null then
    perform app.check_custom_group(p_tournament_id, p_source_group_id);

    -- La posición de un agrupador ya es el puesto en la tabla: no tiene ganador ni perdedor.
    if coalesce(p_source_outcome, 'winner') <> 'winner' then
      raise exception 'custom_source_outcome_invalid' using errcode = 'KR088';
    end if;

    if p_source_group_position is null
       or p_source_group_position < 1
       or p_source_group_position > 8 then
      raise exception 'custom_group_position_invalid' using errcode = 'KR024';
    end if;
  elsif p_source_group_position is not null then
    -- Una posición sin agrupador no significa nada: no hay tabla de la que salir primero.
    raise exception 'custom_group_position_invalid' using errcode = 'KR024';
  end if;
end;
$$;

comment on function app.check_custom_side(uuid, uuid, uuid, uuid, uuid, smallint, public.match_source_outcome) is
  'Valida un lado del cruce personalizado: equipo del torneo (KR057), origen por partido del torneo sin ciclo (KR050, KR099) con su desempate ganador/perdedor (KR088), y origen por grupo con posición 1..8 (KR069, KR024). docs/SCOPE-V1.md §11.';

revoke all on function app.check_custom_side(uuid, uuid, uuid, uuid, uuid, smallint, public.match_source_outcome)
  from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Alta del cruce: dos parámetros más, al final
-- ---------------------------------------------------------------------------

drop function if exists public.create_custom_match(uuid, smallint, uuid, uuid, text, uuid, timestamp, uuid, uuid, uuid, uuid, smallint, uuid, smallint);

create function public.create_custom_match(
  p_tournament_id uuid,
  p_round smallint,
  p_home_team_id uuid default null,
  p_away_team_id uuid default null,
  p_title text default null,
  p_court_id uuid default null,
  p_scheduled_at timestamp default null,
  p_custom_group_id uuid default null,
  p_home_source_match_id uuid default null,
  p_away_source_match_id uuid default null,
  p_home_source_group_id uuid default null,
  p_home_source_group_position smallint default null,
  p_away_source_group_id uuid default null,
  p_away_source_group_position smallint default null,
  p_home_source_outcome public.match_source_outcome default 'winner',
  p_away_source_outcome public.match_source_outcome default 'winner'
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_tournament public.tournaments;
  v_title text;
  v_slot smallint;
  v_number integer;
  v_x integer;
  v_y integer;
  v_match_id uuid;
begin
  if v_actor is null or not exists (select 1 from public.profiles p where p.id = v_actor) then
    raise exception 'not_authenticated' using errcode = 'KR012';
  end if;

  -- El torneo se bloquea antes de elegir casilla y número: dos altas a la vez no pueden coincidir.
  select * into v_tournament from public.tournaments t where t.id = p_tournament_id for update;
  if not found then
    raise exception 'tournament_not_found: %', p_tournament_id using errcode = 'KR007';
  end if;

  if v_tournament.format <> 'custom' then
    raise exception 'fixture_not_custom: %', p_tournament_id using errcode = 'KR044';
  end if;

  if not app.can_manage_tournament(p_tournament_id) then
    raise exception 'tournament_not_editable: %', p_tournament_id using errcode = 'KR013';
  end if;

  perform app.check_custom_round(p_round);
  v_title := app.normalize_match_title(p_title);
  perform app.check_custom_group(p_tournament_id, p_custom_group_id);
  perform app.check_custom_side(
    p_tournament_id, null,
    p_home_team_id, p_home_source_match_id, p_home_source_group_id, p_home_source_group_position,
    p_home_source_outcome
  );
  perform app.check_custom_side(
    p_tournament_id, null,
    p_away_team_id, p_away_source_match_id, p_away_source_group_id, p_away_source_group_position,
    p_away_source_outcome
  );
  perform app.check_custom_match(
    p_tournament_id, null, p_home_team_id, p_away_team_id, p_court_id, p_scheduled_at
  );

  select (coalesce(max(m.slot), 0) + 1)::smallint into v_slot
  from public.matches m
  where m.tournament_id = p_tournament_id
    and m.phase = 'custom'
    and m.round = p_round;

  select coalesce(max(m.custom_number), 0) + 1 into v_number
  from public.matches m
  where m.tournament_id = p_tournament_id;

  v_x := case
    when exists (select 1 from public.custom_groups g where g.tournament_id = p_tournament_id)
      then 360
    else 40
  end + (p_round - 1) * 280;
  v_y := 40 + (v_slot - 1) * 124;

  insert into public.matches (
    tournament_id, phase, round, slot, custom_number,
    home_team_id, away_team_id, title, court_id, scheduled_at,
    custom_group_id,
    home_source_match_id, away_source_match_id,
    home_source_group_id, home_source_group_position,
    away_source_group_id, away_source_group_position,
    home_source_outcome, away_source_outcome,
    position_x, position_y
  ) values (
    p_tournament_id, 'custom', p_round, v_slot, v_number,
    p_home_team_id, p_away_team_id, v_title, p_court_id, p_scheduled_at,
    p_custom_group_id,
    p_home_source_match_id, p_away_source_match_id,
    p_home_source_group_id, p_home_source_group_position,
    p_away_source_group_id, p_away_source_group_position,
    coalesce(p_home_source_outcome, 'winner'), coalesce(p_away_source_outcome, 'winner'),
    v_x, v_y
  )
  returning id into v_match_id;

  return v_match_id;
end;
$$;

comment on function public.create_custom_match(uuid, smallint, uuid, uuid, text, uuid, timestamp, uuid, uuid, uuid, uuid, smallint, uuid, smallint, public.match_source_outcome, public.match_source_outcome) is
  'Agrega un cruce al cuadro personalizado: los dos lados pueden quedar por definir, llevar equipo, origen por partido (ganador o perdedor) o origen por grupo con posición. El slot, el número estable y la posición del nodo los asigna la base. Errores: KR012, KR007, KR044, KR013, KR046, KR047, KR057, KR050, KR069, KR024, KR099, KR088, KR053, KR058, KR052, KR059. docs/SCOPE-V1.md §11.';

revoke all on function public.create_custom_match(uuid, smallint, uuid, uuid, text, uuid, timestamp, uuid, uuid, uuid, uuid, smallint, uuid, smallint, public.match_source_outcome, public.match_source_outcome)
  from public, anon;
grant execute on function public.create_custom_match(uuid, smallint, uuid, uuid, text, uuid, timestamp, uuid, uuid, uuid, uuid, smallint, uuid, smallint, public.match_source_outcome, public.match_source_outcome)
  to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Edición del cruce: los mismos dos parámetros
-- ---------------------------------------------------------------------------

drop function if exists public.update_custom_match(uuid, smallint, uuid, uuid, text, uuid, timestamp, uuid, uuid, uuid, uuid, smallint, uuid, smallint);

create function public.update_custom_match(
  p_match_id uuid,
  p_round smallint,
  p_home_team_id uuid default null,
  p_away_team_id uuid default null,
  p_title text default null,
  p_court_id uuid default null,
  p_scheduled_at timestamp default null,
  p_custom_group_id uuid default null,
  p_home_source_match_id uuid default null,
  p_away_source_match_id uuid default null,
  p_home_source_group_id uuid default null,
  p_home_source_group_position smallint default null,
  p_away_source_group_id uuid default null,
  p_away_source_group_position smallint default null,
  p_home_source_outcome public.match_source_outcome default 'winner',
  p_away_source_outcome public.match_source_outcome default 'winner'
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_match public.matches;
  v_title text;
  v_slot smallint;
begin
  if v_actor is null or not exists (select 1 from public.profiles p where p.id = v_actor) then
    raise exception 'not_authenticated' using errcode = 'KR012';
  end if;

  select * into v_match from public.matches m where m.id = p_match_id;
  if not found then
    raise exception 'match_not_found: %', p_match_id using errcode = 'KR050';
  end if;

  if v_match.phase <> 'custom' then
    raise exception 'match_not_custom: %', p_match_id using errcode = 'KR045';
  end if;

  if not app.can_manage_tournament(v_match.tournament_id) then
    raise exception 'tournament_not_editable: %', v_match.tournament_id using errcode = 'KR013';
  end if;

  -- Mismo orden de bloqueo que el alta (torneo y después partido) para no cruzarse con un alta
  -- simultánea del mismo torneo. La fila releída con lock es la que manda de acá en adelante.
  perform 1 from public.tournaments t where t.id = v_match.tournament_id for update;

  select * into v_match from public.matches m where m.id = p_match_id for update;
  if not found then
    raise exception 'match_not_found: %', p_match_id using errcode = 'KR050';
  end if;

  if v_match.home_score is not null or v_match.away_score is not null
     or v_match.clock_state <> 'idle' then
    raise exception 'match_locked' using errcode = 'KR051';
  end if;

  perform app.check_custom_round(p_round);
  v_title := app.normalize_match_title(p_title);
  perform app.check_custom_group(v_match.tournament_id, p_custom_group_id);
  perform app.check_custom_side(
    v_match.tournament_id, p_match_id,
    p_home_team_id, p_home_source_match_id, p_home_source_group_id, p_home_source_group_position,
    p_home_source_outcome
  );
  perform app.check_custom_side(
    v_match.tournament_id, p_match_id,
    p_away_team_id, p_away_source_match_id, p_away_source_group_id, p_away_source_group_position,
    p_away_source_outcome
  );
  perform app.check_custom_match(
    v_match.tournament_id, p_match_id,
    p_home_team_id, p_away_team_id, p_court_id, p_scheduled_at
  );

  v_slot := v_match.slot;
  if p_round <> v_match.round then
    select (coalesce(max(m.slot), 0) + 1)::smallint into v_slot
    from public.matches m
    where m.tournament_id = v_match.tournament_id
      and m.phase = 'custom'
      and m.round = p_round
      and m.id <> p_match_id;
  end if;

  update public.matches m
     set round = p_round,
         slot = v_slot,
         home_team_id = p_home_team_id,
         away_team_id = p_away_team_id,
         title = v_title,
         court_id = p_court_id,
         scheduled_at = p_scheduled_at,
         custom_group_id = p_custom_group_id,
         home_source_match_id = p_home_source_match_id,
         away_source_match_id = p_away_source_match_id,
         home_source_group_id = p_home_source_group_id,
         home_source_group_position = p_home_source_group_position,
         away_source_group_id = p_away_source_group_id,
         away_source_group_position = p_away_source_group_position,
         home_source_outcome = coalesce(p_home_source_outcome, 'winner'),
         away_source_outcome = coalesce(p_away_source_outcome, 'winner')
   where m.id = p_match_id;
end;
$$;

comment on function public.update_custom_match(uuid, smallint, uuid, uuid, text, uuid, timestamp, uuid, uuid, uuid, uuid, smallint, uuid, smallint, public.match_source_outcome, public.match_source_outcome) is
  'Edita los lados (equipo y origen, con su desempate ganador/perdedor), el agrupador, la fecha, el nombre, la cancha y el horario de un cruce personalizado. Conserva el número y la posición del nodo; el slot se conserva salvo que cambie la fecha. Errores: KR012, KR050, KR045, KR013, KR051, KR046, KR047, KR057, KR069, KR024, KR099, KR088, KR053, KR058, KR052, KR059. docs/SCOPE-V1.md §11.';

revoke all on function public.update_custom_match(uuid, smallint, uuid, uuid, text, uuid, timestamp, uuid, uuid, uuid, uuid, smallint, uuid, smallint, public.match_source_outcome, public.match_source_outcome)
  from public, anon;
grant execute on function public.update_custom_match(uuid, smallint, uuid, uuid, text, uuid, timestamp, uuid, uuid, uuid, uuid, smallint, uuid, smallint, public.match_source_outcome, public.match_source_outcome)
  to authenticated;

-- ---------------------------------------------------------------------------
-- 4. La vista del partido expone el desempate
-- ---------------------------------------------------------------------------

create or replace view public.match_overview
with (security_invoker = true) as
select
  m.id,
  m.tournament_id,
  m.phase,
  m.round,
  m.slot,
  m.group_name,
  m.home_team_id,
  m.away_team_id,
  m.home_label,
  m.away_label,
  m.home_source_match_id,
  m.away_source_match_id,
  m.scheduled_at,
  e.clock_state,
  e.period,
  m.started_at,
  e.finished_at,
  e.elapsed_ms,
  (select count(*)::int from public.match_events ev
    where ev.match_id = m.id and ev.kind = 'goal'
      and ev.annulled_at is null and ev.team_id = m.home_team_id) as home_score,
  (select count(*)::int from public.match_events ev
    where ev.match_id = m.id and ev.kind = 'goal'
      and ev.annulled_at is null and ev.team_id = m.away_team_id) as away_score,
  m.court_id,
  c.name as court_name,
  m.title,
  m.custom_number,
  m.custom_group_id,
  m.home_source_group_id,
  m.home_source_group_position,
  m.away_source_group_id,
  m.away_source_group_position,
  hg.title as home_source_group_title,
  ag.title as away_source_group_title,
  cg.title as custom_group_title,
  (m.scheduled_at at time zone t.time_zone) as scheduled_at_utc,
  (m.scheduled_at at time zone t.time_zone) - app.match_starts_soon_lead() as starts_soon_at,
  (m.scheduled_at at time zone t.time_zone) + app.match_late_grace() as late_at,
  t.time_zone as tournament_time_zone,
  m.home_source_outcome,
  m.away_source_outcome
from public.matches m
cross join lateral app.match_effective(m) e
join public.tournaments t on t.id = m.tournament_id
left join public.tournament_courts c on c.id = m.court_id
left join public.custom_groups hg on hg.id = m.home_source_group_id
left join public.custom_groups ag on ag.id = m.away_source_group_id
left join public.custom_groups cg on cg.id = m.custom_group_id;

comment on view public.match_overview is
  'Partido con reloj deducido del tiempo, marcador de goles no anulados, cancha, horario de sede convertido a instante con el huso del torneo (`scheduled_at_utc`, `starts_soon_at`, `late_at`), los agrupadores del armador personalizado con su título resuelto y el desempate del origen de cada lado (`winner`/`loser`). security_invoker: la RLS de matches, tournaments y custom_groups deciden qué se ve. docs/SCOPE-V1.md §4.0 y §11.';

grant select on public.match_overview to anon, authenticated;
