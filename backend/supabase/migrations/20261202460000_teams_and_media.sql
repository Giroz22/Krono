-- Krono · autoservicio del equipo, deportistas vinculados a cuentas e imágenes
--
-- Alcance de esta migración (el contrato; la interfaz llega después):
--   1. `app.can_manage_team` — quién manda en un equipo: organizador, staff `admin`, delegado y,
--      con cuenta vinculada, capitán y vicecapitán.
--   2. `players.user_id` — la fila del plantel puede pertenecer a una cuenta de Krono, con la
--      regla de que en un torneo una persona juega en un solo equipo.
--   3. `public.my_teams` — los equipos donde alguien participa, con su rol. El panel dejaba afuera
--      a delegados, capitanes y jugadores: `my_tournaments` sólo lista dueños y staff.
--   4. `public.player_invites` — la invitación por correo: se busca la cuenta en la plataforma y la
--      persona decide en su bandeja si quiere entrar al torneo.
--   5. Rutas de imagen para banner y foto: torneos, equipos, deportistas y perfiles, con sus
--      buckets y sus políticas.
--
-- Normativo:
--   * docs/rules-cmas.md §2 — el capitán y el vicecapitán son marcas del plantel, no cargos
--     arbitrales; nada de lo que acá se permite toca el juego ni los resultados.
--   * docs/SCOPE-V1.md §10 — autoservicio del equipo y del deportista.
--   * docs/ARCHITECTURE.md § Autorización — RLS es el único límite: cada permiso nuevo nace como
--     función de `app` y se repite en la política, nunca en el cliente.
--
-- Decisiones:
--   * **El capitán edita, no inscribe**: nombre y club del equipo, foto y banner del equipo, gorro
--     y foto de sus jugadores. Alta y baja de jugadores sigue siendo de quien administra el torneo.
--   * **Vínculo verificado**: nadie se convierte en deportista por decir un nombre. La cuenta se
--     elige por correo (la cuenta tiene que existir) y la persona acepta en su bandeja.
--   * **Una persona, un equipo por torneo**: índice único parcial sobre `(tournament_id, user_id)`.
--   * **La foto del torneo manda**: el avatar de la cuenta es el respaldo cuando la fila del
--     plantel no tiene foto propia.
--   * Toda ruta de imagen vive en un bucket propio, con carpeta = id del dueño y validada por
--     constraint (prefijo propio, sin `..`, largo acotado), igual que el avatar de perfil.
--
-- Códigos de error (rango 090–099):
--   KR090  invite_email_invalid      — el correo no tiene forma de correo
--   KR091  invite_account_missing    — no hay cuenta de Krono con ese correo
--   KR092  invite_already_pending    — esa cuenta ya tiene una invitación pendiente
--   KR093  invite_not_found          — la invitación no existe o ya se respondió
--   KR094  player_already_linked     — la fila del plantel ya pertenece a una cuenta
--   KR095  player_account_in_tournament — esa cuenta ya juega en otro equipo del torneo
--   KR096  player_not_in_team        — el jugador no pertenece al equipo indicado

-- ---------------------------------------------------------------------------
-- 0. La columna que todo lo demás necesita
-- ---------------------------------------------------------------------------
-- Va primero porque las funciones de autorización son `language sql` y se validan al crearse:
-- referenciar `user_id` antes de que exista rompe la migración entera.

alter table public.players
  add column user_id uuid references public.profiles (id) on delete set null;

comment on column public.players.user_id is
  'Cuenta de Krono dueña de esta fila del plantel. NULL = invitado, jugó sin cuenta. El vínculo lo acepta la persona desde su bandeja (public.player_invites).';

-- ---------------------------------------------------------------------------
-- 1. Autorización por equipo
-- ---------------------------------------------------------------------------

create or replace function app.can_manage_team(p_team uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.teams t
    where t.id = p_team
      and (
        app.can_manage_tournament(t.tournament_id)
        or t.delegate_id = auth.uid()
        or exists (
          select 1
          from public.players p
          where p.team_id = t.id
            and p.user_id = auth.uid()
            and (p.is_captain or p.is_vice_captain)
        )
      )
  );
