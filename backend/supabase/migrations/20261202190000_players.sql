-- Krono · deportistas (plantel del torneo) y edición de equipos
-- Alcance: la tabla `public.players`, sus reglas de plantel y las RPC de alta, edición y baja;
-- más `update_team` para corregir nombre y club de un equipo ya cargado.
--
-- Normativo:
--   * docs/rules-cmas.md §2 — plantel del torneo de hasta **12** jugadores por división (3.1.1) y
--     `players` con `cap_number` por equipo; `is_captain` e `is_vice_captain` son marcas del
--     plantel, no cargos. El sistema controla el plantel; no cronometra sustituciones.
--   * docs/SCOPE-V1.md §2 — plantel con número de gorro único dentro del equipo, rol y estado
--     (habilitado, suspendido, dado de baja).
--
-- Decisiones:
--   * **El gorro es único dentro del equipo**, no del torneo: dos equipos pueden tener un 7.
--   * **Un solo capitán y un solo vicecapitán por equipo**, garantizado con índices parciales.
--   * **El plantel se corta en `tournaments.squad_max`** (12 por defecto, regla 3.1.1): el servidor
--     lo cuenta al dar de alta y al mover un jugador de equipo.
--   * **Mover a un jugador de equipo es editar el plantel**, no borrarlo y volver a cargarlo: la
--     RPC de edición acepta otro equipo y valida el cupo del destino y el gorro libre.
--   * La baja es real (DELETE) mientras no haya partidos con el jugador; las sanciones llegan en su
--     migración y ahí se decidirá si conviene pasar a `inactive` en vez de borrar.
--
-- Códigos de error (rango 060–069):
--   KR007  tournament_not_found      — el torneo no existe
--   KR012  not_authenticated         — no hay sesión, o el actor no tiene perfil
--   KR013  tournament_not_editable   — hay sesión, pero no administra este torneo
--   KR060  player_name_invalid       — el nombre recortado no mide entre 2 y 40
--   KR061  cap_number_invalid        — el gorro no está entre 1 y 99
--   KR062  cap_number_taken          — ese gorro ya lo usa otro jugador del equipo
--   KR063  squad_full                — el equipo llegó al máximo del torneo
--   KR064  captain_exists            — el equipo ya tiene capitán
--   KR065  vice_captain_exists       — el equipo ya tiene vicecapitán
--   KR066  player_not_found          — el jugador no existe
--   KR067  team_not_in_tournament    — el equipo no pertenece a ese torneo
--   KR068  team_name_taken           — al renombrar, ese nombre ya existe en el torneo

create type public.player_status as enum ('enabled', 'suspended', 'inactive');

create table public.players (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments (id) on delete cascade,
  team_id uuid not null references public.teams (id) on delete cascade,
  first_name text not null check (char_length(trim(first_name)) between 2 and 40),
  last_name text check (char_length(trim(last_name)) between 2 and 40),
  cap_number smallint not null check (cap_number between 1 and 99),
  is_captain boolean not null default false,
  is_vice_captain boolean not null default false,
  status public.player_status not null default 'enabled',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint players_cannot_be_both_leaders check (not (is_captain and is_vice_captain))
);

comment on table public.players is
  'Deportista del plantel de un equipo en un torneo. El número de gorro es único dentro del equipo. docs/rules-cmas.md §2; docs/SCOPE-V1.md §2.';

create unique index players_cap_unique_per_team on public.players (team_id, cap_number);
create unique index players_one_captain_per_team on public.players (team_id) where is_captain;
create unique index players_one_vice_per_team on public.players (team_id) where is_vice_captain;
create index players_tournament_idx on public.players (tournament_id, team_id);

create trigger players_set_updated_at
  before update on public.players
  for each row execute function app.set_updated_at();

alter table public.players enable row level security;

-- Lo ve quien administra el torneo, el delegado del equipo y, si el torneo es público y está
-- publicado, cualquiera: el plantel es información del torneo.
create policy players_select on public.players
  for select to anon, authenticated
  using (
    app.can_manage_tournament(tournament_id)
    or exists (
      select 1 from public.teams t
      where t.id = players.team_id and t.delegate_id = auth.uid()
    )
    or exists (
      select 1 from public.tournaments t
      where t.id = players.tournament_id and t.is_public and t.status <> 'draft'
    )
  );

-- Sin políticas de escritura: el plantel entra y se corrige por RPC.

-- ---------------------------------------------------------------------------
-- app.check_player: validaciones compartidas por alta y edición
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

  if p_cap_number is null or p_cap_number < 1 or p_cap_number > 99 then
    raise exception 'cap_number_invalid' using errcode = 'KR061';
  end if;

  if not exists (
    select 1 from public.teams t
    where t.id = p_team_id and t.tournament_id = p_tournament_id
  ) then
    raise exception 'team_not_in_tournament: %', p_team_id using errcode = 'KR067';
  end if;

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

revoke all on function app.check_player(uuid, uuid, text, text, integer, boolean, boolean, uuid)
  from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- public.create_player
