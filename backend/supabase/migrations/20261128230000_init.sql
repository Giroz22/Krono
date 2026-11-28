-- Krono · esquema base
-- Alcance de esta migración: identidad (profiles), torneos y staff del torneo.
-- Equipos, planteles, fixture, resultados y sanciones llegan en migraciones posteriores.
--
-- Reglas del repositorio que esta migración respeta:
--   * toda tabla nace con RLS y sus políticas en la misma migración;
--   * la autorización vive en funciones del esquema `app`, no repetida en cada política;
--   * lo que decide un resultado se calcula en la base, nunca en el cliente.

create schema if not exists app;

comment on schema app is
  'Funciones internas de Krono. No se expone por la Data API: es soporte de políticas RLS.';

-- ---------------------------------------------------------------------------
-- Tipos
-- ---------------------------------------------------------------------------

create type public.tournament_status as enum ('draft', 'published', 'in_progress', 'finished');

create type public.tournament_format as enum ('round_robin', 'single_elimination', 'groups_playoff');

create type public.tournament_category as enum ('men', 'women', 'mixed', 'master', 'youth');

create type public.staff_role as enum ('admin', 'scorer', 'registrar');

-- ---------------------------------------------------------------------------
-- Utilidades
-- ---------------------------------------------------------------------------

create or replace function app.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- profiles: extensión de auth.users
-- ---------------------------------------------------------------------------
-- El nombre visible es un apodo público (se muestra como organizador de un torneo).
-- No guarda email, teléfono ni datos personales: esos viven en auth.users y nunca
-- se exponen por la Data API.

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(trim(display_name)) between 2 and 60),
  locale text not null default 'es' check (locale in ('es', 'en')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.profiles is
  'Perfil público de un usuario registrado. Nombre visible sin datos personales.';

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function app.set_updated_at();

-- Alta automática del perfil para cualquier vía de autenticación (email/contraseña o Google),
-- sin duplicar identidades: la identidad canónica siempre es auth.users.id.
create or replace function app.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    coalesce(
      nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
      nullif(trim(new.raw_user_meta_data ->> 'name'), ''),
      nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
      'Jugador'
    )
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function app.handle_new_user();

-- ---------------------------------------------------------------------------
-- tournaments
-- ---------------------------------------------------------------------------

create table public.tournaments (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null check (char_length(trim(name)) between 3 and 120),
  category public.tournament_category not null,
  format public.tournament_format not null,
  status public.tournament_status not null default 'draft',
  is_public boolean not null default true,
  owner_id uuid not null references public.profiles (id) on delete restrict,
  venue text,
  starts_on date,
  ends_on date,
  -- Regla 3.1.1: plantel de torneo de hasta 12; convocados a un partido hasta 10.
  squad_max smallint not null default 12 check (squad_max between 2 and 20),
  lineup_max smallint not null default 10 check (lineup_max between 2 and 20),
  -- Inscripción: el organizador decide si el delegado puede inscribir su equipo solo.
  self_registration boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint tournaments_dates_valid check (
    ends_on is null or starts_on is null or ends_on >= starts_on
  ),
  constraint tournaments_lineup_within_squad check (lineup_max <= squad_max)
);

comment on table public.tournaments is
  'Torneo de hockey subacuático. Publicable, operable y consultable según su estado.';

create index tournaments_public_idx on public.tournaments (status, is_public);
create index tournaments_owner_idx on public.tournaments (owner_id);

create trigger tournaments_set_updated_at
  before update on public.tournaments
  for each row execute function app.set_updated_at();

-- ---------------------------------------------------------------------------
-- tournament_staff: permisos acotados al torneo
-- ---------------------------------------------------------------------------

create table public.tournament_staff (
  tournament_id uuid not null references public.tournaments (id) on delete cascade,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  role public.staff_role not null,
  created_at timestamptz not null default now(),
  primary key (tournament_id, profile_id)
);

comment on table public.tournament_staff is
  'Staff designado por el dueño del torneo. El rol limita qué puede escribir.';

create index tournament_staff_profile_idx on public.tournament_staff (profile_id);

-- ---------------------------------------------------------------------------
-- Funciones de autorización
-- ---------------------------------------------------------------------------
-- security definer con search_path fijo: las políticas no pueden ser engañadas
-- creando objetos en un search_path controlado por el cliente.

create or replace function app.is_tournament_owner(p_tournament uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.tournaments t
    where t.id = p_tournament
      and t.owner_id = auth.uid()
  );
$$;

create or replace function app.has_tournament_role(
  p_tournament uuid,
  p_roles public.staff_role[]
)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.tournament_staff s
    where s.tournament_id = p_tournament
      and s.profile_id = auth.uid()
      and s.role = any (p_roles)
  );
$$;

create or replace function app.can_manage_tournament(p_tournament uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select app.is_tournament_owner(p_tournament)
      or app.has_tournament_role(p_tournament, array['admin']::public.staff_role[]);
$$;

create or replace function app.can_score_tournament(p_tournament uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select app.can_manage_tournament(p_tournament)
      or app.has_tournament_role(p_tournament, array['scorer']::public.staff_role[]);
$$;

create or replace function app.can_register_tournament(p_tournament uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select app.can_manage_tournament(p_tournament)
      or app.has_tournament_role(p_tournament, array['registrar']::public.staff_role[]);
$$;

revoke all on schema app from anon, authenticated;
grant usage on schema app to anon, authenticated;
grant execute on function
  app.is_tournament_owner(uuid),
  app.has_tournament_role(uuid, public.staff_role[]),
  app.can_manage_tournament(uuid),
  app.can_score_tournament(uuid),
  app.can_register_tournament(uuid)
to anon, authenticated;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.tournaments enable row level security;
alter table public.tournament_staff enable row level security;

-- profiles: el nombre visible es público (aparece como organizador); cada uno edita el suyo.
create policy profiles_select_public on public.profiles
  for select to anon, authenticated
  using (true);

create policy profiles_insert_self on public.profiles
  for insert to authenticated
  with check (id = auth.uid());

create policy profiles_update_self on public.profiles
  for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

-- tournaments: el público ve lo publicado y público; el dueño y el staff ven todo lo suyo.
create policy tournaments_select_visible on public.tournaments
  for select to anon, authenticated
  using (
    (is_public and status <> 'draft')
    or owner_id = auth.uid()
    or app.has_tournament_role(id, array['admin', 'scorer', 'registrar']::public.staff_role[])
  );

create policy tournaments_insert_owner on public.tournaments
  for insert to authenticated
  with check (owner_id = auth.uid());

create policy tournaments_update_manager on public.tournaments
  for update to authenticated
  using (app.can_manage_tournament(id))
  with check (app.can_manage_tournament(id));

create policy tournaments_delete_owner on public.tournaments
  for delete to authenticated
  using (owner_id = auth.uid());

-- tournament_staff: lo ve el dueño y cada miembro del staff; solo el dueño lo administra.
create policy tournament_staff_select on public.tournament_staff
  for select to authenticated
  using (profile_id = auth.uid() or app.can_manage_tournament(tournament_id));

create policy tournament_staff_insert_owner on public.tournament_staff
  for insert to authenticated
  with check (app.is_tournament_owner(tournament_id));

create policy tournament_staff_delete_owner on public.tournament_staff
  for delete to authenticated
  using (app.is_tournament_owner(tournament_id));