$$;

comment on function app.can_manage_team(uuid) is
  'Quién administra un equipo: organizador o staff admin del torneo, delegado, y capitán o vicecapitán con cuenta vinculada. docs/SCOPE-V1.md §10.';

/** Editar una fila del plantel: quien administra el equipo o la propia persona vinculada. */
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
      and (p.user_id = auth.uid() or app.can_manage_team(p.team_id))
  );
$$;

comment on function app.can_edit_player(uuid) is
  'Editar gorro o foto de un deportista: quien administra su equipo o la cuenta dueña de la fila.';

revoke all on function app.can_manage_team(uuid) from public;
revoke all on function app.can_edit_player(uuid) from public;
grant execute on function app.can_manage_team(uuid) to anon, authenticated;
grant execute on function app.can_edit_player(uuid) to anon, authenticated;

/**
 * ¿Esta cuenta juega en ese equipo? Va como `security definer` **por obligación**: la política de
 * `teams` necesita mirar `players` y la de `players` mirar `teams`, y dos políticas que se leen
 * entre sí son recursión infinita en Postgres. La función corre como dueña y no evalúa RLS.
 */
create or replace function app.is_team_player(p_team uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.players p
    where p.team_id = p_team and p.user_id = auth.uid()
  );
$$;

/** ¿Esta cuenta juega en algún equipo de ese torneo? Mismo motivo que `is_team_player`. */
create or replace function app.plays_in_tournament(p_tournament uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.players p
    where p.tournament_id = p_tournament and p.user_id = auth.uid()
  );
$$;

revoke all on function app.is_team_player(uuid) from public;
revoke all on function app.plays_in_tournament(uuid) from public;
grant execute on function app.is_team_player(uuid) to anon, authenticated;
grant execute on function app.plays_in_tournament(uuid) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Deportistas vinculados a una cuenta
-- ---------------------------------------------------------------------------

-- En un torneo una persona juega en un solo equipo. El índice es la regla, no una validación de
-- pantalla: vale para la Data API, para las RPC y para cualquier script con service_role.
create unique index players_one_team_per_tournament
  on public.players (tournament_id, user_id)
  where user_id is not null;

create index players_user_idx on public.players (user_id) where user_id is not null;

-- El plantel también se ve desde la propia fila: sin esto, un deportista vinculado no vería su
-- equipo mientras el torneo está en borrador.
drop policy if exists players_select on public.players;
create policy players_select on public.players
  for select to anon, authenticated
  using (
    app.can_manage_tournament(tournament_id)
    or exists (
      select 1 from public.teams t
      where t.id = players.team_id and t.delegate_id = auth.uid()
    )
    or user_id = auth.uid()
    or exists (
      select 1 from public.tournaments t
      where t.id = players.tournament_id and t.is_public and t.status <> 'draft'
    )
  );

-- Los equipos y el torneo también: el jugador vinculado entra a su equipo aunque sea borrador.
drop policy if exists teams_select on public.teams;
create policy teams_select on public.teams
  for select to anon, authenticated
  using (
    app.can_manage_tournament(tournament_id)
    or delegate_id = auth.uid()
    or app.is_team_player(id)
    or exists (
      select 1
      from public.tournaments t
      where t.id = teams.tournament_id
        and t.is_public
        and t.status <> 'draft'
    )
  );

drop policy if exists tournaments_select_visible on public.tournaments;
create policy tournaments_select_visible on public.tournaments
  for select to anon, authenticated
  using (
    (is_public and status <> 'draft')
    or owner_id = auth.uid()
    or app.has_tournament_role(id, array['admin', 'scorer', 'registrar']::public.staff_role[])
    or app.plays_in_tournament(id)
  );

-- ---------------------------------------------------------------------------
-- 3. Imágenes: columnas
-- ---------------------------------------------------------------------------
-- Misma forma que `profiles.avatar_path`: la fila guarda la **ruta** dentro del bucket, nunca una
-- URL. El prefijo con el id del dueño lo garantiza un constraint, no una convención.

