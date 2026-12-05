-- Krono · roles acumulables dentro del torneo
--
-- Pedido del usuario (5/12): en la ventana *Editar deportista* se ven y se cambian los roles de la
-- persona en el torneo, y puede tener varios a la vez (jugador y administración, capitana y
-- anotadora…). Cada rol abre solo lo suyo y todo el mundo empieza como jugador, el mínimo
-- privilegio.
--
-- Normativo:
--   * docs/SCOPE-V1.md §1 y §10 — roles acumulables, mínimo un rol, staff con permisos acotados.
--   * docs/ARCHITECTURE.md § Autorización — la regla vive en `app` y se repite en la política,
--     nunca en el cliente.
--
-- Decisiones:
--   * `players.is_participant` marca el rol de jugador. `true` por defecto: quien ya estaba cargado
--     sigue jugando y toda alta nueva nace jugadora.
--   * Un staff puro no ocupa equipo, gorro ni capitanía. El CHECK lo vuelve imposible en cualquier
--     camino de escritura, no solo en la RPC; `update_player` devuelve KR103 para que el error se
--     explique.
--   * El staff sigue viviendo en `tournament_staff`, ahora con **una fila por rol**: la PK pasa a
--     (tournament_id, profile_id, role) para que una persona pueda ser anotadora y registradora.
--     `my_tournaments.my_role` elige el rol más alto (admin > scorer > registrar) para no mostrar
--     un rol menor a quien puede administrar.
--   * Los roles de staff se asignan por RPC con la misma puerta que ya administraba el staff:
--     dueño o administración de plataforma (KR100). Un torneo terminado no se edita (KR098).
--   * La baja de una persona del torneo retira también sus filas de staff, pero solo cuando quien
--     da de baja es dueño o administración de plataforma: un staff `admin` no reparte ni quita
--     permisos.
--
-- Códigos nuevos:
--   KR100  roles_not_editable      — solo el dueño o la administración de plataforma
--   KR101  staff_account_required  — un rol de staff exige cuenta vinculada
--   KR102  member_without_roles    — siempre queda al menos un rol
--   KR103  staff_only_with_roster  — un staff puro no tiene equipo, gorro ni capitanía

-- ---------------------------------------------------------------------------
-- 1. El rol de jugador y la forma de la fila
-- ---------------------------------------------------------------------------

alter table public.players
  add column is_participant boolean not null default true;

comment on column public.players.is_participant is
  'Rol de jugador: la persona participa del torneo y puede tener equipo y gorro. Un staff puro lo deja en false. docs/SCOPE-V1.md §1.';

-- Un staff puro no participa: la fila no puede quedar a medio camino aunque la escritura no pase
-- por la RPC. El error legible es KR103 en `update_player`; esto es el cinturón de la base.
alter table public.players
  add constraint players_staff_only_without_roster
  check (
    is_participant
    or (team_id is null and cap_number is null and not is_captain and not is_vice_captain)
  );

-- ---------------------------------------------------------------------------
-- 2. Una persona puede tener varios roles de staff
-- ---------------------------------------------------------------------------

alter table public.tournament_staff drop constraint tournament_staff_pkey;
alter table public.tournament_staff
  add primary key (tournament_id, profile_id, role);

comment on table public.tournament_staff is
  'Staff designado por el dueño del torneo: una fila por rol, así una persona puede sumar anotador y registrador. El rol limita qué puede escribir. docs/SCOPE-V1.md §1.';

-- ---------------------------------------------------------------------------
-- 3. La puerta de los roles
-- ---------------------------------------------------------------------------

