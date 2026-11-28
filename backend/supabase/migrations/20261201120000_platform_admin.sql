-- Krono · administrador de plataforma
-- Alcance de esta migración: el rol global de administrador de plataforma y las únicas
-- facultades que la v1 le reconoce.
--
-- Normativo:
--   * docs/SCOPE-V1.md §9 (Paneles) — capacidades del administrador de plataforma y, explícito,
--     lo que NO puede hacer (impersonar, leer datos personales más allá del email, borrar torneos,
--     editar resultados).
--   * docs/ARCHITECTURE.md § Autorización — el rol vive en `platform_admins`; se escribe solo por
--     RPC `security definer` que verifican `app.is_platform_admin()` y registran en
--     `admin_audit_log`; esas dos tablas no aceptan escritura directa del cliente.
--
-- Reglas del repositorio que esta migración respeta:
--   * toda tabla nace con RLS y sus políticas en la misma migración;
--   * la regla existe en un solo lugar (`app.is_platform_admin()`), las políticas se apoyan en ella;
--   * las vistas públicas se declaran `security_invoker = true`;
--   * los errores de las RPC salen con código estable, no con texto libre que el cliente parsee.
--
-- Códigos de error de las RPC de esta migración (el frontend traduce códigos, no mensajes):
--   KR001  platform_admin_required      — quien llama no es administrador de plataforma
--   KR002  self_revoke_not_allowed      — no se puede quitar el rol a uno mismo (auto-bloqueo)
--   KR003  self_delete_not_allowed      — no se puede borrar la cuenta del propio actor
--   KR004  platform_admin_delete_not_allowed — no se puede borrar a otro administrador
--   KR005  account_not_found            — el perfil objetivo no existe
--   KR006  account_owns_tournaments     — la cuenta tiene torneos propios: no se borra
--   KR007  tournament_not_found         — el torneo objetivo no existe
--   KR008  not_a_platform_admin         — revocar a quien no tiene el rol

-- ---------------------------------------------------------------------------
-- platform_admins: el rol global, separado de los permisos por torneo
-- ---------------------------------------------------------------------------

create table public.platform_admins (
  profile_id uuid primary key references public.profiles (id) on delete cascade,
  granted_by uuid references public.profiles (id) on delete set null,
  granted_at timestamptz not null default now()
);

comment on table public.platform_admins is
  'Administradores de plataforma (rol global). Se escribe solo por RPC security definer; el primer administrador se siembra por SQL (supabase/snippets/bootstrap-first-admin.sql). Ver docs/SCOPE-V1.md §9.';

comment on column public.platform_admins.granted_by is
  'Quién otorgó el rol. NULL en el bootstrap inicial, que se corre por SQL como owner.';

-- ---------------------------------------------------------------------------
-- admin_audit_log: registro inmutable de las acciones del administrador
-- ---------------------------------------------------------------------------
-- target_id no lleva FK a propósito: el registro tiene que sobrevivir al borrado de la cuenta
-- (docs/SCOPE-V1.md §9 — "cada acción queda en admin_audit_log"). `detail` guarda la instantánea
-- mínima necesaria para que la fila siga siendo legible cuando el perfil ya no existe.

