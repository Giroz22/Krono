-- Krono · el equipo también corrige los datos de su plantel
--
-- Pedido del usuario (5/12): al entrar a un equipo, el capitán —además del organizador— tiene que
-- poder editar la información del deportista registrado en ese torneo. Hasta ahora el capitán,
-- el vice y el delegado solo podían tocar el gorro y las fotos (`set_player_cap`,
-- `set_player_photo`); el nombre, la categoría y el apodo seguían siendo del organizador.
--
-- Normativo:
--   * docs/SCOPE-V1.md §10 — autoservicio del equipo; el capitán no da de alta ni de baja, pero
--     corrige los datos de quienes ya están en su plantel.
--   * docs/rules-cmas.md §2 — nombre, gorro y capitanías son datos del plantel; esto no cambia
--     ninguna regla del juego.
--
-- Decisiones:
--   * **Una función angosta, no `update_player`**: el equipo corrige nombre, apellido, gorro,
--     categoría, apodo y capitanías. No mueve de equipo, no cambia el estado (habilitado,
--     suspendido, baja) y no crea ni borra filas: eso sigue siendo del torneo.
--   * El permiso es el del equipo (`app.can_manage_team`) o el del torneo
--     (`app.can_manage_tournament`), con el mismo techo `finished` que el resto del autoservicio.
--
-- ---------------------------------------------------------------------------
-- 1. El apodo, en una sola puerta
-- ---------------------------------------------------------------------------

create or replace function app.check_nickname(p_nickname text)
returns text
language plpgsql
immutable
set search_path = public, pg_temp
as $$
declare
  v_nickname text := nullif(btrim(coalesce(p_nickname, '')), '');
begin
  if v_nickname is not null and char_length(v_nickname) > 30 then
    raise exception 'nickname_invalid' using errcode = 'KR099';
  end if;
  return v_nickname;
end;
$$;

comment on function app.check_nickname(text) is
  'Normaliza y valida el apodo del deportista: vacío es NULL, máximo 30 caracteres (KR099).';

revoke all on function app.check_nickname(text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. La corrección del equipo
-- ---------------------------------------------------------------------------

create or replace function public.update_team_player(
  p_player_id uuid,
  p_first_name text,
  p_last_name text,
  p_cap_number integer,
  p_category text,
  p_nickname text,
  p_is_captain boolean default false,
  p_is_vice_captain boolean default false
)
returns public.players
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_current public.players;
  v_player public.players;
begin
  if v_actor is null or not exists (select 1 from public.profiles p where p.id = v_actor) then
    raise exception 'not_authenticated' using errcode = 'KR012';
  end if;

  select * into v_current from public.players p where p.id = p_player_id;
  if not found then
    raise exception 'player_not_found: %', p_player_id using errcode = 'KR066';
  end if;

  -- El equipo o el torneo: el organizador conserva el control total; el capitán, el vice y el
  -- delegado corrigen a quienes ya están en su plantel.
  if not (
    app.can_manage_tournament(v_current.tournament_id)
    or (v_current.team_id is not null and app.can_manage_team(v_current.team_id))
  ) then
    raise exception 'player_not_editable: %', p_player_id using errcode = 'KR041';
  end if;

  if not app.tournament_open(v_current.tournament_id) then
    raise exception 'tournament_closed: %', v_current.tournament_id using errcode = 'KR098';
  end if;

  perform app.check_player(
    v_current.tournament_id, v_current.team_id, p_first_name, p_last_name,
    p_cap_number, p_is_captain, p_is_vice_captain, p_player_id
  );

  update public.players p
     set first_name = btrim(p_first_name),
         last_name = nullif(btrim(coalesce(p_last_name, '')), ''),
         cap_number = p_cap_number::smallint,
         category = app.check_player_category(p_category),
         nickname = app.check_nickname(p_nickname),
         is_captain = p_is_captain,
         is_vice_captain = p_is_vice_captain
   where p.id = p_player_id
  returning * into v_player;

  return v_player;
end;
$$;

comment on function public.update_team_player(uuid, text, text, integer, text, text, boolean, boolean) is
  'Corrige nombre, apellido, gorro, categoría, apodo y capitanías de un deportista de un equipo, sin moverlo ni cambiar su estado. Lo hace quien administra el equipo o el torneo; un torneo terminado no se edita (KR098). Errores: KR012, KR037, KR041, KR061–KR067, KR098, KR099. docs/SCOPE-V1.md §10.';

revoke all on function public.update_team_player(uuid, text, text, integer, text, text, boolean, boolean) from public, anon;
grant execute on function public.update_team_player(uuid, text, text, integer, text, text, boolean, boolean) to authenticated;
