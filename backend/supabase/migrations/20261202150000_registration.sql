-- Krono · publicación e inscripción de un torneo
-- Alcance: el estado público del torneo, la ventana de inscripción, los links de invitación (staff
-- e inscripción) y las RPC que los consumen.
--
-- Normativo:
--   * docs/SCOPE-V1.md §1 (Torneo) — estados draft → published; un torneo publicado se puede
--     operar; el organizador decide si es público.
--   * docs/SCOPE-V1.md §2 (Equipos y planteles) — inscripción por dos vías: autoservicio por link o
--     carga del organizador. La ventana de inscripción es del torneo.
--   * docs/SCOPE-V1.md § Decisiones ya tomadas — la visibilidad la decide el organizador; la fecha
--     límite frena al inscripto externo, no al organizador; dos links por torneo.
--   * docs/ARCHITECTURE.md § Autorización — el token es un secreto de portador: no se puede listar
--     ni enumerar; se resuelve siempre por RPC `security definer` que valida y devuelve lo mínimo.
--
-- Decisiones de esta migración:
--   * Publicar es una **transición explícita** (`publish_tournament`): pone `status = published`,
--     `is_public = true` y sella `published_at`. Despublicar la revierte. No se publica por editar
--     datos.
--   * La inscripción tiene **su propia ventana**: `registration_open` + `registration_closes_on`.
--     Cerrada por default: abrirla es una acción del organizador, igual que publicar.
--   * La ventana frena al inscripto externo. Quien administra el torneo nunca la necesita: sigue
--     cargando equipos con `create_team` aunque esté cerrada.
--   * El link de equipo solo funciona con `team_mode = 'delegate'`: si el organizador reparte él a
--     los jugadores, no hay autoservicio que ofrecer.
--   * El token no se guarda en claro para búsquedas por prefijo: es un valor único de 32 hex. Se
--     puede revocar y caducar; revocado o vencido, deja de resolver.
--   * Quien llega por el link de staff se suma con el rol que el token indica (`scorer` o
--     `registrar`): el link no puede otorgar `admin`, para que un enlace filtrado no escale.
--
-- Códigos de error (familia KR0xx; los nuevos en el rango 030–039):
--   KR007  tournament_not_found   — el torneo no existe
--   KR012  not_authenticated      — no hay sesión, o el actor no tiene perfil
--   KR013  tournament_not_editable— hay sesión, pero no administra este torneo
--   KR014  tournament_not_draft   — publicar un torneo que ya no está en borrador
--   KR015  tournament_not_published — despublicar un torneo que no está publicado
--   KR030  invitation_not_found   — el token no existe
--   KR031  invitation_revoked     — el link fue revocado
--   KR032  invitation_expired     — el link venció
--   KR033  invitation_wrong_kind  — el token no sirve para esta acción
--   KR034  registration_closed    — la inscripción no está abierta o venció
--   KR035  self_registration_off  — el torneo no admite autoservicio de equipos
--   KR036  already_in_staff       — la persona ya es staff del torneo

-- ---------------------------------------------------------------------------
-- Estado público y ventana de inscripción
-- ---------------------------------------------------------------------------

alter table public.tournaments
  add column published_at timestamptz,
  add column registration_open boolean not null default false,
  add column registration_closes_on date;

comment on column public.tournaments.registration_open is
  'La inscripción está abierta. Cerrada por defecto: abrirla es una acción del organizador.';
comment on column public.tournaments.registration_closes_on is
  'Último día de inscripción para el inscripto externo. NULL = sin vencimiento. Al organizador no lo frena.';

-- La vista del panel acompaña: sin estas columnas, la pantalla de configuración no puede leer el
-- estado de publicación ni la ventana. `create or replace` solo agrega columnas al final, así que
-- las nuevas van después de `my_role`.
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
  t.team_mode
from public.tournaments t
where t.owner_id = auth.uid()
   or exists (
     select 1
     from public.tournament_staff s
     where s.tournament_id = t.id
       and s.profile_id = auth.uid()
   );