alter table public.tournaments add column banner_path text;
comment on column public.tournaments.banner_path is
  'Ruta del banner dentro del bucket `tournament-banners` (`<tournament_id>/<archivo>`).';

alter table public.teams add column photo_path text;
alter table public.teams add column banner_path text;
comment on column public.teams.photo_path is
  'Foto del equipo dentro del bucket `team-photos` (`<team_id>/<archivo>`).';
comment on column public.teams.banner_path is
  'Banner del equipo dentro del bucket `team-banners` (`<team_id>/<archivo>`).';

alter table public.players add column banner_path text;
comment on column public.players.banner_path is
  'Banner del deportista dentro del bucket `player-banners` (`<player_id>/<archivo>`).';

alter table public.profiles add column banner_path text;
comment on column public.profiles.banner_path is
  'Banner personal dentro del bucket `profile-banners` (`<profile_id>/<archivo>`).';

alter table public.tournaments
  add constraint tournaments_banner_path_valid check (
    banner_path is null
    or (
      char_length(banner_path) <= 200
      and starts_with(banner_path, id::text || '/')
      and position('..' in banner_path) = 0
    )
  );

alter table public.teams
  add constraint teams_photo_path_valid check (
    photo_path is null
    or (
      char_length(photo_path) <= 200
      and starts_with(photo_path, id::text || '/')
      and position('..' in photo_path) = 0
    )
  ),
  add constraint teams_banner_path_valid check (
    banner_path is null
    or (
      char_length(banner_path) <= 200
      and starts_with(banner_path, id::text || '/')
      and position('..' in banner_path) = 0
    )
  );

alter table public.players
  add constraint players_banner_path_valid check (
    banner_path is null
    or (
      char_length(banner_path) <= 200
      and starts_with(banner_path, id::text || '/')
      and position('..' in banner_path) = 0
    )
  );

alter table public.profiles
  add constraint profiles_banner_path_valid check (
    banner_path is null
    or (
      char_length(banner_path) <= 200
      and starts_with(banner_path, id::text || '/')
      and position('..' in banner_path) = 0
    )
  );

-- ---------------------------------------------------------------------------
-- 4. Mis equipos
-- ---------------------------------------------------------------------------

create or replace view public.my_teams
with (security_invoker = true) as
select
  t.id,
  t.tournament_id,
  t.name,
  t.photo_path,
  t.banner_path,
  tr.slug as tournament_slug,
  tr.name as tournament_name,
  tr.status as tournament_status,
  case
    when app.can_manage_tournament(t.tournament_id) then 'organizer'
    when t.delegate_id = auth.uid() then 'delegate'
    when exists (
      select 1 from public.players p
      where p.team_id = t.id and p.user_id = auth.uid() and p.is_captain
    ) then 'captain'
    when exists (
      select 1 from public.players p
      where p.team_id = t.id and p.user_id = auth.uid() and p.is_vice_captain
    ) then 'vice_captain'
    else 'player'
  end as my_role
from public.teams t
join public.tournaments tr on tr.id = t.tournament_id
where app.can_manage_tournament(t.tournament_id)
   or t.delegate_id = auth.uid()
   or exists (
     select 1 from public.players p
     where p.team_id = t.id and p.user_id = auth.uid()
   );

comment on view public.my_teams is
  'Equipos donde la persona participa, con su rol: organizador, delegado, capitán, vicecapitán o jugador. Alimenta la sección Mis equipos. docs/SCOPE-V1.md §10.';

revoke all on public.my_teams from anon;
grant select on public.my_teams to authenticated;

-- La vista del panel acompaña: sin el banner acá, el detalle del torneo no puede dibujar su
-- cabecera. `create or replace` sólo agrega columnas al final, así que la nueva va después de
-- `standings_order` —la última que había— y se listan todas las anteriores.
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
    else (
      select s.role::text
      from public.tournament_staff s
      where s.tournament_id = t.id
        and s.profile_id = auth.uid()
    )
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
  t.banner_path