create or replace function app.can_assign_tournament_roles(p_tournament uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select app.is_platform_admin()
      or app.is_tournament_owner(p_tournament);
$$;

comment on function app.can_assign_tournament_roles(uuid) is
  'Quién reparte roles en el torneo: su dueño o la administración de plataforma. Ni el staff admin, que ya administra datos pero no permisos. docs/SCOPE-V1.md §1.';

revoke all on function app.can_assign_tournament_roles(uuid) from public;
grant execute on function app.can_assign_tournament_roles(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Corregir el deportista guarda también su rol de jugador
-- ---------------------------------------------------------------------------

drop function if exists public.update_player(uuid, uuid, text, text, integer, text, boolean, boolean, public.player_status);

create or replace function public.update_player(
  p_player_id uuid,
  p_team_id uuid,
  p_first_name text,
  p_last_name text,
  p_cap_number integer,
  p_category text,
  p_is_captain boolean default false,
  p_is_vice_captain boolean default false,
  p_status public.player_status default 'enabled',
  p_is_participant boolean default null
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
  v_participant boolean;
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

  -- Sin el argumento se conserva lo que la fila ya tenía: un cliente viejo no convierte a nadie.
  v_participant := coalesce(p_is_participant, v_current.is_participant);

  -- El rol de jugador es un rol: cambiarlo es repartir roles, no corregir el plantel.
  if v_participant is distinct from v_current.is_participant
     and not app.can_assign_tournament_roles(v_current.tournament_id) then
    raise exception 'roles_not_editable: %', p_player_id using errcode = 'KR100';
  end if;

  if not v_participant
     and (p_team_id is not null or p_cap_number is not null
          or p_is_captain or p_is_vice_captain) then
    raise exception 'staff_only_with_roster: %', p_player_id using errcode = 'KR103';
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
         status = p_status,
         is_participant = v_participant
   where p.id = p_player_id
  returning * into v_player;

  return v_player;
end;
$$;

comment on function public.update_player(uuid, uuid, text, text, integer, text, boolean, boolean, public.player_status, boolean) is
  'Corrige el deportista, le asigna equipo y gorro cuando el equipo existe, cambia la categoría y el rol de jugador. Un staff puro no lleva equipo ni gorro (KR103); un torneo terminado no se edita (KR098). Errores: KR012, KR013, KR037, KR038, KR060–KR067, KR098, KR103. docs/SCOPE-V1.md §2, §10.';

revoke all on function public.update_player(uuid, uuid, text, text, integer, text, boolean, boolean, public.player_status, boolean) from public, anon;
grant execute on function public.update_player(uuid, uuid, text, text, integer, text, boolean, boolean, public.player_status, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Asignar y quitar roles de staff
-- ---------------------------------------------------------------------------

create or replace function public.set_player_staff_roles(
  p_player_id uuid,
  p_roles public.staff_role[]
)
returns public.players
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_player public.players;
  v_roles public.staff_role[] := coalesce(p_roles, '{}'::public.staff_role[]);
begin
  if v_actor is null or not exists (select 1 from public.profiles p where p.id = v_actor) then
    raise exception 'not_authenticated' using errcode = 'KR012';
  end if;

  select * into v_player from public.players p where p.id = p_player_id;
  if not found then
    raise exception 'player_not_found: %', p_player_id using errcode = 'KR066';
  end if;

  if not app.can_assign_tournament_roles(v_player.tournament_id) then
    raise exception 'roles_not_editable: %', p_player_id using errcode = 'KR100';
  end if;

  if not app.tournament_open(v_player.tournament_id) then
    raise exception 'tournament_closed: %', v_player.tournament_id using errcode = 'KR098';
  end if;

  if cardinality(v_roles) > 0 and v_player.user_id is null then
    raise exception 'staff_account_required: %', p_player_id using errcode = 'KR101';
  end if;

  if not v_player.is_participant and cardinality(v_roles) = 0 then
    raise exception 'member_without_roles: %', p_player_id using errcode = 'KR102';
  end if;

  if v_player.user_id is not null then
    -- Borra los roles que ya no están y suma los nuevos; el resto de la persona no se toca.
    delete from public.tournament_staff s
     where s.tournament_id = v_player.tournament_id
       and s.profile_id = v_player.user_id
       and not (s.role = any (v_roles));

    insert into public.tournament_staff (tournament_id, profile_id, role)
    select v_player.tournament_id, v_player.user_id, r
    from unnest(v_roles) as r
    on conflict (tournament_id, profile_id, role) do nothing;
  end if;

  return v_player;
end;
$$;

comment on function public.set_player_staff_roles(uuid, public.staff_role[]) is
  'Reemplaza los roles de staff de una persona del torneo (vacío los quita). Solo dueño o administración de plataforma; la cuenta tiene que estar vinculada (KR101), el torneo abierto (KR098) y la persona conserva al menos un rol (KR102). Errores: KR012, KR066, KR100, KR101, KR102, KR098. docs/SCOPE-V1.md §1.';

revoke all on function public.set_player_staff_roles(uuid, public.staff_role[]) from public, anon;
grant execute on function public.set_player_staff_roles(uuid, public.staff_role[]) to authenticated;

-- ---------------------------------------------------------------------------
-- 6. La baja del torneo se lleva los roles de staff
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

  -- Salir del torneo es salir de todos sus roles. La limpieza del staff queda reservada a quien
  -- puede repartir roles: un staff admin da de baja deportistas, no permisos de otros.
  if v_current.user_id is not null
     and app.can_assign_tournament_roles(v_current.tournament_id) then
    delete from public.tournament_staff s
     where s.tournament_id = v_current.tournament_id
       and s.profile_id = v_current.user_id;
  end if;

  delete from public.players p where p.id = p_player_id;
end;
$$;

comment on function public.delete_player(uuid) is
  'Baja de un deportista del plantel y, para dueño o administración de plataforma, de sus roles de staff. Un torneo terminado no se edita (KR098). Errores: KR012, KR013, KR066, KR098. docs/SCOPE-V1.md §1 y §10.';

-- ---------------------------------------------------------------------------
-- 7. El rol que muestra el panel: el más alto de los que la persona tiene
-- ---------------------------------------------------------------------------

create or replace view public.my_tournaments
with (security_invoker = true) as
select
  t.id,
  t.slug,
  t.name,
  t.category,
  t.format,
  t.status,
  t.is_public,
  t.owner_id,
  t.venue,
  t.starts_on,
  t.ends_on,
  t.squad_max,
  t.lineup_max,
  t.self_registration,
  t.created_at,
  t.updated_at,
  case
    when t.owner_id = auth.uid() then 'owner'
    -- Antes que staff y participación: si puede administrar el torneo, el rol que se muestra es el
    -- que explica por qué puede. Dueño se conserva porque también administra y es su torneo.
    when app.is_platform_admin() then 'platform_admin'
    when exists (
      select 1
      from public.tournament_staff s
      where s.tournament_id = t.id
        and s.profile_id = auth.uid()
    ) then (
      -- Varios roles de staff: gana el más alto para que el panel no esconda una capacidad.
      select s.role::text
      from public.tournament_staff s
      where s.tournament_id = t.id
        and s.profile_id = auth.uid()
      order by case s.role
        when 'admin' then 0
        when 'scorer' then 1
        else 2
      end
      limit 1
    )
    when app.delegates_in_tournament(t.id) then 'delegate'
    when exists (
      select 1 from public.players p
      where p.tournament_id = t.id and p.user_id = auth.uid() and p.is_captain
    ) then 'captain'
    when exists (
      select 1 from public.players p
      where p.tournament_id = t.id and p.user_id = auth.uid() and p.is_vice_captain
    ) then 'vice_captain'
    when app.plays_in_tournament(t.id) then 'player'
    else 'player'
  end as my_role,
  t.published_at,
  t.registration_open,
  t.registration_closes_on,
  t.team_mode,
  t.period_minutes,
  t.timeout_seconds,
  t.intermission_minutes,
  t.timeouts_per_period,
  t.slot_buffer_minutes,
  t.points_win,
  t.points_draw,
  t.points_loss,
  t.standings_order,
  t.banner_path,
  t.time_zone
from public.tournaments t
where t.owner_id = auth.uid()
   or exists (
     select 1
     from public.tournament_staff s
     where s.tournament_id = t.id
       and s.profile_id = auth.uid()
   )
   or app.competes_in_tournament(t.id)
   or app.is_platform_admin();

comment on view public.my_tournaments is
  'Torneos donde la persona organiza, trabaja como staff, participa o —si es administradora de plataforma— todos, con su rol. Con varios roles de staff gana el más alto (admin, scorer, registrar). docs/SCOPE-V1.md §9 y §10.';

revoke all on public.my_tournaments from anon;
grant select on public.my_tournaments to authenticated;
