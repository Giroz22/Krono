-- Krono · el plantel también respeta el techo del torneo
--
-- Por qué existe esta migración: `update_team` y `set_player_cap` ya se cierran cuando el torneo
-- está `finished` (KR098), pero el alta, la corrección y la baja de deportistas seguían
-- aceptándose. La página del equipo expone ahora la edición completa del plantel a quien
-- administra el torneo; el techo no puede vivir solo en la pantalla.
--
-- Normativo:
--   * docs/SCOPE-V1.md §10 — «El techo es el estado del torneo: un torneo `finished` ya no se
--     edita». Aplica al plantel igual que al nombre, las imágenes y el gorro.
--   * docs/SCOPE-V1.md §2 — quién da de alta y de baja deportistas es quien administra el torneo;
--     capitán y delegado no (eso no cambia).
--
-- Decisiones:
--   * Se redefinen `create_player`, `update_player` y `delete_player` con el mismo cuerpo y un
--     guardia al principio: `app.tournament_open` es la única fuente del techo, no una copia.
--   * El guardia va **antes** de las reglas del plantel: un torneo cerrado no se edita aunque los
--     datos sean válidos, y el error que se explica es el cierre, no una regla de gorro.
--
-- Código reusado (rango 098): KR098 tournament_closed.

-- ---------------------------------------------------------------------------
-- 1. Alta
-- ---------------------------------------------------------------------------

create or replace function public.create_player(
  p_tournament_id uuid,
  p_team_id uuid,
  p_first_name text,
  p_last_name text,
  p_cap_number integer,
  p_category text,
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
  v_player public.players;
begin
  if v_actor is null or not exists (select 1 from public.profiles p where p.id = v_actor) then
    raise exception 'not_authenticated' using errcode = 'KR012';
  end if;

  if not exists (select 1 from public.tournaments t where t.id = p_tournament_id) then
    raise exception 'tournament_not_found: %', p_tournament_id using errcode = 'KR007';
  end if;

  if not app.can_manage_tournament(p_tournament_id) then
    raise exception 'tournament_not_editable: %', p_tournament_id using errcode = 'KR013';
  end if;

  if not app.tournament_open(p_tournament_id) then
    raise exception 'tournament_closed: %', p_tournament_id using errcode = 'KR098';
  end if;

  perform app.check_player(
    p_tournament_id, p_team_id, p_first_name, p_last_name,
    p_cap_number, p_is_captain, p_is_vice_captain, null
  );

  insert into public.players (
    tournament_id, team_id, first_name, last_name, cap_number, category,
    is_captain, is_vice_captain
  ) values (
    p_tournament_id, p_team_id, btrim(p_first_name), nullif(btrim(coalesce(p_last_name, '')), ''),
    p_cap_number, app.check_player_category(p_category), p_is_captain, p_is_vice_captain
  )
  returning * into v_player;

  return v_player;
end;
$$;

comment on function public.create_player(uuid, uuid, text, text, integer, text, boolean, boolean) is
  'Alta de un deportista en el torneo. La categoría es obligatoria; el equipo y el gorro pueden ir vacíos y se asignan al armar el equipo. Con equipo valida gorro único, capitanías y cupo; un torneo terminado no se edita (KR098). Errores: KR007, KR012, KR013, KR037, KR038, KR060–KR065, KR067, KR098. docs/SCOPE-V1.md §2 y §10.';

-- ---------------------------------------------------------------------------
-- 2. Corrección
-- ---------------------------------------------------------------------------

create or replace function public.update_player(
  p_player_id uuid,
  p_team_id uuid,
  p_first_name text,
  p_last_name text,
  p_cap_number integer,
  p_category text,
  p_is_captain boolean default false,
  p_is_vice_captain boolean default false,
  p_status public.player_status default 'enabled'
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

  if not app.can_manage_tournament(v_current.tournament_id) then
    raise exception 'tournament_not_editable: %', v_current.tournament_id using errcode = 'KR013';
  end if;

  if not app.tournament_open(v_current.tournament_id) then
    raise exception 'tournament_closed: %', v_current.tournament_id using errcode = 'KR098';
  end if;

  perform app.check_player(
    v_current.tournament_id, p_team_id, p_first_name, p_last_name,
    p_cap_number, p_is_captain, p_is_vice_captain, p_player_id
  );

  update public.players p
     set team_id = p_team_id,
         first_name = btrim(p_first_name),
         last_name = nullif(btrim(coalesce(p_last_name, '')), ''),
         cap_number = p_cap_number::smallint,
         category = app.check_player_category(p_category),
         is_captain = p_is_captain,
         is_vice_captain = p_is_vice_captain,
         status = p_status
   where p.id = p_player_id
  returning * into v_player;

  return v_player;
end;
$$;

comment on function public.update_player(uuid, uuid, text, text, integer, text, boolean, boolean, public.player_status) is
  'Corrige el deportista, le asigna equipo y gorro cuando el equipo existe, y cambia la categoría. Un torneo terminado no se edita (KR098). Errores: KR012, KR013, KR037, KR038, KR060–KR067, KR098. docs/SCOPE-V1.md §2 y §10.';

-- ---------------------------------------------------------------------------
-- 3. Baja
-- ---------------------------------------------------------------------------

create or replace function public.delete_player(p_player_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_current public.players;
begin
  if v_actor is null or not exists (select 1 from public.profiles p where p.id = v_actor) then
    raise exception 'not_authenticated' using errcode = 'KR012';
  end if;

  select * into v_current from public.players p where p.id = p_player_id;
  if not found then
    raise exception 'player_not_found: %', p_player_id using errcode = 'KR066';
  end if;

  if not app.can_manage_tournament(v_current.tournament_id) then
    raise exception 'tournament_not_editable: %', v_current.tournament_id using errcode = 'KR013';
  end if;

  if not app.tournament_open(v_current.tournament_id) then
    raise exception 'tournament_closed: %', v_current.tournament_id using errcode = 'KR098';
  end if;

  delete from public.players p where p.id = p_player_id;
end;
$$;

comment on function public.delete_player(uuid) is
  'Baja de un deportista del plantel. Un torneo terminado no se edita (KR098). Errores: KR012, KR013, KR066, KR098. docs/SCOPE-V1.md §2 y §10.';

-- ---------------------------------------------------------------------------
-- 4. Privilegios: los mismos de antes; `create or replace` no los toca.
-- ---------------------------------------------------------------------------

revoke all on function public.create_player(uuid, uuid, text, text, integer, text, boolean, boolean) from public, anon;
revoke all on function public.update_player(uuid, uuid, text, text, integer, text, boolean, boolean, public.player_status) from public, anon;
revoke all on function public.delete_player(uuid) from public, anon;

grant execute on function public.create_player(uuid, uuid, text, text, integer, text, boolean, boolean) to authenticated;
grant execute on function public.update_player(uuid, uuid, text, text, integer, text, boolean, boolean, public.player_status) to authenticated;
grant execute on function public.delete_player(uuid) to authenticated;
