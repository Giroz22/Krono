-- Roles acumulables dentro del torneo: jugador, capitanías y staff.
--
-- Pedido del usuario (5/12): una persona puede tener varios roles a la vez y cada uno abre solo lo
-- suyo. El mínimo es jugador; los roles de staff exigen cuenta vinculada y los reparte el dueño o
-- la administración de plataforma.
--
-- Normativo: docs/SCOPE-V1.md §1 y §10.
--
-- Lo que se prueba: el rol de jugador y el staff conviven, una persona acumula roles de staff, el
-- staff puro no lleva equipo ni gorro, sin cuenta no hay staff, no se queda sin roles, el staff
-- admin no reparte permisos, el torneo cerrado rechaza, el rol mostrado es el más alto y la baja
-- del torneo se lleva los roles.

begin;

select plan(25);

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000','a5000000-0000-4000-8000-000000000001','authenticated','authenticated','duena-roles@example.test','',now(),'{"provider":"email","providers":["email"]}','{"full_name":"Dueña"}',now(),now()),
  ('00000000-0000-0000-0000-000000000000','b5000000-0000-4000-8000-000000000002','authenticated','authenticated','plataforma-roles@example.test','',now(),'{"provider":"email","providers":["email"]}','{"full_name":"Plataforma"}',now(),now()),
  ('00000000-0000-0000-0000-000000000000','c5000000-0000-4000-8000-000000000003','authenticated','authenticated','staff-admin-roles@example.test','',now(),'{"provider":"email","providers":["email"]}','{"full_name":"Staff admin"}',now(),now()),
  ('00000000-0000-0000-0000-000000000000','d5000000-0000-4000-8000-000000000004','authenticated','authenticated','jugadora-roles@example.test','',now(),'{"provider":"email","providers":["email"]}','{"full_name":"Jugadora"}',now(),now());

insert into public.platform_admins (profile_id, granted_by)
values ('b5000000-0000-4000-8000-000000000002', null);

insert into public.tournaments (id, slug, name, category, format, status, is_public, owner_id)
values
  ('11111111-7777-4777-8777-777777777777','roles','Roles del torneo','mixed','round_robin','published',true,'a5000000-0000-4000-8000-000000000001'),
  ('66666666-7777-4777-8777-777777777777','roles-cerrado','Roles cerrado','mixed','round_robin','finished',true,'a5000000-0000-4000-8000-000000000001');

insert into public.teams (id, tournament_id, name)
values ('77777777-7777-4777-8777-777777777771','11111111-7777-4777-8777-777777777777','Tiburones');

insert into public.players (
  id, tournament_id, team_id, first_name, cap_number, category, user_id, is_captain, is_participant
) values
  ('e5000000-0000-4000-8000-000000000001','11111111-7777-4777-8777-777777777777','77777777-7777-4777-8777-777777777771','Beto',4,'Elite Masculina','d5000000-0000-4000-8000-000000000004',false,true),
  ('e5000000-0000-4000-8000-000000000002','11111111-7777-4777-8777-777777777777',null,'Carla',null,'Elite Femenina',null,false,true),
  ('e5000000-0000-4000-8000-000000000003','11111111-7777-4777-8777-777777777777',null,'Sofía',null,'Elite Femenina','c5000000-0000-4000-8000-000000000003',false,true),
  ('e5000000-0000-4000-8000-000000000004','66666666-7777-4777-8777-777777777777',null,'Eva',null,'Elite Femenina',null,false,true);

-- Sofía ya administra el torneo y además está cargada como jugadora.
insert into public.tournament_staff (tournament_id, profile_id, role) values
  ('11111111-7777-4777-8777-777777777777','c5000000-0000-4000-8000-000000000003','admin'),
  ('11111111-7777-4777-8777-777777777777','c5000000-0000-4000-8000-000000000003','scorer');

-- ---------------------------------------------------------------------------
-- El dueño reparte roles
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"a5000000-0000-4000-8000-000000000001","role":"authenticated"}',true);

select lives_ok(
  $$ select public.set_player_staff_roles('e5000000-0000-4000-8000-000000000001', array['scorer']::public.staff_role[]) $$,
  'el dueño le suma un rol de staff a una jugadora'
);

select is(
  (select count(*)::int from public.tournament_staff
   where tournament_id = '11111111-7777-4777-8777-777777777777'
     and profile_id = 'd5000000-0000-4000-8000-000000000004'),
  1,
  'la persona conserva su rol de jugador y suma el de staff'
);

select is(
  (select is_participant from public.players where id = 'e5000000-0000-4000-8000-000000000001'),
  true,
  'asignar staff no le quita el rol de jugador'
);

select lives_ok(
  $$ select public.set_player_staff_roles('e5000000-0000-4000-8000-000000000001', array['scorer','registrar']::public.staff_role[]) $$,
  'el dueño suma un segundo rol de staff'
);

select is(
  (select count(*)::int from public.tournament_staff
   where tournament_id = '11111111-7777-4777-8777-777777777777'
     and profile_id = 'd5000000-0000-4000-8000-000000000004'),
  2,
  'una persona puede ser anotadora y registradora a la vez'
);

select lives_ok(
  $$ select public.set_player_staff_roles('e5000000-0000-4000-8000-000000000001', array['admin']::public.staff_role[]) $$,
  'el dueño reemplaza los roles de staff por administración'
);