create table public.admin_audit_log (
  id bigint generated always as identity primary key,
  actor_id uuid references public.profiles (id) on delete set null,
  action text not null check (action in (
    'grant_platform_admin',
    'revoke_platform_admin',
    'unpublish_tournament',
    'delete_platform_account'
  )),
  target_kind text not null check (target_kind in ('profile', 'tournament')),
  target_id uuid not null,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

comment on table public.admin_audit_log is
  'Auditoría de las acciones del administrador de plataforma. Solo lectura para administradores; escriben exclusivamente las RPC security definer. Ver docs/SCOPE-V1.md §9.';

create index admin_audit_log_created_idx on public.admin_audit_log (created_at desc);
create index admin_audit_log_target_idx on public.admin_audit_log (target_kind, target_id);

-- ---------------------------------------------------------------------------
-- Función de autorización
-- ---------------------------------------------------------------------------
-- Misma forma que las funciones de autorización por torneo de la migración base:
-- security definer con search_path fijo, para que la política no pueda ser engañada
-- creando objetos en un search_path controlado por el cliente.
--
-- Nota sobre RLS: la función es dueña del esquema (rol `postgres`, con BYPASSRLS), así que lee
-- `platform_admins` sin volver a evaluar su política. Sin eso la política se llamaría a sí misma.

create or replace function app.is_platform_admin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.platform_admins pa
    where pa.profile_id = auth.uid()
  );
$$;

comment on function app.is_platform_admin() is
  'Verdadero si el usuario autenticado es administrador de plataforma. Única fuente de la regla: docs/SCOPE-V1.md §9.';

grant execute on function app.is_platform_admin() to anon, authenticated;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------

alter table public.platform_admins enable row level security;
alter table public.admin_audit_log enable row level security;

-- Lectura: solo el propio administrador de plataforma. Sin políticas de escritura:
-- la única vía de alta/baja del rol son las RPC de abajo.
create policy platform_admins_select_platform_admin on public.platform_admins
  for select to authenticated
  using (app.is_platform_admin());

create policy admin_audit_log_select_platform_admin on public.admin_audit_log
  for select to authenticated
  using (app.is_platform_admin());

-- El cliente no tiene privilegios de escritura sobre ninguna de las dos, ni aunque una política
-- se aflojara por error. El log además es inmutable: el administrador lo lee, no lo edita.
revoke insert, update, delete, truncate, references, trigger
  on public.platform_admins from anon, authenticated;
revoke insert, update, delete, truncate, references, trigger
  on public.admin_audit_log from anon, authenticated;

-- ---------------------------------------------------------------------------
-- tournaments: el administrador ve todo, incluidos borradores y privados
-- ---------------------------------------------------------------------------
-- Política aditiva: no reemplaza `tournaments_select_visible`, que sigue rigiendo para el resto.
-- Solo lectura — borrar torneos o editar resultados está fuera de sus facultades (§9).

create policy tournaments_select_platform_admin on public.tournaments
  for select to authenticated
  using (app.is_platform_admin());

-- ---------------------------------------------------------------------------
-- RPC del administrador de plataforma
-- ---------------------------------------------------------------------------
-- Todas: security definer, search_path fijo, verifican app.is_platform_admin() y dejan su fila
-- en admin_audit_log con el actor real (auth.uid()). Ver docs/ARCHITECTURE.md § Autorización.
-- El DELETE/UPDATE real lo hace el dueño de la función; el cliente solo puede invocarla.

