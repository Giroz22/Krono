-- Krono · autoservicio: el gorro de sus jugadores y el techo del torneo cerrado
--
-- Por qué existe esta migración: `SCOPE-V1` §10 aprobó que el capitán y el vicecapitán cambien el
-- gorro de sus jugadores, y que nada de eso se pueda tocar cuando el torneo ya terminó. La
-- migración anterior dejó el nombre del equipo (`update_team` con `app.can_manage_team`) y las
-- cuatro imágenes, pero el gorro seguía pasando por `update_player`, que exige administrar el
-- torneo y además deja mover de equipo, cambiar capitanías y el estado. Un capitán no tiene por
-- qué poder hacer todo eso: se agrega una función angosta, una sola cosa y su permiso.
--
-- Normativo:
--   * docs/SCOPE-V1.md §10 — autoservicio del equipo y del deportista; el techo es el estado del
--     torneo: un torneo `finished` ya no se edita.
--   * docs/rules-cmas.md §2 — el número de gorro es del plantel y es único por equipo; esto no
--     toca el juego ni los resultados.
--
-- Decisiones:
--   * **El techo vive en cada escritura, no en `app.can_manage_team`**: esa función también decide
--     qué se lee (la bandeja de invitaciones, la visibilidad del equipo). Cerrar el torneo no puede
--     dejar a alguien sin ver lo que ya ve; sólo se cierra la escritura.
--   * `set_player_cap` reusa `app.check_player` para no duplicar las reglas del gorro (rango y
--     unicidad por equipo).
--
-- Código nuevo (rango 098):
--   KR098  tournament_closed  — el torneo ya terminó; no se edita

-- ---------------------------------------------------------------------------
-- 1. El techo: ¿este torneo todavía se edita?
-- ---------------------------------------------------------------------------

create or replace function app.tournament_open(p_tournament uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.tournaments t
    where t.id = p_tournament and t.status <> 'finished'
  );
$$;

comment on function app.tournament_open(uuid) is
  '¿El torneo sigue editable? Sólo `finished` lo cierra (SCOPE-V1 §10). Se evalúa en cada escritura del autoservicio.';

