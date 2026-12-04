-- Administrador de plataforma: tablas, políticas, RPC y la vista del panel del usuario.
--
-- Normativo: docs/SCOPE-V1.md §9 (capacidades y, explícito, lo que no puede hacer) y
-- docs/ARCHITECTURE.md § Autorización (el rol se escribe solo por RPC security definer y
-- registra en admin_audit_log; las tablas no aceptan escritura directa del cliente).
--
-- Los roles se ejercitan como los ve la Data API: `set local role` + `request.jwt.claims`.

begin;

select plan(66);

-- ---------------------------------------------------------------------------
-- Fixtures: cuatro cuentas y tres torneos
-- ---------------------------------------------------------------------------
--   A  aaaaaaaa  admin@example.test     administrador de plataforma (bootstrap por SQL)
--   B  bbbbbbbb  b@example.test         común, dueño del borrador 'borrador-b'
--   C  cccccccc  c@example.test         común, dueño de 'copa-c' y 'borrador-c'; staff de B
--   D  dddddddd  d@example.test         común, sin torneos: se borra en el test

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'aaaaaaaa-1111-1111-1111-111111111111',
   'authenticated', 'authenticated', 'admin@example.test', '', now(),
   '{"provider":"email","providers":["email"]}', '{"full_name":"Admin Plataforma"}',
   '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z'),
  ('00000000-0000-0000-0000-000000000000', 'bbbbbbbb-2222-2222-2222-222222222222',
   'authenticated', 'authenticated', 'b@example.test', '', now(),
   '{"provider":"email","providers":["email"]}', '{"full_name":"Organizadora B"}',
   '2026-01-02T00:00:00Z', '2026-01-02T00:00:00Z'),
  ('00000000-0000-0000-0000-000000000000', 'cccccccc-3333-3333-3333-333333333333',
   'authenticated', 'authenticated', 'c@example.test', '', now(),
   '{"provider":"email","providers":["email"]}', '{"full_name":"Anotador C"}',
   '2026-01-03T00:00:00Z', '2026-01-03T00:00:00Z'),
  ('00000000-0000-0000-0000-000000000000', 'dddddddd-4444-4444-4444-444444444444',
   'authenticated', 'authenticated', 'd@example.test', '', null,
   '{"provider":"email","providers":["email"]}', '{"full_name":"Cuenta D"}',
   '2026-01-04T00:00:00Z', '2026-01-04T00:00:00Z');

-- Torneos: uno en borrador privado de B, uno publicado de C y un borrador privado de C.
insert into public.tournaments (slug, name, category, format, status, is_public, owner_id) values
  ('borrador-b', 'Borrador de B', 'mixed', 'round_robin', 'draft', false,
   'bbbbbbbb-2222-2222-2222-222222222222'),
  ('copa-c', 'Copa de C', 'women', 'round_robin', 'published', true,
   'cccccccc-3333-3333-3333-333333333333'),
  ('borrador-c', 'Borrador de C', 'men', 'single_elimination', 'draft', false,
   'cccccccc-3333-3333-3333-333333333333');

-- C opera como anotador en el torneo de B; B además tiene fila de staff en su propio torneo
-- (el dueño tiene que ganar sobre su fila de staff y el torneo no se duplica).
insert into public.tournament_staff (tournament_id, profile_id, role)
select id, 'cccccccc-3333-3333-3333-333333333333', 'scorer'
from public.tournaments where slug = 'borrador-b';

insert into public.tournament_staff (tournament_id, profile_id, role)
select id, 'bbbbbbbb-2222-2222-2222-222222222222', 'registrar'
from public.tournaments where slug = 'borrador-b';

-- Bootstrap del primer administrador: se hace por SQL como owner, no por la API.
insert into public.platform_admins (profile_id) values ('aaaaaaaa-1111-1111-1111-111111111111');

-- ---------------------------------------------------------------------------
-- Estructura
-- ---------------------------------------------------------------------------

select has_table('public', 'platform_admins', 'existe public.platform_admins');
select has_table('public', 'admin_audit_log', 'existe public.admin_audit_log');
select has_view('public', 'my_tournaments', 'existe la vista public.my_tournaments');

