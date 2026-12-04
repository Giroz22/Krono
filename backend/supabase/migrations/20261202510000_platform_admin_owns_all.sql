-- Krono · el administrador de plataforma administra cualquier torneo y cualquier perfil
--
-- Pedido del usuario (4/12): un administrador de plataforma tiene que poder hacer con los torneos
-- **lo mismo que su dueño** —datos, equipos, planteles, fixture, mesa, staff, imágenes— y con las
-- cuentas lo mismo que la propia persona —nombre visible, idioma, foto y banner—.
--
-- Normativo:
--   * docs/SCOPE-V1.md §9 — el administrador de plataforma vive en `platform_admins` y todas sus
--     facultades pasan por RLS o RPC `security definer`; esconder el panel no cuenta.
--   * docs/ARCHITECTURE.md § Autorización — la regla vive en `app` y se repite en la política,
--     nunca en el cliente.
--
-- Decisión: **la facultad entra una sola vez, en `app.can_manage_tournament`**, que ya es la
-- puerta de todo el torneo (equipos, planteles, fixture, mesa, invitaciones, imágenes y las
-- políticas de lectura). Lo que se apoya en "dueño" y no en esa función —borrar el torneo,
-- administrar el staff, editar el perfil ajeno— suma la misma condición en su propia política.
-- `app.is_platform_admin()` ya existía y sigue siendo la única fuente de la regla.
--
-- Lo que **no** cambia: la auditoría del panel de plataforma sigue registrando sólo las acciones de
-- ese panel (`admin_audit_log`). Editar un torneo como dueño no deja fila propia; se sabe quién
-- fue por `updated_at` de la fila y por el historial de la base.

-- ---------------------------------------------------------------------------
-- 1. La puerta de todos los torneos
-- ---------------------------------------------------------------------------

create or replace function app.can_manage_tournament(p_tournament uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select app.is_platform_admin()
      or app.is_tournament_owner(p_tournament)
      or app.has_tournament_role(p_tournament, array['admin']::public.staff_role[]);
$$;

comment on function app.can_manage_tournament(uuid) is
  'Quién administra el torneo: su dueño, el staff con rol admin o un administrador de plataforma. Puerta de equipos, planteles, fixture, mesa, invitaciones e imágenes. docs/SCOPE-V1.md §9.';

-- ---------------------------------------------------------------------------
-- 2. Lo que se apoyaba en "dueño" y no en la función
-- ---------------------------------------------------------------------------

drop policy if exists tournaments_delete_owner on public.tournaments;
create policy tournaments_delete_owner on public.tournaments
  for delete to authenticated
  using (owner_id = auth.uid() or app.is_platform_admin());

drop policy if exists tournament_staff_insert_owner on public.tournament_staff;
create policy tournament_staff_insert_owner on public.tournament_staff
  for insert to authenticated
  with check (app.is_tournament_owner(tournament_id) or app.is_platform_admin());

drop policy if exists tournament_staff_delete_owner on public.tournament_staff;
create policy tournament_staff_delete_owner on public.tournament_staff
  for delete to authenticated
  using (app.is_tournament_owner(tournament_id) or app.is_platform_admin());

-- El perfil ajeno: el administrador de plataforma edita nombre, idioma, foto y banner como la
-- propia persona. El resto de la fila no cambia de dueño: el `with check` sigue pidiendo la fila.
drop policy if exists profiles_update_self on public.profiles;
create policy profiles_update_self on public.profiles
  for update to authenticated
  using (id = auth.uid() or app.is_platform_admin())
  with check (id = auth.uid() or app.is_platform_admin());

-- ---------------------------------------------------------------------------
-- 3. Todos los torneos en el panel del administrador
-- ---------------------------------------------------------------------------
-- El panel lista desde `my_tournaments`; sin esta rama, un administrador podría editar cualquier
-- torneo por URL pero no lo vería en su lista. Su rol se dice «platform_admin»: no es el dueño ni
-- el staff de ese torneo, y la interfaz lo nombra así.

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
    when exists (
      select 1
      from public.tournament_staff s
      where s.tournament_id = t.id
        and s.profile_id = auth.uid()
    ) then (
      select s.role::text
      from public.tournament_staff s
      where s.tournament_id = t.id
        and s.profile_id = auth.uid()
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
    when app.is_platform_admin() then 'platform_admin'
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
  t.banner_path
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
  'Torneos donde la persona organiza, trabaja como staff, participa o —si es administradora de plataforma— todos, con su rol. Alimenta la lista de Torneos del panel. docs/SCOPE-V1.md §9 y §10.';

revoke all on public.my_tournaments from anon;
grant select on public.my_tournaments to authenticated;