create or replace function public.unpublish_tournament(target_tournament_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_previous_status public.tournament_status;
  v_previous_public boolean;
begin
  if not app.is_platform_admin() then
    raise exception 'platform_admin_required' using errcode = 'KR001';
  end if;

  select t.status, t.is_public
    into v_previous_status, v_previous_public
  from public.tournaments t
  where t.id = target_tournament_id
  for update;

  if not found then
    raise exception 'tournament_not_found: %', target_tournament_id using errcode = 'KR007';
  end if;

  -- Despublicar, no borrar (docs/SCOPE-V1.md §9).
  update public.tournaments
  set status = 'draft',
      is_public = false
  where id = target_tournament_id;

  insert into public.admin_audit_log (actor_id, action, target_kind, target_id, detail)
  values (
    v_actor,
    'unpublish_tournament',
    'tournament',
    target_tournament_id,
    jsonb_build_object(
      'previous_status', v_previous_status,
      'previous_is_public', v_previous_public
    )
  );
end;
$$;

comment on function public.unpublish_tournament(uuid) is
  'Administrador de plataforma: pasa el torneo a draft + is_public = false sin borrarlo. Audita el estado previo. Errores: KR001, KR007. docs/SCOPE-V1.md §9.';

create or replace function public.list_platform_accounts()
returns table (
  id uuid,
  display_name text,
  email text,
  email_confirmed_at timestamptz,
  created_at timestamptz,
  is_platform_admin boolean,
  tournaments_owned bigint
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if not app.is_platform_admin() then
    raise exception 'platform_admin_required' using errcode = 'KR001';
  end if;

  -- Única lectura de auth.users del sistema: nombre visible, email y estado de confirmación.
  -- Ni el perfil ni la Data API exponen el email (docs/SCOPE-V1.md §9 — "no leer datos
  -- personales más allá del email").
  return query
  select
    p.id,
    p.display_name,
    u.email::text,
    u.email_confirmed_at,
    u.created_at,
    exists (
      select 1 from public.platform_admins pa where pa.profile_id = p.id
    ) as is_platform_admin,
    (
      select count(*) from public.tournaments t where t.owner_id = p.id
    ) as tournaments_owned
  from public.profiles p
  join auth.users u on u.id = p.id
  order by u.created_at desc;
end;
$$;

comment on function public.list_platform_accounts() is
  'Administrador de plataforma: lista cuentas con nombre visible, email, confirmación, alta, rol y torneos propios. No se lee ninguna otra acción. Errores: KR001. docs/SCOPE-V1.md §9.';

create or replace function public.grant_platform_admin(target_profile_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
begin
  if not app.is_platform_admin() then
    raise exception 'platform_admin_required' using errcode = 'KR001';
  end if;

  if not exists (select 1 from public.profiles p where p.id = target_profile_id) then
    raise exception 'account_not_found: %', target_profile_id using errcode = 'KR005';
  end if;

  -- Idempotente: otorgar dos veces no duplica ni cambia quién lo otorgó la primera vez.
  insert into public.platform_admins (profile_id, granted_by)
  values (target_profile_id, v_actor)
  on conflict (profile_id) do nothing;

  insert into public.admin_audit_log (actor_id, action, target_kind, target_id)
  values (v_actor, 'grant_platform_admin', 'profile', target_profile_id);
end;
$$;

comment on function public.grant_platform_admin(uuid) is
  'Administrador de plataforma: otorga el rol global (idempotente) y registra quién lo otorgó. Errores: KR001, KR005. docs/SCOPE-V1.md §9.';

create or replace function public.revoke_platform_admin(target_profile_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
begin
  if not app.is_platform_admin() then
    raise exception 'platform_admin_required' using errcode = 'KR001';
  end if;

  -- Auto-bloqueo: quitarte el rol a vos mismo dejaría la plataforma sin administrador.
  if target_profile_id = v_actor then
    raise exception 'self_revoke_not_allowed' using errcode = 'KR002';
  end if;

  if not exists (
    select 1 from public.platform_admins pa where pa.profile_id = target_profile_id
  ) then
    raise exception 'not_a_platform_admin: %', target_profile_id using errcode = 'KR008';
  end if;

  delete from public.platform_admins where profile_id = target_profile_id;

  insert into public.admin_audit_log (actor_id, action, target_kind, target_id)
  values (v_actor, 'revoke_platform_admin', 'profile', target_profile_id);
end;
$$;

comment on function public.revoke_platform_admin(uuid) is
  'Administrador de plataforma: quita el rol global. Rechaza el auto-revoke (KR002); quitar a otro administrador está permitido. Errores: KR001, KR002, KR008. docs/SCOPE-V1.md §9.';

create or replace function public.delete_platform_account(target_profile_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_display_name text;
  v_email text;
begin
  if not app.is_platform_admin() then
    raise exception 'platform_admin_required' using errcode = 'KR001';
  end if;

  -- La cuenta del propio actor y la de otro administrador quedan excluidas (§9).
  if target_profile_id = v_actor then
    raise exception 'self_delete_not_allowed' using errcode = 'KR003';
  end if;

  if exists (select 1 from public.platform_admins pa where pa.profile_id = target_profile_id) then
    raise exception 'platform_admin_delete_not_allowed: %', target_profile_id
      using errcode = 'KR004';
  end if;

  select p.display_name, u.email::text
    into v_display_name, v_email
  from public.profiles p
  join auth.users u on u.id = p.id
  where p.id = target_profile_id;

  if not found then
    raise exception 'account_not_found: %', target_profile_id using errcode = 'KR005';
  end if;

  -- El torneo no se borra en cascada con la cuenta (borrar torneos está fuera de sus facultades):
  -- si la cuenta organiza torneos, la baja se rechaza en vez de dejar un 23503 crudo.
  if exists (select 1 from public.tournaments t where t.owner_id = target_profile_id) then
    raise exception 'account_owns_tournaments: %', target_profile_id using errcode = 'KR006';
  end if;

  -- El detalle guarda la identidad mínima: después del borrado el perfil ya no existe y la
  -- fila tiene que seguir siendo legible. audit_log no tiene FK a target_id a propósito.
  insert into public.admin_audit_log (actor_id, action, target_kind, target_id, detail)
  values (
    v_actor,
    'delete_platform_account',
    'profile',
    target_profile_id,
    jsonb_build_object('display_name', v_display_name, 'email', v_email)
  );

  delete from auth.users where id = target_profile_id;

  if not found then
    raise exception 'account_not_found: %', target_profile_id using errcode = 'KR005';
  end if;
end;
$$;

comment on function public.delete_platform_account(uuid) is
  'Administrador de plataforma: borra la cuenta (auth.users; el perfil cae por cascada). Rechaza la cuenta propia (KR003), la de otro administrador (KR004) y la que organiza torneos (KR006). La fila de auditoría sobrevive. Errores: KR001, KR003, KR004, KR005, KR006. docs/SCOPE-V1.md §9.';

-- El cliente puede invocarlas, `anon` no: sin sesión no hay actor que auditar.
-- (Los privilegios por defecto de Supabase dan EXECUTE a anon y authenticated; se recorta.)
revoke all on function
  public.unpublish_tournament(uuid),
  public.list_platform_accounts(),
  public.grant_platform_admin(uuid),
  public.revoke_platform_admin(uuid),
  public.delete_platform_account(uuid)
from public, anon;

grant execute on function
  public.unpublish_tournament(uuid),
  public.list_platform_accounts(),
  public.grant_platform_admin(uuid),
  public.revoke_platform_admin(uuid),
  public.delete_platform_account(uuid)
to authenticated;

-- ---------------------------------------------------------------------------
-- my_tournaments: la vista que alimenta el panel del usuario
-- ---------------------------------------------------------------------------
-- security_invoker = true: la RLS de `tournaments` (y de `tournament_staff`) sigue siendo el
-- límite real; la vista no la saltea. El panel muestra solo lo propio y lo que se opera, aunque
-- quien consulte sea además administrador de plataforma.
-- `my_role`: 'owner' para el dueño, el valor de `staff_role` para el staff. El dueño gana sobre
-- su propia fila de staff y el torneo no se duplica (el where no hace join con staff).

create view public.my_tournaments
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
  end as my_role
from public.tournaments t
where t.owner_id = auth.uid()
   or exists (
     select 1
     from public.tournament_staff s
     where s.tournament_id = t.id
       and s.profile_id = auth.uid()
   );

comment on view public.my_tournaments is
  'Panel del usuario: torneos que organiza o donde opera como staff, con my_role (owner | admin | scorer | registrar). security_invoker: la RLS de tournaments decide qué se ve. docs/SCOPE-V1.md §9.';

revoke all on public.my_tournaments from anon;
grant select on public.my_tournaments to authenticated;
