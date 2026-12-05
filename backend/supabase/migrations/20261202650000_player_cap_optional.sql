-- Krono · el gorro deja de ser obligatorio al asignar un deportista a un equipo
--
-- Pedido del usuario: al armar el plantel, un deportista puede quedar en un equipo **sin número de
-- gorro**. El equipo suele definirse antes de que se sepan los números, y exigirlos obligaba a
-- inventarlos o a dejar al deportista afuera.
--
-- Normativo:
--   * docs/SCOPE-V1.md §2 — el plantel tiene gorro único dentro del equipo; lo que cambia es la
--     obligatoriedad, no la unicidad.
--   * docs/rules-cmas.md §2 — el gorro identifica al jugador dentro del equipo; el reglamento no
--     obliga a cargarlo en esta pantalla antes del partido.
--
-- Decisiones:
--   * **Con equipo, el gorro es opcional.** Si viene, sigue validándose el rango 1..99 (KR061) y la
--     unicidad dentro del equipo (KR062).
--   * **Sin equipo, el gorro sigue sin existir** (KR038): no hay equipo al que pertenecer, así que
--     tampoco hay número que asignar. Se completa cuando la fila tenga equipo.
--   * `set_player_cap` acepta vacío y borra el número: quien administra el equipo puede dejarlo
--     pendiente, igual que el alta.
--
-- Códigos de error: los mismos. KR061 sigue siendo el rango inválido; vacío ya no lo es.

-- ---------------------------------------------------------------------------
-- 1. La validación del plantel: gorro opcional cuando hay equipo
-- ---------------------------------------------------------------------------

create or replace function app.check_player(
  p_tournament_id uuid,
  p_team_id uuid,
  p_first_name text,
  p_last_name text,
  p_cap_number integer,
  p_is_captain boolean,
  p_is_vice_captain boolean,
  p_ignore_player uuid default null
)
returns void
language plpgsql
stable
set search_path = public, pg_temp
as $$
declare
  v_squad_max smallint;
  v_count int;
begin
  if char_length(btrim(coalesce(p_first_name, ''))) < 2 then
    raise exception 'player_name_invalid' using errcode = 'KR060';
  end if;

  if char_length(btrim(coalesce(p_last_name, ''))) > 40 then
    raise exception 'player_name_invalid' using errcode = 'KR060';
  end if;

  -- Sin equipo: el registro del torneo no tiene gorro ni capitanía todavía. Se asignan cuando se
  -- arma el equipo, y ahí se validan con las reglas de siempre.
  if p_team_id is null then
    if p_cap_number is not null or p_is_captain or p_is_vice_captain then
      raise exception 'player_without_team' using errcode = 'KR038';
    end if;
    return;
  end if;

  -- Con equipo el gorro es opcional: el equipo se arma antes de saber los números. Si viene, se
  -- valida el rango de siempre.
  if p_cap_number is not null and (p_cap_number < 1 or p_cap_number > 99) then
    raise exception 'cap_number_invalid' using errcode = 'KR061';
  end if;

  if not exists (
    select 1 from public.teams t
    where t.id = p_team_id and t.tournament_id = p_tournament_id
  ) then
    raise exception 'team_not_in_tournament: %', p_team_id using errcode = 'KR067';
  end if;

  -- La comparación con NULL no encuentra filas: un equipo puede tener varios gorros pendientes,
  -- pero nunca dos números iguales.
  if exists (
    select 1 from public.players p
    where p.team_id = p_team_id
      and p.cap_number = p_cap_number
      and (p_ignore_player is null or p.id <> p_ignore_player)
  ) then
    raise exception 'cap_number_taken: %', p_cap_number using errcode = 'KR062';
  end if;

  if p_is_captain and exists (
    select 1 from public.players p
    where p.team_id = p_team_id and p.is_captain
      and (p_ignore_player is null or p.id <> p_ignore_player)
  ) then
    raise exception 'captain_exists' using errcode = 'KR064';
  end if;

  if p_is_vice_captain and exists (
    select 1 from public.players p
    where p.team_id = p_team_id and p.is_vice_captain
      and (p_ignore_player is null or p.id <> p_ignore_player)
  ) then
    raise exception 'vice_captain_exists' using errcode = 'KR065';
  end if;

  select t.squad_max into v_squad_max from public.tournaments t where t.id = p_tournament_id;

  select count(*) into v_count
  from public.players p
  where p.team_id = p_team_id
    and (p_ignore_player is null or p.id <> p_ignore_player);

  if v_count >= v_squad_max then
    raise exception 'squad_full: %', p_team_id using errcode = 'KR063';
  end if;
end;
$$;

comment on function app.check_player(uuid, uuid, text, text, integer, boolean, boolean, uuid) is
  'Reglas del plantel: nombre, y —solo si la fila ya tiene equipo— gorro opcional pero único cuando existe, un capitán y un vice, y cupo squad_max. Sin equipo exige gorro y capitanía vacíos (KR038).';

-- ---------------------------------------------------------------------------
-- 2. El gorro se puede dejar vacío desde el autoservicio del equipo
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
  'Cambia el número de gorro dentro del equipo; vacío lo deja pendiente. Lo puede hacer quien administra el equipo o la persona vinculada. Errores: KR012, KR041, KR061, KR062, KR066, KR098. docs/SCOPE-V1.md §10.';

revoke all on function public.set_player_cap(uuid, integer) from public, anon;
grant execute on function public.set_player_cap(uuid, integer) to authenticated;

-- El techo del torneo ya quedó en `create_player`, `update_player` y `delete_player`
-- (migración 20261202640000): esta entrega solo cambia qué se considera un plantel válido.
