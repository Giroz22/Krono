-- Krono · bolsa de deportistas del torneo y categoría del deportista
--
-- Pedido del usuario (4/12): cargar los deportistas de un torneo **antes** de que existan los
-- equipos. Los equipos se arman después, a partir de esa lista. Además, cada deportista tiene una
-- categoría (Sub 19/24, Elite, Hockey Adultos, Ascenso), obligatoria dentro del torneo y opcional
-- en el perfil de la cuenta.
--
-- Normativo:
--   * docs/SCOPE-V1.md §2 — el plantel se arma por equipo; esta entrega suma la instancia previa:
--     el registro de deportistas del torneo, sin equipo todavía.
--   * docs/SCOPE-V1.md §10 — el perfil de la persona es suyo; la categoría en la que juega es un
--     dato opcional del perfil y obligatorio en la fila del torneo.
--   * docs/rules-cmas.md §2 — el gorro es único **por equipo**; sin equipo no hay gorro que validar.
--
-- Decisiones:
--   * **El equipo y el gorro pasan a ser opcionales en la fila del plantel.** Un deportista se
--     registra en el torneo con nombre y categoría; cuando se arma el equipo se le asigna equipo y
--     gorro (con las mismas reglas de siempre: gorro único, un capitán y un vice, cupo `squad_max`).
--   * **Sin equipo no hay gorro ni capitanía.** La base lo rechaza (`KR038`): no se puede asignar
--     un gorro a quien todavía no tiene equipo, ni marcar capitán fuera de un equipo.
--   * **La categoría es obligatoria en la fila del torneo** (`KR037` si falta) y opcional en
--     `profiles`. Es texto: la lista de divisiones es del torneo, no del reglamento CMAS, y el
--     organizador puede necesitar una nueva sin una migración.
--   * **La invitación por correo no necesita equipo.** Una fila sin equipo puede invitarse igual;
--     el permiso es administrar el torneo (`can_manage_tournament`) o el equipo si ya lo tiene.
--   * **Al aceptar la invitación se completa la categoría del perfil si estaba vacía**, con la
--     categoría declarada en el torneo: el dato viaja con la persona, sin pedirlo dos veces.
--
-- Códigos de error nuevos (rango libre 037–038):
--   KR037  category_invalid     — la categoría falta o no mide entre 2 y 40 caracteres
--   KR038  player_without_team  — gorro o capitanía sobre una fila que todavía no tiene equipo

-- ---------------------------------------------------------------------------
-- 1. Columnas: equipo y gorro opcionales; categoría en el plantel y en el perfil
-- ---------------------------------------------------------------------------

alter table public.players alter column team_id drop not null;
alter table public.players alter column cap_number drop not null;
alter table public.player_invites alter column team_id drop not null;

alter table public.players
  add column category text check (category is null or char_length(btrim(category)) between 2 and 40);

alter table public.profiles
  add column category text check (category is null or char_length(btrim(category)) between 2 and 40);

comment on column public.players.team_id is
  'Equipo del deportista en este torneo. NULL = registrado en el torneo, todavía sin equipo (se asigna al armarlos). docs/SCOPE-V1.md §2.';
comment on column public.players.cap_number is
  'Número de gorro dentro del equipo. NULL = todavía no tiene equipo, así que no tiene gorro. docs/rules-cmas.md §2.';
comment on column public.players.category is
  'Categoría en la que juega este torneo (Sub 19/24, Elite, Hockey Adultos, Ascenso…). Obligatoria al registrar. docs/SCOPE-V1.md §2.';
comment on column public.profiles.category is
  'Categoría habitual de la persona, opcional. Se completa sola al aceptar una invitación que la declara. docs/SCOPE-V1.md §10.';
comment on column public.player_invites.team_id is
  'Equipo de la fila al invitar. NULL si el deportista todavía no tiene equipo. docs/SCOPE-V1.md §10.';

-- ---------------------------------------------------------------------------
-- 2. La validación del plantel entiende la fila sin equipo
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

comment on function app.check_player(uuid, uuid, text, text, integer, boolean, boolean, uuid) is
  'Reglas del plantel: nombre, y —solo si la fila ya tiene equipo— gorro único, un capitán y un vice, y cupo squad_max. Sin equipo exige gorro y capitanía vacíos (KR038).';