-- ---------------------------------------------------------------------------

create or replace function public.create_player(
  p_tournament_id uuid,
  p_team_id uuid,
  p_first_name text,
  p_last_name text,
  p_cap_number integer,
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

  perform app.check_player(
    p_tournament_id, p_team_id, p_first_name, p_last_name,
    p_cap_number, p_is_captain, p_is_vice_captain, null
  );

  insert into public.players (
    tournament_id, team_id, first_name, last_name, cap_number, is_captain, is_vice_captain
  ) values (
    p_tournament_id, p_team_id, btrim(p_first_name), nullif(btrim(coalesce(p_last_name, '')), ''),
    p_cap_number, p_is_captain, p_is_vice_captain
  )
  returning * into v_player;

  return v_player;
end;
$$;

comment on function public.create_player(uuid, uuid, text, text, integer, boolean, boolean) is
  'Alta de un deportista en el plantel de un equipo. Gorro único por equipo, un capitán y un vice, y el cupo del torneo (squad_max). Errores: KR007, KR012, KR013, KR060, KR061, KR062, KR063, KR064, KR065, KR067. docs/rules-cmas.md §2.';

-- ---------------------------------------------------------------------------
-- public.update_player: corrige datos y permite mover de equipo
-- ---------------------------------------------------------------------------

create or replace function public.update_player(
  p_player_id uuid,
  p_team_id uuid,
  p_first_name text,
  p_last_name text,
  p_cap_number integer,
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

  perform app.check_player(
    v_current.tournament_id, p_team_id, p_first_name, p_last_name,
    p_cap_number, p_is_captain, p_is_vice_captain, p_player_id
  );

  update public.players p
     set team_id = p_team_id,
         first_name = btrim(p_first_name),
         last_name = nullif(btrim(coalesce(p_last_name, '')), ''),
         cap_number = p_cap_number::smallint,
         is_captain = p_is_captain,
         is_vice_captain = p_is_vice_captain,
         status = p_status
   where p.id = p_player_id
  returning * into v_player;

  return v_player;
end;
$$;

comment on function public.update_player(uuid, uuid, text, text, integer, boolean, boolean, public.player_status) is
  'Corrige el deportista y permite moverlo a otro equipo del mismo torneo, validando gorro, capitanías y cupo en el destino. Errores: KR012, KR013, KR060–KR065, KR066, KR067. docs/SCOPE-V1.md §2.';

-- ---------------------------------------------------------------------------
-- public.delete_player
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

  delete from public.players p where p.id = p_player_id;
end;
$$;

comment on function public.delete_player(uuid) is
  'Baja de un deportista del plantel. Errores: KR012, KR013, KR066. docs/SCOPE-V1.md §2.';

-- ---------------------------------------------------------------------------
-- public.update_team: corregir nombre y club
-- ---------------------------------------------------------------------------

create or replace function public.update_team(
  p_team_id uuid,
  p_name text,
  p_club text default null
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
  v_club text := nullif(btrim(coalesce(p_club, '')), '');
begin
  if v_actor is null or not exists (select 1 from public.profiles p where p.id = v_actor) then
    raise exception 'not_authenticated' using errcode = 'KR012';
  end if;

  select * into v_team from public.teams t where t.id = p_team_id;
  if not found then
    raise exception 'team_not_found: %', p_team_id using errcode = 'KR023';
  end if;

  if not app.can_manage_tournament(v_team.tournament_id) then
    raise exception 'tournament_not_editable: %', v_team.tournament_id using errcode = 'KR013';
  end if;

  if char_length(v_name) < 2 or char_length(v_name) > 60 then
    raise exception 'team_name_invalid' using errcode = 'KR020';
  end if;

  if char_length(v_club) > 60 then
    raise exception 'team_club_invalid' using errcode = 'KR021';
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
     set name = v_name, club = v_club
   where t.id = p_team_id
  returning * into v_team;

  return v_team;
end;
$$;

comment on function public.update_team(uuid, text, text) is
  'Corrige nombre y club de un equipo. Nombre único dentro del torneo. Errores: KR012, KR013, KR020, KR021, KR023, KR068. docs/SCOPE-V1.md §2.';

-- ---------------------------------------------------------------------------
-- Privilegios
-- ---------------------------------------------------------------------------

revoke all on function public.create_player(uuid, uuid, text, text, integer, boolean, boolean) from public, anon;
revoke all on function public.update_player(uuid, uuid, text, text, integer, boolean, boolean, public.player_status) from public, anon;
revoke all on function public.delete_player(uuid) from public, anon;
revoke all on function public.update_team(uuid, text, text) from public, anon;

grant execute on function public.create_player(uuid, uuid, text, text, integer, boolean, boolean) to authenticated;
grant execute on function public.update_player(uuid, uuid, text, text, integer, boolean, boolean, public.player_status) to authenticated;
grant execute on function public.delete_player(uuid) to authenticated;
grant execute on function public.update_team(uuid, text, text) to authenticated;