select is(
  (select relrowsecurity from pg_class where oid = 'public.platform_admins'::regclass),
  true,
  'RLS activo en platform_admins'
);
select is(
  (select relrowsecurity from pg_class where oid = 'public.admin_audit_log'::regclass),
  true,
  'RLS activo en admin_audit_log'
);
select is(
  (select array_to_string(reloptions, ',') from pg_class where oid = 'public.my_tournaments'::regclass),
  'security_invoker=true',
  'my_tournaments es security_invoker'
);

select has_function('app', 'is_platform_admin', 'existe app.is_platform_admin');
select has_function('public', 'unpublish_tournament', array['uuid'], 'existe public.unpublish_tournament');
select has_function('public', 'list_platform_accounts', 'existe public.list_platform_accounts');
select has_function('public', 'grant_platform_admin', array['uuid'], 'existe public.grant_platform_admin');
select has_function('public', 'revoke_platform_admin', array['uuid'], 'existe public.revoke_platform_admin');
select has_function('public', 'delete_platform_account', array['uuid'], 'existe public.delete_platform_account');

-- ---------------------------------------------------------------------------
-- anon: no lee las tablas del administrador, no escribe, no invoca las RPC
-- ---------------------------------------------------------------------------

set local role anon;

select is(
  (select count(*)::int from public.platform_admins),
  0,
  'anon no ve platform_admins'
);
select is(
  (select count(*)::int from public.admin_audit_log),
  0,
  'anon no ve admin_audit_log'
);
select throws_ok(
  $$
    insert into public.platform_admins (profile_id)
    values ('bbbbbbbb-2222-2222-2222-222222222222')
  $$,
  '42501',
  null,
  'anon no puede insertar en platform_admins'
);
select throws_ok(
  $$
    insert into public.admin_audit_log (action, target_kind, target_id)
    values ('grant_platform_admin', 'profile', 'bbbbbbbb-2222-2222-2222-222222222222')
  $$,
  '42501',
  null,
  'anon no puede insertar en admin_audit_log'
);
select throws_ok(
  $$ select public.unpublish_tournament((select id from public.tournaments where slug = 'copa-c')) $$,
  '42501',
  null,
  'anon no puede invocar unpublish_tournament'
);

reset role;

-- ---------------------------------------------------------------------------
-- authenticated sin rol: no es administrador
-- ---------------------------------------------------------------------------

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"bbbbbbbb-2222-2222-2222-222222222222","role":"authenticated"}',
  true
);

select is(app.is_platform_admin(), false, 'B no es administrador de plataforma');
select is(
  (select count(*)::int from public.platform_admins),
  0,
  'un usuario común no ve platform_admins'
);
select is(
  (select count(*)::int from public.admin_audit_log),
  0,
  'un usuario común no ve admin_audit_log'
);
select throws_ok(
  $$
    insert into public.platform_admins (profile_id)
    values ('bbbbbbbb-2222-2222-2222-222222222222')
  $$,
  '42501',
  null,
  'un usuario común no puede otorgarse el rol insertando a mano'
);
select throws_ok(
  $$
    insert into public.admin_audit_log (action, target_kind, target_id)
    values ('grant_platform_admin', 'profile', 'bbbbbbbb-2222-2222-2222-222222222222')
  $$,
  '42501',
  null,
  'un usuario común no puede escribir en admin_audit_log'
);
select is(
  (select count(*)::int from public.tournaments where slug = 'borrador-c'),
  0,
  'un usuario común no ve el borrador privado de otro'
);

select throws_ok(
  $$ select public.unpublish_tournament((select id from public.tournaments where slug = 'copa-c')) $$,
  'KR001',
  'platform_admin_required',
  'un usuario común no puede despublicar un torneo'
);
select throws_ok(
  $$ select * from public.list_platform_accounts() $$,
  'KR001',
  'platform_admin_required',
  'un usuario común no puede listar cuentas'
);
select throws_ok(
  $$ select public.grant_platform_admin('bbbbbbbb-2222-2222-2222-222222222222') $$,
  'KR001',
  'platform_admin_required',
  'un usuario común no puede otorgar el rol'
);
select throws_ok(
  $$ select public.revoke_platform_admin('aaaaaaaa-1111-1111-1111-111111111111') $$,
  'KR001',
  'platform_admin_required',
  'un usuario común no puede quitar el rol'
);
select throws_ok(
  $$ select public.delete_platform_account('dddddddd-4444-4444-4444-444444444444') $$,
  'KR001',
  'platform_admin_required',
  'un usuario común no puede borrar una cuenta'
);