revoke all on function app.tournament_open(uuid) from public;
grant execute on function app.tournament_open(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 2. El gorro: lo cambia quien administra el equipo o la propia persona
-- ---------------------------------------------------------------------------

create or replace function public.set_player_cap(p_player_id uuid, p_cap_number integer)
returns public.players
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_player public.players;
begin
  if v_actor is null then
    raise exception 'not_authenticated' using errcode = 'KR012';
  end if;

  select * into v_player from public.players p where p.id = p_player_id;
  if not found then
    raise exception 'player_not_found: %', p_player_id using errcode = 'KR066';
  end if;

  if not app.can_edit_player(p_player_id) then
    raise exception 'player_not_editable: %', p_player_id using errcode = 'KR041';
  end if;

  if not app.tournament_open(v_player.tournament_id) then
    raise exception 'tournament_closed: %', v_player.tournament_id using errcode = 'KR098';
  end if;

  perform app.check_player(
    v_player.tournament_id, v_player.team_id,
    v_player.first_name, v_player.last_name,
    p_cap_number, v_player.is_captain, v_player.is_vice_captain, v_player.id
  );

  update public.players p
     set cap_number = p_cap_number::smallint
   where p.id = p_player_id
  returning * into v_player;

  return v_player;
end;
$$;

comment on function public.set_player_cap(uuid, integer) is
  'Cambia el número de gorro dentro del equipo. Lo puede hacer quien administra el equipo o la persona vinculada. Errores: KR012, KR041, KR061, KR062, KR066, KR098. docs/SCOPE-V1.md §10.';

revoke all on function public.set_player_cap(uuid, integer) from public, anon;
grant execute on function public.set_player_cap(uuid, integer) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. El techo se aplica a las escrituras del autoservicio
-- ---------------------------------------------------------------------------
-- Se redefinen las funciones que ya existían agregando el guardia del torneo cerrado. El resto
-- del cuerpo es el mismo: los permisos, la validación de la ruta y el borrado con vacío no cambian.

create or replace function public.update_team(
  p_team_id uuid,
  p_name text
)
returns public.teams
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_team public.teams;
  v_name text := btrim(coalesce(p_name, ''));
begin
  if v_actor is null or not exists (select 1 from public.profiles p where p.id = v_actor) then
    raise exception 'not_authenticated' using errcode = 'KR012';
  end if;

  select * into v_team from public.teams t where t.id = p_team_id;
  if not found then
    raise exception 'team_not_found: %', p_team_id using errcode = 'KR023';
  end if;

  -- El nombre del equipo lo corrige quien lo administra: el torneo o el propio equipo.
  if not app.can_manage_team(p_team_id) then
    raise exception 'tournament_not_editable: %', v_team.tournament_id using errcode = 'KR013';
  end if;

  if not app.tournament_open(v_team.tournament_id) then
    raise exception 'tournament_closed: %', v_team.tournament_id using errcode = 'KR098';
  end if;

  if char_length(v_name) < 2 or char_length(v_name) > 60 then
    raise exception 'team_name_invalid' using errcode = 'KR020';
  end if;

  if exists (
    select 1 from public.teams t
    where t.tournament_id = v_team.tournament_id
      and lower(t.name) = lower(v_name)
      and t.id <> p_team_id
  ) then
    raise exception 'team_name_taken: %', v_name using errcode = 'KR068';
  end if;

  update public.teams t
     set name = v_name
   where t.id = p_team_id
  returning * into v_team;

  return v_team;
end;
$$;

comment on function public.update_team(uuid, text) is
  'Corrige el nombre del equipo. Lo puede hacer quien administra el equipo (organizador, delegado, capitán o vice). Nombre único dentro del torneo; un torneo terminado no se edita. Errores: KR012, KR013, KR020, KR023, KR068, KR098. docs/SCOPE-V1.md §2 y §10.';

create or replace function public.set_team_photo(p_team_id uuid, p_path text)
returns public.teams
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_team public.teams;
begin
  if v_actor is null then
    raise exception 'not_authenticated' using errcode = 'KR012';
  end if;

  select * into v_team from public.teams t where t.id = p_team_id;
  if not found then
    raise exception 'team_not_found: %', p_team_id using errcode = 'KR023';
  end if;

  if not app.can_manage_team(p_team_id) then
    raise exception 'team_not_editable: %', p_team_id using errcode = 'KR013';
  end if;

  if not app.tournament_open(v_team.tournament_id) then
    raise exception 'tournament_closed: %', v_team.tournament_id using errcode = 'KR098';
  end if;

  if not app.image_path_valid(p_team_id, p_path) then
    raise exception 'image_path_invalid: %', p_path using errcode = 'KR097';
  end if;

  update public.teams t
     set photo_path = nullif(btrim(coalesce(p_path, '')), '')
   where t.id = p_team_id
  returning * into v_team;

  return v_team;
end;
$$;

comment on function public.set_team_photo(uuid, text) is
  'Foto del equipo (bucket `team-photos`). La puede cambiar quien administra el equipo. Errores: KR012, KR023, KR013, KR097, KR098.';

create or replace function public.set_team_banner(p_team_id uuid, p_path text)
returns public.teams
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_team public.teams;
begin
  if v_actor is null then
    raise exception 'not_authenticated' using errcode = 'KR012';
  end if;

  select * into v_team from public.teams t where t.id = p_team_id;
  if not found then
    raise exception 'team_not_found: %', p_team_id using errcode = 'KR023';
  end if;

  if not app.can_manage_team(p_team_id) then
    raise exception 'team_not_editable: %', p_team_id using errcode = 'KR013';
  end if;

  if not app.tournament_open(v_team.tournament_id) then
    raise exception 'tournament_closed: %', v_team.tournament_id using errcode = 'KR098';
  end if;

  if not app.image_path_valid(p_team_id, p_path) then
    raise exception 'image_path_invalid: %', p_path using errcode = 'KR097';
  end if;

  update public.teams t
     set banner_path = nullif(btrim(coalesce(p_path, '')), '')
   where t.id = p_team_id
  returning * into v_team;

  return v_team;
end;
$$;

comment on function public.set_team_banner(uuid, text) is
  'Banner del equipo (bucket `team-banners`). Mismo permiso que la foto. Errores: KR012, KR023, KR013, KR097, KR098.';

create or replace function public.set_player_banner(p_player_id uuid, p_path text)
returns public.players
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_player public.players;
begin
  if v_actor is null then
    raise exception 'not_authenticated' using errcode = 'KR012';
  end if;

  select * into v_player from public.players p where p.id = p_player_id;
  if not found then
    raise exception 'player_not_found: %', p_player_id using errcode = 'KR066';
  end if;

  if not app.can_edit_player(p_player_id) then
    raise exception 'player_not_editable: %', p_player_id using errcode = 'KR041';
  end if;

  if not app.tournament_open(v_player.tournament_id) then
    raise exception 'tournament_closed: %', v_player.tournament_id using errcode = 'KR098';
  end if;

  if not app.image_path_valid(p_player_id, p_path) then
    raise exception 'image_path_invalid: %', p_path using errcode = 'KR097';
  end if;

  update public.players p
     set banner_path = nullif(btrim(coalesce(p_path, '')), '')
   where p.id = p_player_id
  returning * into v_player;

  return v_player;
end;
$$;

comment on function public.set_player_banner(uuid, text) is
  'Banner del deportista (bucket `player-banners`): lo cambia quien administra su equipo o la propia persona. Errores: KR012, KR041, KR066, KR097, KR098.';

create or replace function public.set_player_photo(p_player_id uuid, p_path text)
returns public.players
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_player public.players;
begin
  if v_actor is null then
    raise exception 'not_authenticated' using errcode = 'KR012';
  end if;

  select * into v_player from public.players p where p.id = p_player_id;
  if not found then
    raise exception 'player_not_found: %', p_player_id using errcode = 'KR040';
  end if;

  if not app.can_edit_player(p_player_id) then
    raise exception 'player_not_editable: %', p_player_id using errcode = 'KR041';
  end if;

  if not app.tournament_open(v_player.tournament_id) then
    raise exception 'tournament_closed: %', v_player.tournament_id using errcode = 'KR098';
  end if;

  if not app.image_path_valid(p_player_id, p_path) then
    raise exception 'image_path_invalid: %', p_path using errcode = 'KR097';
  end if;

  update public.players p
     set photo_path = nullif(btrim(coalesce(p_path, '')), '')
   where p.id = p_player_id
  returning * into v_player;

  return v_player;
end;
$$;

comment on function public.set_player_photo(uuid, text) is
  'Foto del deportista (bucket `player-photos`): quien administra su equipo o la propia persona. Errores: KR012, KR040, KR041, KR097, KR098.';
