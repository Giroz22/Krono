-- Krono · fixture personalizado
-- Alcance: el cuarto formato de torneo se arma a mano. Un partido personalizado es **un partido
-- real**: fase `custom`, equipos del torneo, cancha y horario opcionales, y la misma mesa, el mismo
-- reloj y la misma tabla que cualquier otro cruce. No hay motor de cuadro: lo dibuja quien organiza.
--
-- Normativo:
--   * docs/SCOPE-V1.md §11 — el formato personalizado, quién arma el cuadro (`app.can_manage_tournament`),
--     las tres RPCs (`create_custom_match`, `update_custom_match`, `delete_custom_match`), las
--     invariantes que viven en la base y las opciones que viven en el canva.
--   * docs/SCOPE-V1.md §11 — en ese formato `generate_fixture` no genera: rechaza con `KR043`.
--   * docs/SCOPE-V1.md §11 — «la tabla de posiciones lo cuenta en una sola tabla, sin grupo»: no hay
--     tabla nueva ni vista nueva; `public.standings` ya incluye toda fase que no sea `playoff`.
--   * docs/ARCHITECTURE.md § Autorización — la regla de permiso es `app.can_manage_tournament`, que
--     ya reúne dueño, staff `admin` y administración de plataforma. No se repite ni se reimplementa.
--   * docs/ARCHITECTURE.md § Autorización — las vistas y tablas nuevas nacen con RLS; acá no hay
--     tabla nueva, así que la RLS que cubre esto es la de `public.matches` (lectura por dueño,
--     staff o torneo publicado y público; escritura solo por RPC `security definer`).
--
-- Decisiones:
--   * **Una regla, un lugar.** Las invariantes del cruce (equipos del torneo, equipos distintos,
--     cancha del torneo y activa, choques de horario) viven en `app.check_custom_match` y las usan
--     el alta y la edición. La fecha válida y el nombre recortado viven en dos auxiliares del mismo
--     esquema. Ninguna de las tres RPC repite una condición que otra ya valida.
--   * **`slot` lo decide la base.** El cliente no elige el orden dentro de la fecha: se asigna
--     `max(slot) + 1` y el nodo nace en su columna del canva (`position_x` por fecha,
--     `position_y` por casilla). Mover el nodo después es arrastrarlo, no editar el cruce.
--   * **La posición no se toca al editar.** `update_custom_match` cambia equipos, fecha, nombre,
--     cancha y horario; el dibujo lo mueve el organizador con `save_match_positions`.
--   * **Choques con lo no terminado.** Un partido `finished` ya no puede chocar: se jugó. Solo se
--     comparan horarios contra cruces que siguen abiertos (`clock_state <> 'finished'`).
--   * **Se bloquea el torneo antes de decidir el `slot`.** Dos altas simultáneas en la misma fecha
--     elegirían la misma casilla; el `for update` sobre la fila del torneo las pone en serie (alta y
--     edición guardan el mismo orden de bloqueo: torneo y después partido).
--
-- Códigos de error:
--   KR012  not_authenticated         — no hay sesión, o el actor no tiene perfil
--   KR013  tournament_not_editable   — hay sesión, pero no administra este torneo
--   KR043  fixture_custom_manual     — el torneo es personalizado: no hay fixture que generar
--   KR044  fixture_not_custom        — el torneo no es personalizado: no admite cruces a mano
--   KR045  match_not_custom          — el cruce no es de fase personalizada
--   KR046  round_invalid             — la fecha (ronda) pedida no está entre 1 y 99
--   KR047  match_title_invalid       — el nombre del nodo supera los 60 caracteres
--   KR050  match_not_found           — el cruce no existe
--   KR051  match_locked              — el cruce tiene resultado o el reloj no está en `idle`
--   KR052  team_schedule_conflict    — un equipo ya juega a esa misma hora
--   KR053  same_team                 — un equipo no se enfrenta a sí mismo
--   KR057  team_not_in_tournament    — el equipo no es del torneo (o falta uno de los dos)
--   KR058  court_not_in_tournament   — la cancha no es del torneo o está inactiva
--   KR059  court_schedule_conflict   — la cancha ya está ocupada a esa misma hora
--
-- Fuera del alcance (§11): encadenar un cruce personalizado con el ganador de otro. Eso se sigue
-- resolviendo con los formatos automáticos; acá un cruce siempre tiene dos equipos explícitos.