-- Editar la fila sin equipo: no hay equipo al que pedirle permiso, así que manda el torneo.
create or replace function app.can_edit_player(p_player uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.players p
    where p.id = p_player
      and (
        p.user_id = auth.uid()
        or app.can_manage_tournament(p.tournament_id)
        or app.can_manage_team(p.team_id)
      )
  );
$$;

comment on function app.can_edit_player(uuid) is
  'Editar gorro o foto de un deportista: la cuenta dueña de la fila, quien administra el torneo o quien administra su equipo. La fila sin equipo no tiene equipo: manda el torneo.';

revoke all on function app.can_edit_player(uuid) from public;
grant execute on function app.can_edit_player(uuid) to anon, authenticated;

-- La categoría se valida en una sola puerta para las dos altas.
create or replace function app.check_player_category(p_category text)
returns text
language plpgsql
immutable
set search_path = public, pg_temp
as $$
declare
  v_category text := btrim(coalesce(p_category, ''));
begin
  if char_length(v_category) < 2 or char_length(v_category) > 40 then
    raise exception 'category_invalid' using errcode = 'KR037';
  end if;
  return v_category;
end;
$$;

revoke all on function app.check_player_category(text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Alta: categoría obligatoria, equipo y gorro opcionales
-- ---------------------------------------------------------------------------
-- La firma cambia, así que la vieja se elimina: dos sobrecargas con los mismos nombres de
-- argumento dejarían una puerta sin categoría.

drop function if exists public.create_player(uuid, uuid, text, text, integer, boolean, boolean);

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
  'Alta de un deportista en el torneo. La categoría es obligatoria; el equipo y el gorro pueden ir vacíos y se asignan al armar el equipo. Con equipo valida gorro único, capitanías y cupo. Errores: KR007, KR012, KR013, KR037, KR038, KR060–KR065, KR067. docs/SCOPE-V1.md §2.';

-- ---------------------------------------------------------------------------
-- 4. Corrección: permite asignar equipo y gorro más adelante
-- ---------------------------------------------------------------------------

drop function if exists public.update_player(uuid, uuid, text, text, integer, boolean, boolean, public.player_status);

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
  'Corrige el deportista, le asigna equipo y gorro cuando el equipo existe, y cambia la categoría. Errores: KR012, KR013, KR037, KR038, KR060–KR067. docs/SCOPE-V1.md §2.';

-- ---------------------------------------------------------------------------
-- 5. Invitación sin equipo
-- ---------------------------------------------------------------------------

create or replace function public.invite_player_by_email(p_player_id uuid, p_email text)
returns public.player_invites
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_player public.players;
  v_profile uuid;
  v_invite public.player_invites;
begin
  if v_actor is null or not exists (select 1 from public.profiles p where p.id = v_actor) then
    raise exception 'not_authenticated' using errcode = 'KR012';
  end if;

  select * into v_player from public.players p where p.id = p_player_id;
  if not found then
    raise exception 'player_not_found: %', p_player_id using errcode = 'KR066';
  end if;

  -- Con equipo, quien lo administra; sin equipo todavía, quien administra el torneo.
  if not (
    app.can_manage_tournament(v_player.tournament_id)
    or (v_player.team_id is not null and app.can_manage_team(v_player.team_id))
  ) then
    raise exception 'team_not_editable: %', coalesce(v_player.team_id, v_player.tournament_id) using errcode = 'KR013';
  end if;

  if v_player.user_id is not null then
    raise exception 'player_already_linked: %', p_player_id using errcode = 'KR094';
  end if;

  if p_email is null or trim(p_email) !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception 'invite_email_invalid: %', p_email using errcode = 'KR090';
  end if;

  select u.id into v_profile
  from auth.users u
  where lower(u.email) = lower(trim(p_email))
  limit 1;

  if v_profile is null or not exists (select 1 from public.profiles p where p.id = v_profile) then
    raise exception 'invite_account_missing: %', p_email using errcode = 'KR091';
  end if;

  -- Una persona juega en un solo equipo del torneo: si ya está en otro, no hay nada que invitar.
  if exists (
    select 1 from public.players p
    where p.tournament_id = v_player.tournament_id
      and p.user_id = v_profile
  ) then
    raise exception 'player_account_in_tournament: %', p_email using errcode = 'KR095';
  end if;

  if exists (
    select 1 from public.player_invites i
    where i.player_id = p_player_id and i.status = 'pending'
  ) then
    raise exception 'invite_already_pending: %', p_player_id using errcode = 'KR092';
  end if;

  insert into public.player_invites (player_id, tournament_id, team_id, profile_id, invited_by)
  values (p_player_id, v_player.tournament_id, v_player.team_id, v_profile, v_actor)
  returning * into v_invite;

  return v_invite;
end;
$$;

comment on function public.invite_player_by_email(uuid, text) is
  'Invita a la cuenta dueña de ese correo a hacerse cargo de una fila del plantel, con o sin equipo. Con equipo exige administrarlo; sin equipo, administrar el torneo. docs/SCOPE-V1.md §10.';

-- Al aceptar, la categoría del perfil se completa con la del torneo si estaba vacía.
create or replace function public.respond_player_invite(p_invite_id uuid, p_accept boolean)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_invite public.player_invites;
  v_category text;
begin
  select * into v_invite
  from public.player_invites i
  where i.id = p_invite_id and i.profile_id = v_actor and i.status = 'pending';

  if not found then
    raise exception 'invite_not_found: %', p_invite_id using errcode = 'KR093';
  end if;

  if p_accept then
    if exists (
      select 1 from public.players p where p.id = v_invite.player_id and p.user_id is not null
    ) then
      raise exception 'player_already_linked: %', v_invite.player_id using errcode = 'KR094';
    end if;

    if exists (
      select 1 from public.players p
      where p.tournament_id = v_invite.tournament_id
        and p.user_id = v_actor
        and p.id <> v_invite.player_id
    ) then
      raise exception 'player_account_in_tournament: %', v_actor using errcode = 'KR095';
    end if;

    update public.players set user_id = v_actor where id = v_invite.player_id;

    select p.category into v_category from public.players p where p.id = v_invite.player_id;
    update public.profiles
       set category = coalesce(category, v_category)
     where id = v_actor;
  end if;

  update public.player_invites
     set status = case when p_accept then 'accepted'::public.invite_response
                       else 'declined'::public.invite_response end,
         answered_at = now()
   where id = p_invite_id;
end;
$$;

comment on function public.respond_player_invite(uuid, boolean) is
  'La persona invitada acepta o rechaza. Aceptar vincula su cuenta a la fila del plantel y completa su categoría si estaba vacía. docs/SCOPE-V1.md §10.';

-- ---------------------------------------------------------------------------
-- 6. La bandeja de invitaciones tolera la fila sin equipo
-- ---------------------------------------------------------------------------

create or replace function public.my_player_invites()
returns table (
  id uuid,
  player_id uuid,
  first_name text,
  cap_number smallint,
  team_id uuid,
  team_name text,
  tournament_id uuid,
  tournament_name text,
  tournament_slug text,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select i.id, i.player_id, p.first_name, p.cap_number, i.team_id, t.name,
         i.tournament_id, tr.name, tr.slug, i.created_at
  from public.player_invites i
  join public.players p on p.id = i.player_id
  left join public.teams t on t.id = i.team_id
  join public.tournaments tr on tr.id = i.tournament_id
  where i.profile_id = auth.uid()
    and i.status = 'pending'
  order by i.created_at desc;
$$;

comment on function public.my_player_invites() is
  'Invitaciones pendientes de la persona autenticada. El equipo puede ser nulo si el deportista todavía no tiene. docs/SCOPE-V1.md §10.';

-- ---------------------------------------------------------------------------
-- 7. Privilegios de las firmas nuevas
-- ---------------------------------------------------------------------------

revoke all on function public.create_player(uuid, uuid, text, text, integer, text, boolean, boolean) from public, anon;
revoke all on function public.update_player(uuid, uuid, text, text, integer, text, boolean, boolean, public.player_status) from public, anon;
grant execute on function public.create_player(uuid, uuid, text, text, integer, text, boolean, boolean) to authenticated;
grant execute on function public.update_player(uuid, uuid, text, text, integer, text, boolean, boolean, public.player_status) to authenticated;