from public.tournaments t
where t.owner_id = auth.uid()
   or exists (
     select 1
     from public.tournament_staff s
     where s.tournament_id = t.id
       and s.profile_id = auth.uid()
   );

revoke all on public.my_tournaments from anon;
grant select on public.my_tournaments to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Invitación por correo
-- ---------------------------------------------------------------------------

create type public.invite_response as enum ('pending', 'accepted', 'declined');

create table public.player_invites (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references public.players (id) on delete cascade,
  tournament_id uuid not null references public.tournaments (id) on delete cascade,
  team_id uuid not null references public.teams (id) on delete cascade,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  invited_by uuid references public.profiles (id) on delete set null,
  status public.invite_response not null default 'pending',
  created_at timestamptz not null default now(),
  answered_at timestamptz
);

comment on table public.player_invites is
  'Invitación a que una cuenta de Krono se haga cargo de una fila del plantel. Se busca la cuenta por correo y la persona acepta o rechaza en su bandeja. docs/SCOPE-V1.md §10.';

-- Una sola invitación viva por fila: reintentar el envío no crea una segunda.
create unique index player_invites_one_pending
  on public.player_invites (player_id)
  where status = 'pending';

create index player_invites_profile_idx on public.player_invites (profile_id, status);

alter table public.player_invites enable row level security;

-- La ve quien la recibe y quien administra el equipo; nadie más.
create policy player_invites_select on public.player_invites
  for select to authenticated
  using (profile_id = auth.uid() or app.can_manage_team(team_id));

create policy player_invites_insert_manager on public.player_invites
  for insert to authenticated
  with check (app.can_manage_team(team_id));

create policy player_invites_delete_manager on public.player_invites
  for delete to authenticated
  using (app.can_manage_team(team_id));

-- ---------------------------------------------------------------------------
-- 5b. Invitar por correo y responder
-- ---------------------------------------------------------------------------

/**
 * Invita a la cuenta que tiene ese correo a hacerse cargo de una fila del plantel.
 *
 * El correo se busca en `auth.users`, que no está expuesto a la Data API: la función es la única
 * puerta y sólo devuelve la invitación creada, nunca datos de la cuenta. Que el correo no exista
 * se informa aparte (KR091) porque quien invita está cargando un plantel y necesita saber si le
 * erró al tipear; el precio es que un organizador puede averiguar si un correo tiene cuenta.
 *
 * `is_guest` en la fila del plantel no existe: ser invitado es simplemente `user_id is null`.
 */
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

  if not app.can_manage_team(v_player.team_id) then
    raise exception 'team_not_editable: %', v_player.team_id using errcode = 'KR013';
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
  'Invita a la cuenta dueña de ese correo a hacerse cargo de una fila del plantel. Sólo quien administra el equipo. docs/SCOPE-V1.md §10.';

/** Aceptar o rechazar: la decisión es de la persona invitada, nunca de quien invita. */
create or replace function public.respond_player_invite(p_invite_id uuid, p_accept boolean)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_invite public.player_invites;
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
  end if;

  update public.player_invites
     set status = case when p_accept then 'accepted'::public.invite_response
                       else 'declined'::public.invite_response end,
         answered_at = now()
   where id = p_invite_id;
end;
$$;

comment on function public.respond_player_invite(uuid, boolean) is
  'La persona invitada acepta o rechaza. Aceptar vincula su cuenta a la fila del plantel. docs/SCOPE-V1.md §10.';

/** La bandeja: las invitaciones pendientes de quien está mirando, con lo justo para decidir. */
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
  join public.teams t on t.id = i.team_id
  join public.tournaments tr on tr.id = i.tournament_id
  where i.profile_id = auth.uid()
    and i.status = 'pending'
  order by i.created_at desc;
$$;

comment on function public.my_player_invites() is
  'Invitaciones pendientes de la persona autenticada. Es la bandeja de entrada del panel. docs/SCOPE-V1.md §10.';