-- ---------------------------------------------------------------------------
-- my_tournaments (antes de las mutaciones del administrador)
-- ---------------------------------------------------------------------------

select is(
  (select my_role from public.my_tournaments where slug = 'borrador-b'),
  'owner',
  'my_tournaments: el dueño se ve como owner aunque tenga fila de staff'
);
select is(
  (select count(*)::int from public.my_tournaments where slug = 'borrador-b'),
  1,
  'my_tournaments: el torneo propio no se duplica por la fila de staff'
);
select is(
  (select count(*)::int from public.my_tournaments),
  1,
  'my_tournaments: B solo ve su torneo'
);

reset role;
select set_config('request.jwt.claims', '', true);
set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"cccccccc-3333-3333-3333-333333333333","role":"authenticated"}',
  true
);

select is(
  (select my_role from public.my_tournaments where slug = 'borrador-b'),
  'scorer',
  'my_tournaments: el staff ajeno se ve con su staff_role'
);
select is(
  (select my_role from public.my_tournaments where slug = 'copa-c'),
  'owner',
  'my_tournaments: el dueño ve owner'
);
select is(
  (select count(*)::int from public.my_tournaments),
  3,
  'my_tournaments: C ve los dos torneos que organiza y el que opera'
);
select is(
  (select count(*)::int from public.my_tournaments where slug = 'copa-c' or slug = 'borrador-c'),
  2,
  'my_tournaments: no devuelve torneos ajenos'
);

-- ---------------------------------------------------------------------------
-- Administrador de plataforma
-- ---------------------------------------------------------------------------

reset role;
select set_config('request.jwt.claims', '', true);
set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"aaaaaaaa-1111-1111-1111-111111111111","role":"authenticated"}',
  true
);

select is(app.is_platform_admin(), true, 'A es administrador de plataforma');

select is(
  (select count(*)::int from public.platform_admins),
  1,
  'el administrador ve la tabla de administradores'
);

select is(
  (select count(*)::int from public.tournaments where slug = 'borrador-c'),
  1,
  'el administrador ve el borrador privado ajeno'
);
select is(
  (select count(*)::int from public.tournaments),
  3,
  'el administrador ve todos los torneos'
);

select is(
  (select count(*)::int from public.list_platform_accounts()),
  4,
  'list_platform_accounts devuelve todas las cuentas'
);
select is(
  (select tournaments_owned from public.list_platform_accounts()
    where id = 'bbbbbbbb-2222-2222-2222-222222222222'),
  1::bigint,
  'list_platform_accounts cuenta los torneos propios'
);
select is(
  (select is_platform_admin from public.list_platform_accounts()
    where id = 'aaaaaaaa-1111-1111-1111-111111111111'),
  true,
  'list_platform_accounts marca al administrador'
);
select is(
  (select email from public.list_platform_accounts()
    where id = 'dddddddd-4444-4444-4444-444444444444'),
  'd@example.test',
  'list_platform_accounts expone el email de la cuenta'
);
select is(
  (select email_confirmed_at from public.list_platform_accounts()
    where id = 'dddddddd-4444-4444-4444-444444444444'),
  null,
  'list_platform_accounts informa el estado de confirmación'
);

select is(
  (select count(*)::int from public.my_tournaments),
  3,
  'my_tournaments: el administrador tiene todos los torneos en su panel'
);

-- Despublicar: pasa a borrador y no decide la visibilidad por el organizador.
select lives_ok(
  $$ select public.unpublish_tournament((select id from public.tournaments where slug = 'copa-c')) $$,
  'el administrador despublica un torneo ajeno'
);
select is(
  (select status::text || '/' || is_public::text from public.tournaments where slug = 'copa-c'),
  'draft/true',
  'el torneo despublicado queda draft y conserva la visibilidad elegida'
);
select is(
  (select count(*)::int from public.admin_audit_log
    where action = 'unpublish_tournament'
      and actor_id = 'aaaaaaaa-1111-1111-1111-111111111111'
      and target_id = (select id from public.tournaments where slug = 'copa-c')),
  1,
  'despublicar deja auditoría con el actor y el torneo correctos'
);

