-- Krono · las puertas de escritura de las imágenes de identidad
--
-- Por qué existe esta migración: `SCOPE-V1` §10 aprueba que el capitán, el vice y el delegado
-- pongan la foto y el banner de su equipo, y que el deportista vinculado cambie lo suyo. Pero la
-- RLS no lo permite por `update` directo, y hace bien: `teams` sólo deja escribir a quien
-- administra el torneo, y `players` no tiene política de update —todas sus escrituras pasan por
-- RPC—. Así que el permiso nuevo entra por donde corresponde, con una función por imagen.
--
-- Normativo:
--   * docs/SCOPE-V1.md §10 — autoservicio del equipo y del deportista.
--   * docs/ARCHITECTURE.md § Autorización — la escritura pasa por RPC; la RLS no se afloja para
--     acomodar una pantalla.
--
-- Decisiones:
--   * **Una función por imagen y por dueño**, no un `update` genérico: la ruta se valida contra el
--     dueño (prefijo con su id, sin `..`), así nadie escribe en la carpeta de otro.
--   * Pasar `null` o vacío **borra** la imagen: quitar un banner es tan legítimo como ponerlo.
--   * `set_player_photo` se redefine con `app.can_edit_player`: el capitán edita el gorro y la foto
--     de su plantel, y la persona vinculada la suya. Era sólo del torneo.
--
-- Códigos nuevos (rango 097–098):
--   KR097  image_path_invalid  — la ruta no pertenece a ese dueño

-- ---------------------------------------------------------------------------
-- app.image_path_valid: la ruta es de este dueño
-- ---------------------------------------------------------------------------

create or replace function app.image_path_valid(p_owner uuid, p_path text)
returns boolean
language sql
immutable
as $$
  select p_path is null
      or p_path = ''
      or (
        char_length(p_path) <= 200
        and starts_with(p_path, p_owner::text || '/')
        and position('..' in p_path) = 0
      );
$$;

comment on function app.image_path_valid(uuid, text) is
  'Valida que una ruta de imagen viva en la carpeta de su dueño (`<id>/…`, sin `..`, ≤ 200).';

revoke all on function app.image_path_valid(uuid, text) from public;
grant execute on function app.image_path_valid(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Equipo: foto y banner
-- ---------------------------------------------------------------------------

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

  if not exists (select 1 from public.teams t where t.id = p_team_id) then
    raise exception 'team_not_found: %', p_team_id using errcode = 'KR023';
  end if;

  if not app.can_manage_team(p_team_id) then
    raise exception 'team_not_editable: %', p_team_id using errcode = 'KR013';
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
  'Foto del equipo (bucket `team-photos`). La puede cambiar quien administra el equipo. Errores: KR012, KR023, KR013, KR097.';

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

  if not exists (select 1 from public.teams t where t.id = p_team_id) then
    raise exception 'team_not_found: %', p_team_id using errcode = 'KR023';
  end if;

  if not app.can_manage_team(p_team_id) then
    raise exception 'team_not_editable: %', p_team_id using errcode = 'KR013';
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
  'Banner del equipo (bucket `team-banners`). Mismo permiso que la foto. Errores: KR012, KR023, KR013, KR097.';

-- ---------------------------------------------------------------------------
-- Deportista: banner, y la foto con el permiso correcto
-- ---------------------------------------------------------------------------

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
  'Banner del deportista (bucket `player-banners`): lo cambia quien administra su equipo o la propia persona. Errores: KR012, KR041, KR066, KR097.';

-- La foto del deportista era sólo de quien administra el torneo. Con el autoservicio aprobado, la
-- cambia también quien administra el equipo (delegado, capitán, vice) y la persona vinculada.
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
  'Foto del deportista (bucket `player-photos`): quien administra su equipo o la propia persona. Errores: KR012, KR040, KR041, KR097.';

revoke all on function public.set_team_photo(uuid, text) from public, anon;
revoke all on function public.set_team_banner(uuid, text) from public, anon;
revoke all on function public.set_player_banner(uuid, text) from public, anon;
revoke all on function public.set_player_photo(uuid, text) from public, anon;
grant execute on function public.set_team_photo(uuid, text) to authenticated;
grant execute on function public.set_team_banner(uuid, text) to authenticated;
grant execute on function public.set_player_banner(uuid, text) to authenticated;
grant execute on function public.set_player_photo(uuid, text) to authenticated;