-- ---------------------------------------------------------------------------
-- 1. El formato personalizado no genera fixture
-- ---------------------------------------------------------------------------

create or replace function public.generate_fixture(
  p_tournament_id uuid,
  p_replace boolean default false
)
returns int
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_created int;
begin
  -- El permiso se consulta acá para no cambiar la respuesta de quien no administra: para esa
  -- persona la puerta sigue cerrando en `KR013` dentro del generador, sin filtrar el formato.
  if exists (
    select 1
    from public.tournaments t
    where t.id = p_tournament_id
      and t.format = 'custom'
  ) and app.can_manage_tournament(p_tournament_id) then
    raise exception 'fixture_custom_manual: %', p_tournament_id using errcode = 'KR043';
  end if;

  v_created := app.generate_fixture_core(p_tournament_id, p_replace);
  perform app.fixture_layout(p_tournament_id);
  return v_created;
end;
$$;

comment on function public.generate_fixture(uuid, boolean) is
  'Genera el fixture del torneo según su formato y lo reparte en el mapa. Un torneo personalizado no se genera: rechaza con KR043 y el cuadro se arma con create_custom_match. Reproducible: los equipos se ordenan por nombre. Errores: KR007, KR012, KR013, KR040, KR041, KR042, KR043. docs/SCOPE-V1.md §3 y §11.';