-- Otorgar y quitar el rol.
select lives_ok(
  $$ select public.grant_platform_admin('dddddddd-4444-4444-4444-444444444444') $$,
  'el administrador otorga el rol a una cuenta común'
);
select is(
  (select granted_by from public.platform_admins
    where profile_id = 'dddddddd-4444-4444-4444-444444444444'),
  'aaaaaaaa-1111-1111-1111-111111111111'::uuid,
  'platform_admins registra quién otorgó el rol'
);
select lives_ok(
  $$ select public.grant_platform_admin('dddddddd-4444-4444-4444-444444444444') $$,
  'otorgar el rol dos veces no rompe'
);
select is(
  (select count(*)::int from public.platform_admins
    where profile_id = 'dddddddd-4444-4444-4444-444444444444'),
  1,
  'otorgar el rol es idempotente'
);
select throws_ok(
  $$ select public.revoke_platform_admin('aaaaaaaa-1111-1111-1111-111111111111') $$,
  'KR002',
  'self_revoke_not_allowed',
  'el administrador no puede quitarse el rol a sí mismo'
);
select lives_ok(
  $$ select public.revoke_platform_admin('dddddddd-4444-4444-4444-444444444444') $$,
  'el administrador quita el rol a otra persona'
);
select is(
  (select count(*)::int from public.platform_admins
    where profile_id = 'dddddddd-4444-4444-4444-444444444444'),
  0,
  'quitar el rol lo borra de platform_admins'
);
select is(
  (select count(*)::int from public.admin_audit_log
    where action = 'grant_platform_admin'
      and target_id = 'dddddddd-4444-4444-4444-444444444444'
      and actor_id = 'aaaaaaaa-1111-1111-1111-111111111111'),
  2,
  'otorgar deja auditoría por cada llamada'
);
select is(
  (select count(*)::int from public.admin_audit_log
    where action = 'revoke_platform_admin'
      and target_id = 'dddddddd-4444-4444-4444-444444444444'
      and actor_id = 'aaaaaaaa-1111-1111-1111-111111111111'),
  1,
  'quitar el rol deja auditoría con el actor correcto'
);

-- Borrar cuentas: límites primero.
select throws_ok(
  $$ select public.delete_platform_account('aaaaaaaa-1111-1111-1111-111111111111') $$,
  'KR003',
  'self_delete_not_allowed',
  'el administrador no puede borrar su propia cuenta'
);
select lives_ok(
  $$ select public.grant_platform_admin('cccccccc-3333-3333-3333-333333333333') $$,
  'se otorga el rol a C para probar el límite de borrado'
);
select throws_ok(
  $$ select public.delete_platform_account('cccccccc-3333-3333-3333-333333333333') $$,
  'KR004',
  null,
  'no se puede borrar a otro administrador de plataforma'
);
select lives_ok(
  $$ select public.revoke_platform_admin('cccccccc-3333-3333-3333-333333333333') $$,
  'se le quita el rol a C'
);
select throws_ok(
  $$ select public.delete_platform_account('bbbbbbbb-2222-2222-2222-222222222222') $$,
  'KR006',
  null,
  'no se borra una cuenta que organiza torneos'
);

select lives_ok(
  $$ select public.delete_platform_account('dddddddd-4444-4444-4444-444444444444') $$,
  'el administrador borra una cuenta común sin torneos'
);
select is(
  (select count(*)::int from public.profiles
    where id = 'dddddddd-4444-4444-4444-444444444444'),
  0,
  'el perfil de la cuenta borrada desaparece'
);
reset role;
select set_config('request.jwt.claims', '', true);

select is(
  (select count(*)::int from auth.users
    where id = 'dddddddd-4444-4444-4444-444444444444'),
  0,
  'la cuenta desaparece de auth.users'
);

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"aaaaaaaa-1111-1111-1111-111111111111","role":"authenticated"}',
  true
);

select is(
  (select detail ->> 'email' from public.admin_audit_log
    where action = 'delete_platform_account'
      and target_id = 'dddddddd-4444-4444-4444-444444444444'
      and actor_id = 'aaaaaaaa-1111-1111-1111-111111111111'),
  'd@example.test',
  'la auditoría del borrado sobrevive con la identidad de la cuenta'
);

select * from finish();
rollback;