comment on view public.my_tournaments is
  'Panel del usuario: torneos que organiza o donde opera como staff, con my_role y el estado de publicación e inscripción. security_invoker: la RLS de tournaments decide qué se ve. docs/SCOPE-V1.md §9.';

revoke all on public.my_tournaments from anon;
grant select on public.my_tournaments to authenticated;

-- Una ventana cerrada no puede tener fecha de cierre futura sin sentido: si no está abierta, la
-- fecha es solo un dato histórico y se acepta igual.

-- ---------------------------------------------------------------------------
-- Links de invitación
-- ---------------------------------------------------------------------------

create type public.invite_kind as enum ('staff', 'registration');

create table public.tournament_invites (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments (id) on delete cascade,
  kind public.invite_kind not null,
  -- Solo para `kind = 'staff'`. Nunca `admin`: un link filtrado no escala permisos.
  role public.staff_role check (
    (kind = 'staff' and role in ('scorer', 'registrar'))
    or (kind = 'registration' and role is null)
  ),
  token text not null unique check (token ~ '^[a-f0-9]{32}$'),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  expires_on date,
  revoked_at timestamptz
);

comment on table public.tournament_invites is
  'Link de invitación de un torneo: staff (scorer/registrar) o inscripción de equipos. El token es un secreto de portador; se consume siempre por RPC.';

create index tournament_invites_tournament_idx on public.tournament_invites (tournament_id);

alter table public.tournament_invites enable row level security;

-- Los tokens no se listan ni se leen desde el cliente: resolver un link es una RPC. Solo quien
-- administra el torneo ve sus invitaciones.
create policy tournament_invites_select_manager on public.tournament_invites
  for select to authenticated
  using (app.can_manage_tournament(tournament_id));

-- ---------------------------------------------------------------------------
-- app.registration_is_open: una sola regla para la ventana
-- ---------------------------------------------------------------------------

create or replace function app.registration_is_open(p_tournament uuid)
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
      and t.registration_open
      and (t.registration_closes_on is null or current_date <= t.registration_closes_on)
  );
$$;

comment on function app.registration_is_open(uuid) is
  'Ventana de inscripción vigente: abierta y antes de la fecha límite. No mira el estado del torneo ni quién pregunta.';