revoke all on function public.invite_player_by_email(uuid, text) from public;
revoke all on function public.respond_player_invite(uuid, boolean) from public;
revoke all on function public.my_player_invites() from public;
grant execute on function public.invite_player_by_email(uuid, text) to authenticated;
grant execute on function public.respond_player_invite(uuid, boolean) to authenticated;
grant execute on function public.my_player_invites() to authenticated;

-- ---------------------------------------------------------------------------
-- 6. Imágenes: buckets y políticas
-- ---------------------------------------------------------------------------
-- Buckets públicos para leer (un torneo público se mira sin sesión); escritura sólo para quien
-- administra el objeto, y sólo dentro de la carpeta del dueño.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('team-photos', 'team-photos', true, 2097152, array['image/png', 'image/jpeg', 'image/webp']),
  ('team-banners', 'team-banners', true, 4194304, array['image/png', 'image/jpeg', 'image/webp']),
  ('tournament-banners', 'tournament-banners', true, 4194304, array['image/png', 'image/jpeg', 'image/webp']),
  ('player-banners', 'player-banners', true, 4194304, array['image/png', 'image/jpeg', 'image/webp']),
  ('profile-banners', 'profile-banners', true, 4194304, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;

create policy media_select_public on storage.objects
  for select to anon, authenticated
  using (
    bucket_id in (
      'team-photos',
      'team-banners',
      'tournament-banners',
      'player-banners',
      'profile-banners'
    )
  );

-- Equipo: foto y banner
create policy team_media_write on storage.objects
  for insert to authenticated
  with check (
    bucket_id in ('team-photos', 'team-banners')
    and app.can_manage_team(((storage.foldername(name))[1])::uuid)
  );

create policy team_media_update on storage.objects
  for update to authenticated
  using (
    bucket_id in ('team-photos', 'team-banners')
    and app.can_manage_team(((storage.foldername(name))[1])::uuid)
  );

create policy team_media_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id in ('team-photos', 'team-banners')
    and app.can_manage_team(((storage.foldername(name))[1])::uuid)
  );

-- Torneo: banner
create policy tournament_banner_write on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'tournament-banners'
    and app.can_manage_tournament(((storage.foldername(name))[1])::uuid)
  );

create policy tournament_banner_update on storage.objects
  for update to authenticated
  using (
    bucket_id = 'tournament-banners'
    and app.can_manage_tournament(((storage.foldername(name))[1])::uuid)
  );

create policy tournament_banner_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'tournament-banners'
    and app.can_manage_tournament(((storage.foldername(name))[1])::uuid)
  );

-- Deportista: banner propio, y foto/banner de quien administra su equipo
create policy player_banner_write on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'player-banners'
    and app.can_edit_player(((storage.foldername(name))[1])::uuid)
  );

create policy player_banner_update on storage.objects
  for update to authenticated
  using (
    bucket_id = 'player-banners'
    and app.can_edit_player(((storage.foldername(name))[1])::uuid)
  );

create policy player_banner_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'player-banners'
    and app.can_edit_player(((storage.foldername(name))[1])::uuid)
  );

-- Perfil: banner propio
create policy profile_banner_write on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'profile-banners'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy profile_banner_update on storage.objects
  for update to authenticated
  using (
    bucket_id = 'profile-banners'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy profile_banner_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'profile-banners'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- La foto del deportista ya existía con permiso sólo para quien administra el torneo: ahora
-- también el equipo (delegado, capitán, vice) y la propia persona.
drop policy if exists player_photos_write_staff on storage.objects;
drop policy if exists player_photos_update_staff on storage.objects;
drop policy if exists player_photos_delete_staff on storage.objects;

create policy player_photos_write on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'player-photos'
    and app.can_edit_player(((storage.foldername(name))[1])::uuid)
  );

create policy player_photos_update on storage.objects
  for update to authenticated
  using (
    bucket_id = 'player-photos'
    and app.can_edit_player(((storage.foldername(name))[1])::uuid)
  );

create policy player_photos_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'player-photos'
    and app.can_edit_player(((storage.foldername(name))[1])::uuid)
  );