revoke all on function public.generate_fixture(uuid, boolean) from public, anon;
grant execute on function public.generate_fixture(uuid, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Invariantes del cruce personalizado (una regla, un lugar)
-- ---------------------------------------------------------------------------

-- La fecha de un cruce personalizado es una ronda más: entera, de 1 a 99.
create or replace function app.check_custom_round(p_round smallint)
returns void
language plpgsql
immutable
set search_path = public, pg_temp
as $$
begin
  if p_round is null or p_round < 1 or p_round > 99 then
    raise exception 'round_invalid' using errcode = 'KR046';
  end if;
end;
$$;

comment on function app.check_custom_round(smallint) is
  'Valida la fecha de un cruce personalizado (1 a 99). docs/SCOPE-V1.md §11.';

revoke all on function app.check_custom_round(smallint) from public, anon, authenticated;

-- El nombre del nodo es opcional; se guarda recortado y una cadena en blanco es «sin nombre».
create or replace function app.normalize_match_title(p_title text)
returns text
language plpgsql
immutable
set search_path = public, pg_temp
as $$
declare
  v_title text;
begin
  if p_title is null then
    return null;
  end if;

  v_title := btrim(p_title);

  if v_title = '' then
    return null;
  end if;

  if char_length(v_title) > 60 then
    raise exception 'match_title_invalid' using errcode = 'KR047';
  end if;

  return v_title;
end;
$$;

comment on function app.normalize_match_title(text) is
  'Recorta el nombre del nodo y devuelve nulo si quedó vacío. Más de 60 caracteres: KR047. docs/SCOPE-V1.md §11.';

revoke all on function app.normalize_match_title(text) from public, anon, authenticated;

/**
 * Invariantes de un cruce personalizado.
 *
 * Concentra todo lo que un cruce personalizado no puede violar, para que el alta y la edición
 * apliquen la misma regla y no dos parecidas: los dos equipos son del torneo, son distintos, la
 * cancha es del torneo y está activa, y a esa hora ni los equipos ni la cancha están tomados por
 * otro cruce abierto. `p_exclude_match` deja fuera al propio partido cuando se edita.
 *
 * Con `p_at` nulo no se valida horario: un cruce personalizado puede existir sin programar.
 */
create or replace function app.check_custom_match(
  p_tournament_id uuid,
  p_home uuid,
  p_away uuid,
  p_court uuid,
  p_at timestamp,
  p_exclude_match uuid default null
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  -- Sin dos equipos no hay cruce: se trata como equipo ajeno para no inventar un código nuevo.
  if p_home is null or p_away is null then
    raise exception 'team_not_in_tournament' using errcode = 'KR057';
  end if;

  if p_home = p_away then
    raise exception 'same_team' using errcode = 'KR053';
  end if;

  if not exists (
    select 1 from public.teams t
    where t.id = p_home and t.tournament_id = p_tournament_id
  ) or not exists (
    select 1 from public.teams t
    where t.id = p_away and t.tournament_id = p_tournament_id
  ) then
    raise exception 'team_not_in_tournament' using errcode = 'KR057';
  end if;

  if p_court is not null and not exists (
    select 1 from public.tournament_courts c
    where c.id = p_court
      and c.tournament_id = p_tournament_id
      and c.is_active
  ) then
    raise exception 'court_not_in_tournament' using errcode = 'KR058';
  end if;

  if p_at is not null then
    -- Un equipo no juega dos partidos a la misma hora. Lo ya terminado no choca: se jugó.
    if exists (
      select 1 from public.matches m
      where m.tournament_id = p_tournament_id
        and m.id is distinct from p_exclude_match
        and m.scheduled_at = p_at
        and m.clock_state <> 'finished'
        and (m.home_team_id in (p_home, p_away) or m.away_team_id in (p_home, p_away))
    ) then
      raise exception 'team_schedule_conflict' using errcode = 'KR052';
    end if;

    -- Una cancha no se pisa.
    if p_court is not null and exists (
      select 1 from public.matches m
      where m.tournament_id = p_tournament_id
        and m.id is distinct from p_exclude_match
        and m.scheduled_at = p_at
        and m.court_id = p_court
        and m.clock_state <> 'finished'
    ) then
      raise exception 'court_schedule_conflict' using errcode = 'KR059';
    end if;
  end if;
end;
$$;

comment on function app.check_custom_match(uuid, uuid, uuid, uuid, timestamp, uuid) is
  'Invariantes de un cruce personalizado: equipos del torneo y distintos, cancha del torneo activa, sin choque de equipo ni de cancha a la misma hora. docs/SCOPE-V1.md §11.';

revoke all on function app.check_custom_match(uuid, uuid, uuid, uuid, timestamp, uuid)
  from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Alta de un cruce personalizado
-- ---------------------------------------------------------------------------

/**
 * Crea un cruce del cuadro personalizado.
 *
 * El `slot` y la posición del nodo los decide la base: la casilla es `max(slot) + 1` dentro de la
 * fecha y el nodo nace en la columna de su fecha (`40 + (fecha - 1) * 280`) y en la fila de su
 * casilla (`40 + (slot - 1) * 124`), que es la misma grilla que usa el resto del mapa.
 */
create or replace function public.create_custom_match(
  p_tournament_id uuid,
  p_round smallint,
  p_home_team_id uuid,
  p_away_team_id uuid,
  p_title text default null,
  p_court_id uuid default null,
  p_scheduled_at timestamp default null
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
  v_match_id uuid;
begin
  if v_actor is null or not exists (select 1 from public.profiles p where p.id = v_actor) then
    raise exception 'not_authenticated' using errcode = 'KR012';
  end if;

  -- El torneo se bloquea antes de elegir casilla: dos altas a la vez no pueden coincidir.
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
  perform app.check_custom_match(
    p_tournament_id, p_home_team_id, p_away_team_id, p_court_id, p_scheduled_at
  );

  select (coalesce(max(m.slot), 0) + 1)::smallint into v_slot
  from public.matches m
  where m.tournament_id = p_tournament_id
    and m.phase = 'custom'
    and m.round = p_round;

  insert into public.matches (
    tournament_id, phase, round, slot,
    home_team_id, away_team_id, title, court_id, scheduled_at,
    position_x, position_y
  ) values (
    p_tournament_id, 'custom', p_round, v_slot,
    p_home_team_id, p_away_team_id, v_title, p_court_id, p_scheduled_at,
    40 + (p_round - 1) * 280,
    40 + (v_slot - 1) * 124
  )
  returning id into v_match_id;

  return v_match_id;
end;
$$;

comment on function public.create_custom_match(uuid, smallint, uuid, uuid, text, uuid, timestamp) is
  'Agrega un cruce al cuadro personalizado: fase custom, equipos del torneo, nombre, cancha y horario opcionales. El slot y la posición del nodo los asigna la base. Errores: KR012 sin sesión, KR007 torneo inexistente, KR044 el torneo no es personalizado, KR013 no administra, KR046 fecha fuera de 1..99, KR057 equipo ajeno, KR053 mismo equipo, KR058 cancha ajena o inactiva, KR052 equipo ocupado, KR059 cancha ocupada, KR047 nombre largo. docs/SCOPE-V1.md §11.';

revoke all on function public.create_custom_match(uuid, smallint, uuid, uuid, text, uuid, timestamp)
  from public, anon;
grant execute on function public.create_custom_match(uuid, smallint, uuid, uuid, text, uuid, timestamp)
  to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Edición de un cruce personalizado
-- ---------------------------------------------------------------------------

/**
 * Edita un cruce personalizado.
 *
 * Se editan equipos, fecha, nombre, cancha y horario. El orden dentro de la fecha se conserva
 * salvo que cambie la fecha: en ese caso el cruce pasa al final de la fecha nueva
 * (`max(slot) + 1`). La posición del nodo no se toca: en el canva se mueve arrastrando.
 */
create or replace function public.update_custom_match(
  p_match_id uuid,
  p_round smallint,
  p_home_team_id uuid,
  p_away_team_id uuid,
  p_title text default null,
  p_court_id uuid default null,
  p_scheduled_at timestamp default null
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
  perform app.check_custom_match(
    v_match.tournament_id, p_home_team_id, p_away_team_id, p_court_id, p_scheduled_at, p_match_id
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
         scheduled_at = p_scheduled_at
   where m.id = p_match_id;
end;
$$;

comment on function public.update_custom_match(uuid, smallint, uuid, uuid, text, uuid, timestamp) is
  'Edita equipos, fecha, nombre, cancha y horario de un cruce personalizado. Conserva el slot salvo que cambie la fecha; la posición del nodo no se toca. Errores: KR012, KR050 no existe, KR045 no es personalizado, KR013 no administra, KR051 tiene resultado o reloj andando, KR046, KR047, KR057, KR053, KR058, KR052, KR059. docs/SCOPE-V1.md §11.';

revoke all on function public.update_custom_match(uuid, smallint, uuid, uuid, text, uuid, timestamp)
  from public, anon;
grant execute on function public.update_custom_match(uuid, smallint, uuid, uuid, text, uuid, timestamp)
  to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Borrado de un cruce personalizado
-- ---------------------------------------------------------------------------

/**
 * Borra un cruce personalizado que todavía no se jugó.
 *
 * No hace falta limpiar posiciones: el nodo se va con la fila. Un cruce con resultado o con el
 * reloj andando se conserva (`KR051`): borrarlo escondería lo que pasó en la mesa.
 */
create or replace function public.delete_custom_match(p_match_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_match public.matches;
begin
  if v_actor is null or not exists (select 1 from public.profiles p where p.id = v_actor) then
    raise exception 'not_authenticated' using errcode = 'KR012';
  end if;

  select * into v_match from public.matches m where m.id = p_match_id for update;
  if not found then
    raise exception 'match_not_found: %', p_match_id using errcode = 'KR050';
  end if;

  if v_match.phase <> 'custom' then
    raise exception 'match_not_custom: %', p_match_id using errcode = 'KR045';
  end if;

  if not app.can_manage_tournament(v_match.tournament_id) then
    raise exception 'tournament_not_editable: %', v_match.tournament_id using errcode = 'KR013';
  end if;

  if v_match.home_score is not null or v_match.away_score is not null
     or v_match.clock_state <> 'idle' then
    raise exception 'match_locked' using errcode = 'KR051';
  end if;

  delete from public.matches m where m.id = p_match_id;
end;
$$;

comment on function public.delete_custom_match(uuid) is
  'Borra un cruce personalizado sin resultado y con el reloj en idle. Errores: KR012, KR050 no existe, KR045 no es personalizado, KR013 no administra, KR051 tiene resultado o reloj andando. docs/SCOPE-V1.md §11.';

revoke all on function public.delete_custom_match(uuid) from public, anon;
grant execute on function public.delete_custom_match(uuid) to authenticated;