revoke all on function app.registration_is_open(uuid) from public, anon;
grant execute on function app.registration_is_open(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- app.invite_checked: valida un token y devuelve la fila
-- ---------------------------------------------------------------------------

create or replace function app.invite_by_token(p_token text)
returns public.tournament_invites
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_invite public.tournament_invites;
begin
  select * into v_invite
  from public.tournament_invites i
  where i.token = p_token;

  if not found then
    raise exception 'invitation_not_found' using errcode = 'KR030';
  end if;

  if v_invite.revoked_at is not null then
    raise exception 'invitation_revoked' using errcode = 'KR031';
  end if;

  if v_invite.expires_on is not null and current_date > v_invite.expires_on then
    raise exception 'invitation_expired' using errcode = 'KR032';
  end if;

  return v_invite;
end;
$$;

revoke all on function app.invite_by_token(text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Publicar / retirar
-- ---------------------------------------------------------------------------
-- `unpublish_tournament` ya existe como facultad del administrador de plataforma (auditada, sin
-- retorno). La acción del organizador se llama `withdraw_tournament` para no cambiar la firma ni el
-- significado de aquella: retirar el propio torneo no es una medida de moderación.

create or replace function public.publish_tournament(p_id uuid)
returns public.tournaments
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_tournament public.tournaments;
begin
  if v_actor is null or not exists (select 1 from public.profiles p where p.id = v_actor) then
    raise exception 'not_authenticated' using errcode = 'KR012';
  end if;

  if not exists (select 1 from public.tournaments t where t.id = p_id) then
    raise exception 'tournament_not_found: %', p_id using errcode = 'KR007';
  end if;

  if not app.can_manage_tournament(p_id) then
    raise exception 'tournament_not_editable: %', p_id using errcode = 'KR013';
  end if;

  if (select status from public.tournaments t where t.id = p_id) <> 'draft' then
    raise exception 'tournament_not_draft: %', p_id using errcode = 'KR014';
  end if;

  update public.tournaments t
     set status = 'published',
         is_public = true,
         published_at = now()
   where t.id = p_id
  returning * into v_tournament;

  return v_tournament;
end;
$$;

comment on function public.publish_tournament(uuid) is
  'Publica un torneo en borrador: status published, is_public true y sello de fecha. Errores: KR007, KR012, KR013, KR014 si no está en borrador. docs/SCOPE-V1.md §1.';

create or replace function public.withdraw_tournament(p_id uuid)
returns public.tournaments
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_tournament public.tournaments;
begin
  if v_actor is null or not exists (select 1 from public.profiles p where p.id = v_actor) then
    raise exception 'not_authenticated' using errcode = 'KR012';
  end if;

  if not exists (select 1 from public.tournaments t where t.id = p_id) then
    raise exception 'tournament_not_found: %', p_id using errcode = 'KR007';
  end if;

  if not app.can_manage_tournament(p_id) then
    raise exception 'tournament_not_editable: %', p_id using errcode = 'KR013';
  end if;

  if (select status from public.tournaments t where t.id = p_id) = 'draft' then
    raise exception 'tournament_not_published: %', p_id using errcode = 'KR015';
  end if;

  update public.tournaments t
     set status = 'draft',
         is_public = false,
         published_at = null
   where t.id = p_id
  returning * into v_tournament;

  return v_tournament;
end;
$$;

comment on function public.withdraw_tournament(uuid) is
  'El organizador retira su torneo de la vista pública: vuelve a borrador sin borrarse. Distinto de la facultad del administrador de plataforma (unpublish_tournament), que además audita. Errores: KR007, KR012, KR013, KR015 si ya es borrador. docs/SCOPE-V1.md §1.';

-- ---------------------------------------------------------------------------
-- Inscripción y modo de equipos
-- ---------------------------------------------------------------------------

create or replace function public.update_tournament_settings(
  p_id uuid,
  p_team_mode public.team_mode,
  p_registration_open boolean,
  p_registration_closes_on date default null
)
returns public.tournaments
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_tournament public.tournaments;
begin
  if v_actor is null or not exists (select 1 from public.profiles p where p.id = v_actor) then
    raise exception 'not_authenticated' using errcode = 'KR012';
  end if;

  if not exists (select 1 from public.tournaments t where t.id = p_id) then
    raise exception 'tournament_not_found: %', p_id using errcode = 'KR007';
  end if;

  if not app.can_manage_tournament(p_id) then
    raise exception 'tournament_not_editable: %', p_id using errcode = 'KR013';
  end if;

  update public.tournaments t
     set team_mode = p_team_mode,
         registration_open = p_registration_open,
         registration_closes_on = p_registration_closes_on
   where t.id = p_id
  returning * into v_tournament;

  return v_tournament;
end;
$$;

comment on function public.update_tournament_settings(uuid, public.team_mode, boolean, date) is
  'Ajustes de inscripción del torneo: quién crea equipos, si la inscripción está abierta y hasta cuándo. Errores: KR007, KR012, KR013. docs/SCOPE-V1.md §2.';

-- ---------------------------------------------------------------------------
-- app.insert_team: el alta de equipo, una sola vez
-- ---------------------------------------------------------------------------
-- La usan las dos puertas: `create_team` (organizador) y `register_team_with_token` (delegado por
-- link). Cada una decide el permiso; la forma del equipo y su unicidad se validan acá.

create or replace function app.insert_team(
  p_tournament_id uuid,
  p_name text,
  p_club text,
  p_delegate_id uuid,
  p_created_by uuid
)
returns public.teams
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_name text := btrim(coalesce(p_name, ''));
  v_club text := nullif(btrim(coalesce(p_club, '')), '');
  v_team public.teams;
begin
  if char_length(v_name) < 2 or char_length(v_name) > 60 then
    raise exception 'team_name_invalid' using errcode = 'KR020';
  end if;

  if char_length(v_club) > 60 then
    raise exception 'team_club_invalid' using errcode = 'KR021';
  end if;

  if p_delegate_id is not null
     and not exists (select 1 from public.profiles p where p.id = p_delegate_id) then
    raise exception 'profile_not_found: %', p_delegate_id using errcode = 'KR025';
  end if;

  if exists (
    select 1 from public.teams t
    where t.tournament_id = p_tournament_id and lower(t.name) = lower(v_name)
  ) then
    raise exception 'team_name_taken: %', v_name using errcode = 'KR022';
  end if;

  insert into public.teams (tournament_id, name, club, delegate_id, created_by)
  values (p_tournament_id, v_name, v_club, p_delegate_id, p_created_by)
  returning * into v_team;

  return v_team;
end;
$$;

comment on function app.insert_team(uuid, text, text, uuid, uuid) is
  'Alta de equipo compartida: valida nombre, club, delegado y unicidad, e inserta. El permiso lo decide quien llama.';

revoke all on function app.insert_team(uuid, text, text, uuid, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Invitaciones: crear, revocar, resolver
-- ---------------------------------------------------------------------------

create or replace function public.create_invite(
  p_tournament_id uuid,
  p_kind public.invite_kind,
  p_role public.staff_role default null,
  p_expires_on date default null
)
returns public.tournament_invites
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_invite public.tournament_invites;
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

  if p_kind = 'staff' and p_role is distinct from 'scorer' and p_role is distinct from 'registrar' then
    -- Un link de staff solo puede invitar a anotar o registrar; nunca a administrar.
    raise exception 'invitation_wrong_kind' using errcode = 'KR033';
  end if;

  insert into public.tournament_invites (tournament_id, kind, role, token, created_by, expires_on)
  values (
    p_tournament_id,
    p_kind,
    case when p_kind = 'staff' then p_role else null end,
    -- pgcrypto vive en `extensions` (así lo instala Supabase) y la función fija su
    -- `search_path`, así que se califica el esquema.
    encode(extensions.gen_random_bytes(16), 'hex'),
    v_actor,
    p_expires_on
  )
  returning * into v_invite;

  return v_invite;
end;
$$;

comment on function public.create_invite(uuid, public.invite_kind, public.staff_role, date) is
  'Crea un link de invitación: staff (solo scorer o registrar) o inscripción. Genera el token en el servidor. Errores: KR007, KR012, KR013, KR033 si el rol de staff no es válido. docs/SCOPE-V1.md §1 y §2.';

create or replace function public.revoke_invite(p_invite_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_tournament uuid;
begin
  if v_actor is null or not exists (select 1 from public.profiles p where p.id = v_actor) then
    raise exception 'not_authenticated' using errcode = 'KR012';
  end if;

  select tournament_id into v_tournament
  from public.tournament_invites i
  where i.id = p_invite_id;

  if v_tournament is null then
    raise exception 'invitation_not_found: %', p_invite_id using errcode = 'KR030';
  end if;

  if not app.can_manage_tournament(v_tournament) then
    raise exception 'tournament_not_editable: %', v_tournament using errcode = 'KR013';
  end if;

  update public.tournament_invites i
     set revoked_at = now()
   where i.id = p_invite_id;
end;
$$;

comment on function public.revoke_invite(uuid) is
  'Revoca un link de invitación. Errores: KR012, KR013, KR030. docs/SCOPE-V1.md §1.';

-- Resolver un link es público: la pantalla de la invitación tiene que decir a qué invita antes de
-- pedir sesión. Devuelve solo lo mínimo y nunca el token.
create or replace function public.resolve_invite(p_token text)
returns table (
  kind public.invite_kind,
  tournament_name text,
  tournament_slug text,
  tournament_is_public boolean,
  tournament_status public.tournament_status,
  staff_role public.staff_role,
  expires_on date,
  registration_open boolean
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_invite public.tournament_invites;
begin
  v_invite := app.invite_by_token(p_token);

  return query
    select
      v_invite.kind,
      t.name,
      t.slug,
      t.is_public,
      t.status,
      v_invite.role,
      v_invite.expires_on,
      app.registration_is_open(t.id)
    from public.tournaments t
    where t.id = v_invite.tournament_id;
end;
$$;

comment on function public.resolve_invite(text) is
  'Resuelve un link de invitación para la pantalla pública: a qué torneo invita y de qué tipo. Errores: KR030 token inexistente, KR031 revocado, KR032 vencido. docs/SCOPE-V1.md §1.';

revoke all on function public.resolve_invite(text) from public;
grant execute on function public.resolve_invite(text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Consumir los links
-- ---------------------------------------------------------------------------

create or replace function public.join_staff_with_token(p_token text)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_invite public.tournament_invites;
begin
  if v_actor is null or not exists (select 1 from public.profiles p where p.id = v_actor) then
    raise exception 'not_authenticated' using errcode = 'KR012';
  end if;

  v_invite := app.invite_by_token(p_token);

  if v_invite.kind <> 'staff' then
    raise exception 'invitation_wrong_kind' using errcode = 'KR033';
  end if;

  if exists (
    select 1 from public.tournament_staff s
    where s.tournament_id = v_invite.tournament_id and s.profile_id = v_actor
  ) then
    raise exception 'already_in_staff' using errcode = 'KR036';
  end if;

  insert into public.tournament_staff (tournament_id, profile_id, role)
  values (v_invite.tournament_id, v_actor, v_invite.role);

  return v_invite.tournament_id;
end;
$$;

comment on function public.join_staff_with_token(text) is
  'Suma a la persona al staff del torneo con el rol del link (scorer o registrar). Errores: KR012, KR030, KR031, KR032, KR033 si el link es de inscripción, KR036 si ya es staff. docs/SCOPE-V1.md §1.';

create or replace function public.register_team_with_token(
  p_token text,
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
  v_invite public.tournament_invites;
  v_tournament public.tournaments;
begin
  if v_actor is null or not exists (select 1 from public.profiles p where p.id = v_actor) then
    raise exception 'not_authenticated' using errcode = 'KR012';
  end if;

  v_invite := app.invite_by_token(p_token);

  if v_invite.kind <> 'registration' then
    raise exception 'invitation_wrong_kind' using errcode = 'KR033';
  end if;

  select * into v_tournament from public.tournaments t where t.id = v_invite.tournament_id;

  if v_tournament.team_mode <> 'delegate' then
    raise exception 'self_registration_off: %', v_tournament.id using errcode = 'KR035';
  end if;

  if not app.registration_is_open(v_tournament.id) then
    raise exception 'registration_closed: %', v_tournament.id using errcode = 'KR034';
  end if;

  -- El alta la resuelve el helper compartido: acá se marca como delegado a quien llega por el
  -- link, porque el equipo es suyo, y el permiso ya se decidió en la ventana y el modo.
  return app.insert_team(v_tournament.id, p_name, p_club, v_actor, v_actor);
end;
$$;

comment on function public.register_team_with_token(text, text, text) is
  'Inscribe un equipo desde el link público. Exige link de inscripción, team_mode delegate y ventana abierta; el delegado es quien llega. Errores: KR012, KR030–KR034, KR035 si el torneo no admite autoservicio, más los de create_team (KR020–KR022). docs/SCOPE-V1.md §2.';

-- ---------------------------------------------------------------------------
-- Privilegios
-- ---------------------------------------------------------------------------

revoke all on function public.publish_tournament(uuid) from public, anon;
revoke all on function public.withdraw_tournament(uuid) from public, anon;
revoke all on function public.update_tournament_settings(uuid, public.team_mode, boolean, date) from public, anon;
revoke all on function public.create_invite(uuid, public.invite_kind, public.staff_role, date) from public, anon;
revoke all on function public.revoke_invite(uuid) from public, anon;
revoke all on function public.join_staff_with_token(text) from public, anon;
revoke all on function public.register_team_with_token(text, text, text) from public, anon;

grant execute on function public.publish_tournament(uuid) to authenticated;
grant execute on function public.withdraw_tournament(uuid) to authenticated;
grant execute on function public.update_tournament_settings(uuid, public.team_mode, boolean, date) to authenticated;
grant execute on function public.create_invite(uuid, public.invite_kind, public.staff_role, date) to authenticated;
grant execute on function public.revoke_invite(uuid) to authenticated;
grant execute on function public.join_staff_with_token(text) to authenticated;
grant execute on function public.register_team_with_token(text, text, text) to authenticated;