select is(
  (select string_agg(role::text, ',' order by role) from public.tournament_staff
   where tournament_id = '11111111-7777-4777-8777-777777777777'
     and profile_id = 'd5000000-0000-4000-8000-000000000004'),
  'admin',
  'quedó un solo rol de staff, el nuevo'
);

select throws_ok(
  $$ select public.set_player_staff_roles('e5000000-0000-4000-8000-000000000002', array['scorer']::public.staff_role[]) $$,
  'KR101',
  null,
  'sin cuenta vinculada no se puede dar un rol de staff'
);

-- ---------------------------------------------------------------------------
-- Staff puro: sin equipo, gorro ni capitanía
-- ---------------------------------------------------------------------------
select lives_ok(
  $$ select public.update_player('e5000000-0000-4000-8000-000000000001', null, 'Beto', '', null, 'Elite Masculina', false, false, 'enabled', false) $$,
  'el dueño le quita el rol de jugador y con él el equipo y el gorro'
);

select is(
  (select team_id is null and cap_number is null and not is_participant
   from public.players where id = 'e5000000-0000-4000-8000-000000000001'),
  true,
  'el staff puro queda sin equipo, sin gorro y fuera del plantel'
);

select throws_ok(
  $$ select public.update_player('e5000000-0000-4000-8000-000000000001', '77777777-7777-4777-8777-777777777771', 'Beto', '', 4, 'Elite Masculina', false, false, 'enabled', false) $$,
  'KR103',
  null,
  'un staff puro no puede tener equipo'
);

select throws_ok(
  $$ select public.set_player_staff_roles('e5000000-0000-4000-8000-000000000001', array[]::public.staff_role[]) $$,
  'KR102',
  null,
  'un staff puro no puede quedarse sin roles'
);

select lives_ok(
  $$ select public.set_player_staff_roles('e5000000-0000-4000-8000-000000000001', array['scorer']::public.staff_role[]) $$,
  'un staff puro puede tener un rol de staff'
);

select lives_ok(
  $$ select public.update_player('e5000000-0000-4000-8000-000000000001', null, 'Beto', '', null, 'Elite Masculina', false, false, 'enabled', true) $$,
  'el dueño le devuelve el rol de jugador'
);

select lives_ok(
  $$ select public.set_player_staff_roles('e5000000-0000-4000-8000-000000000001', array[]::public.staff_role[]) $$,
  'un jugador puede quedarse sin roles de staff'
);

select is(
  (select count(*)::int from public.tournament_staff
   where tournament_id = '11111111-7777-4777-8777-777777777777'
     and profile_id = 'd5000000-0000-4000-8000-000000000004'),
  0,
  'quitar los roles de staff borra sus filas'
);

-- ---------------------------------------------------------------------------
-- El staff admin no reparte permisos; la administración de plataforma sí
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims','{"sub":"c5000000-0000-4000-8000-000000000003","role":"authenticated"}',true);

select throws_ok(
  $$ select public.set_player_staff_roles('e5000000-0000-4000-8000-000000000001', array['scorer']::public.staff_role[]) $$,
  'KR100',
  null,
  'el staff admin no puede dar roles de staff'
);

select throws_ok(
  $$ select public.update_player('e5000000-0000-4000-8000-000000000003', null, 'Sofía', '', null, 'Elite Femenina', false, false, 'enabled', false) $$,
  'KR100',
  null,
  'el staff admin tampoco le quita el rol de jugador por la puerta del plantel'
);

select is(
  (select my_role from public.my_tournaments where id = '11111111-7777-4777-8777-777777777777'),
  'admin',
  'con administración y anotador, el panel muestra el rol más alto'
);

select set_config('request.jwt.claims','{"sub":"b5000000-0000-4000-8000-000000000002","role":"authenticated"}',true);

select lives_ok(
  $$ select public.set_player_staff_roles('e5000000-0000-4000-8000-000000000001', array['registrar']::public.staff_role[]) $$,
  'la administración de plataforma reparte roles en cualquier torneo'
);

select lives_ok(
  $$ select public.update_player('e5000000-0000-4000-8000-000000000001', null, 'Beto', '', null, 'Elite Masculina', false, false, 'enabled', false) $$,
  'la administración de plataforma también le quita el rol de jugador a un torneo ajeno'
);

select is(
  (select is_participant from public.players where id = 'e5000000-0000-4000-8000-000000000001'),
  false,
  'la participación quedó guardada aunque el torneo sea de otra persona'
);

-- ---------------------------------------------------------------------------
-- Torneo cerrado y baja del torneo
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims','{"sub":"a5000000-0000-4000-8000-000000000001","role":"authenticated"}',true);

select throws_ok(
  $$ select public.set_player_staff_roles('e5000000-0000-4000-8000-000000000004', array['scorer']::public.staff_role[]) $$,
  'KR098',
  null,
  'un torneo terminado no cambia roles'
);

select lives_ok(
  $$ select public.delete_player('e5000000-0000-4000-8000-000000000001') $$,
  'el dueño da de baja a la persona del torneo'
);

select is(
  (select count(*)::int from public.tournament_staff
   where tournament_id = '11111111-7777-4777-8777-777777777777'
     and profile_id = 'd5000000-0000-4000-8000-000000000004'),
  0,
  'la baja del torneo se lleva sus roles de staff'
);

select * from finish();
rollback;
