-- Datos sintéticos para desarrollo local (`pnpm db:demo`).
--
-- **Todo lo de este archivo es inventado**: cuentas, torneos, equipos y links sirven para mirar la
-- plataforma con datos de forma y no se usan en producción. Se aplica a mano sobre el stack local;
-- la nube no los recibe. Requiere un `pnpm db:reset` reciente, porque los tests pgTAP esperan una
-- base limpia.
--
-- Cuentas (contraseña para todas: `krono-demo-2027`). Hay una por rol, para poder entrar y salir
-- de cada permiso sin tocar datos a mano:
--   nora@krono.test     Nora Almeida    administradora de plataforma (no juega ni organiza)
--   ana@krono.test      Ana Gómez       dueña de los tres torneos (y capitana de Tiburones)
--   emilio@krono.test   Emilio Duarte   staff `admin` de la Copa Primavera (no juega)
--   bruno@krono.test    Bruno Sosa      staff `anotador` de la Copa Primavera y capitán de Delfines
--   rita@krono.test     Rita Sequeira   staff `registrador` de la Copa Primavera (no juega)
--   carla@krono.test    Carla Méndez    delegada de Tiburones y vicecapitana
--   nadia@krono.test    Nadia Vidal     capitana de Barracudas, sin rol de staff
--   lucia@krono.test    Lucía Paz       vicecapitana de Delfines, sin rol de staff
--   diego@krono.test    Diego Ferreyra  jugador de Tiburones: no administra nada
--
-- Links de ejemplo (fijos para poder abrirlos a mano):
--   staff        /invitacion/11111111111111111111111111111111  (Copa Primavera, registrador)
--   inscripción  /invitacion/22222222222222222222222222222222  (Copa Primavera, equipo)
--
-- Es idempotente: se puede volver a correr sin duplicar.

-- ---------------------------------------------------------------------------
-- Cuentas
-- ---------------------------------------------------------------------------

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'a0000000-0000-4000-8000-000000000001',
   'authenticated', 'authenticated', 'ana@krono.test',
   extensions.crypt('krono-demo-2027', extensions.gen_salt('bf')), now(),
   '{"provider":"email","providers":["email"]}', '{"full_name":"Ana Gómez"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'a0000000-0000-4000-8000-000000000002',
   'authenticated', 'authenticated', 'bruno@krono.test',
   extensions.crypt('krono-demo-2027', extensions.gen_salt('bf')), now(),
   '{"provider":"email","providers":["email"]}', '{"full_name":"Bruno Sosa"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'a0000000-0000-4000-8000-000000000003',
   'authenticated', 'authenticated', 'carla@krono.test',
   extensions.crypt('krono-demo-2027', extensions.gen_salt('bf')), now(),
   '{"provider":"email","providers":["email"]}', '{"full_name":"Carla Méndez"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'a0000000-0000-4000-8000-000000000004',
   'authenticated', 'authenticated', 'diego@krono.test',
   extensions.crypt('krono-demo-2027', extensions.gen_salt('bf')), now(),
   '{"provider":"email","providers":["email"]}', '{"full_name":"Diego Ferreyra"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'a0000000-0000-4000-8000-000000000005',
   'authenticated', 'authenticated', 'nora@krono.test',
   extensions.crypt('krono-demo-2027', extensions.gen_salt('bf')), now(),
   '{"provider":"email","providers":["email"]}', '{"full_name":"Nora Almeida"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'a0000000-0000-4000-8000-000000000006',
   'authenticated', 'authenticated', 'emilio@krono.test',
   extensions.crypt('krono-demo-2027', extensions.gen_salt('bf')), now(),
   '{"provider":"email","providers":["email"]}', '{"full_name":"Emilio Duarte"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'a0000000-0000-4000-8000-000000000007',
   'authenticated', 'authenticated', 'rita@krono.test',
   extensions.crypt('krono-demo-2027', extensions.gen_salt('bf')), now(),
   '{"provider":"email","providers":["email"]}', '{"full_name":"Rita Sequeira"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'a0000000-0000-4000-8000-000000000008',
   'authenticated', 'authenticated', 'nadia@krono.test',
   extensions.crypt('krono-demo-2027', extensions.gen_salt('bf')), now(),
   '{"provider":"email","providers":["email"]}', '{"full_name":"Nadia Vidal"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'a0000000-0000-4000-8000-000000000009',
   'authenticated', 'authenticated', 'lucia@krono.test',
   extensions.crypt('krono-demo-2027', extensions.gen_salt('bf')), now(),
   '{"provider":"email","providers":["email"]}', '{"full_name":"Lucía Paz"}', now(), now())
on conflict (id) do nothing;

-- GoTrue lee los tokens como texto no nulo: si quedan en NULL, el login falla con un 500 aunque la
-- clave sea correcta. Se normalizan a cadena vacía, como hace el propio servicio al crear cuentas.
update auth.users u
   set confirmation_token = coalesce(u.confirmation_token, ''),
       recovery_token = coalesce(u.recovery_token, ''),
       email_change = coalesce(u.email_change, ''),
       email_change_token_new = coalesce(u.email_change_token_new, ''),
       email_change_token_current = coalesce(u.email_change_token_current, ''),
       phone_change = coalesce(u.phone_change, ''),
       phone_change_token = coalesce(u.phone_change_token, ''),
       reauthentication_token = coalesce(u.reauthentication_token, '')
 where u.email like '%@krono.test';

-- Identidad de proveedor: sin esta fila GoTrue no puede resolver el login por contraseña, aunque
-- el usuario exista y la clave sea correcta.
-- `email` es columna generada a partir de `identity_data`: no se inserta.
insert into auth.identities (id, user_id, provider_id, identity_data, provider, created_at, updated_at)
select
  gen_random_uuid(),
  u.id,
  u.id::text,
  jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true),
  'email',
  now(),
  now()
from auth.users u
where u.email like '%@krono.test'
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- Torneos
-- ---------------------------------------------------------------------------

insert into public.tournaments (
  id, slug, name, category, format, status, is_public, owner_id, venue,
  starts_on, ends_on, published_at, team_mode, registration_open, registration_closes_on
) values
  ('c0000000-0000-4000-8000-000000000001', 'copa-primavera-2027', 'Copa Primavera 2027',
   'mixed', 'groups_playoff', 'published', true, 'a0000000-0000-4000-8000-000000000001',
   'Pileta del Club Náutico', '2027-03-14', '2027-03-15', '2027-01-20T12:00:00Z',
   'delegate', true, '2027-03-10'),
  ('c0000000-0000-4000-8000-000000000002', 'copa-de-otono-2027', 'Copa de Otoño 2027',
   'women', 'round_robin', 'draft', false, 'a0000000-0000-4000-8000-000000000001',
   'Pileta Municipal', '2027-04-10', '2027-04-11', null,
   'organizer', false, null),
  ('c0000000-0000-4000-8000-000000000003', 'master-del-rio-2027', 'Máster del Río 2027',
   'master', 'single_elimination', 'published', true, 'a0000000-0000-4000-8000-000000000001',
   'Estadio del Río', '2027-05-22', '2027-05-22', '2027-02-01T12:00:00Z',
   'organizer', false, null)
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- Canchas y días de juego
-- ---------------------------------------------------------------------------
-- La Copa Primavera tiene dos piletas: la programación reparte los cruces en paralelo. El Máster
-- del Río juega en una sola. La Copa de Otoño está en borrador y no se programa.

insert into public.tournament_courts (tournament_id, name, position) values
  ('c0000000-0000-4000-8000-000000000001', 'Piscina 1', 1),
  ('c0000000-0000-4000-8000-000000000001', 'Piscina 2', 2),
  ('c0000000-0000-4000-8000-000000000003', 'Piscina única', 1)
on conflict (tournament_id, name) do nothing;

insert into public.tournament_days (tournament_id, day, starts_at, ends_at) values
  ('c0000000-0000-4000-8000-000000000001', '2027-03-14', '09:00', '18:00'),
  ('c0000000-0000-4000-8000-000000000001', '2027-03-15', '09:00', '16:00'),
  ('c0000000-0000-4000-8000-000000000003', '2027-05-22', '09:00', '18:00')
on conflict (tournament_id, day) do nothing;

-- ---------------------------------------------------------------------------
-- Equipos
-- ---------------------------------------------------------------------------

insert into public.teams (id, tournament_id, name, delegate_id, created_by) values
  -- Copa Primavera 2027 (ocho equipos)
    ('d0000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000001',
   'Tiburones', 'a0000000-0000-4000-8000-000000000003',
   'a0000000-0000-4000-8000-000000000001'),
    ('d0000000-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-000000000001',
   'Delfines', null,
   'a0000000-0000-4000-8000-000000000001'),
    ('d0000000-0000-4000-8000-000000000003', 'c0000000-0000-4000-8000-000000000001',
   'Orcas', null,
   'a0000000-0000-4000-8000-000000000001'),
    ('d0000000-0000-4000-8000-000000000004', 'c0000000-0000-4000-8000-000000000001',
   'Mantarrayas', null,
   'a0000000-0000-4000-8000-000000000001'),
    ('d0000000-0000-4000-8000-000000000005', 'c0000000-0000-4000-8000-000000000001',
   'Barracudas', null,
   'a0000000-0000-4000-8000-000000000001'),
    ('d0000000-0000-4000-8000-000000000006', 'c0000000-0000-4000-8000-000000000001',
   'Pulpos', null,
   'a0000000-0000-4000-8000-000000000001'),
    ('d0000000-0000-4000-8000-000000000007', 'c0000000-0000-4000-8000-000000000001',
   'Sirenas', null,
   'a0000000-0000-4000-8000-000000000001'),
    ('d0000000-0000-4000-8000-000000000008', 'c0000000-0000-4000-8000-000000000001',
   'Focas', null,
   'a0000000-0000-4000-8000-000000000001'),
  -- Copa de Otoño 2027 (borrador)
    ('d0000000-0000-4000-8000-000000000011', 'c0000000-0000-4000-8000-000000000002',
   'Amazonas', null,
   'a0000000-0000-4000-8000-000000000001'),
    ('d0000000-0000-4000-8000-000000000012', 'c0000000-0000-4000-8000-000000000002',
   'Nereidas', null,
   'a0000000-0000-4000-8000-000000000001'),
    ('d0000000-0000-4000-8000-000000000013', 'c0000000-0000-4000-8000-000000000002',
   'Ondinas', null,
   'a0000000-0000-4000-8000-000000000001'),
  -- Máster del Río 2027 (eliminación directa)
    ('d0000000-0000-4000-8000-000000000021', 'c0000000-0000-4000-8000-000000000003',
   'Veteranos del Puerto', null,
   'a0000000-0000-4000-8000-000000000001'),
    ('d0000000-0000-4000-8000-000000000022', 'c0000000-0000-4000-8000-000000000003',
   'Tiburones Máster', null,
   'a0000000-0000-4000-8000-000000000001'),
    ('d0000000-0000-4000-8000-000000000023', 'c0000000-0000-4000-8000-000000000003',
   'Río Grande', null,
   'a0000000-0000-4000-8000-000000000001'),
    ('d0000000-0000-4000-8000-000000000024', 'c0000000-0000-4000-8000-000000000003',
   'La Barra', null,
   'a0000000-0000-4000-8000-000000000001')
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- Deportistas (plantel de algunos equipos de la Copa Primavera)
-- ---------------------------------------------------------------------------

insert into public.players (
  id, tournament_id, team_id, first_name, last_name, cap_number,
  is_captain, is_vice_captain, status
) values
  ('f0000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000001',
   'd0000000-0000-4000-8000-000000000001', 'Ana', 'Gómez', 7, true, false, 'enabled'),
  ('f0000000-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-000000000001',
   'd0000000-0000-4000-8000-000000000001', 'Carla', 'Méndez', 9, false, true, 'enabled'),
  ('f0000000-0000-4000-8000-000000000003', 'c0000000-0000-4000-8000-000000000001',
   'd0000000-0000-4000-8000-000000000001', 'Diego', 'Ferreyra', 11, false, false, 'suspended'),
  ('f0000000-0000-4000-8000-000000000004', 'c0000000-0000-4000-8000-000000000001',
   'd0000000-0000-4000-8000-000000000002', 'Bruno', 'Sosa', 4, true, false, 'enabled'),
  ('f0000000-0000-4000-8000-000000000005', 'c0000000-0000-4000-8000-000000000001',
   'd0000000-0000-4000-8000-000000000002', 'Lucía', 'Paz', 6, false, true, 'enabled'),
  ('f0000000-0000-4000-8000-000000000006', 'c0000000-0000-4000-8000-000000000001',
   'd0000000-0000-4000-8000-000000000003', 'Martín', 'Ríos', 3, true, false, 'enabled'),
  ('f0000000-0000-4000-8000-000000000007', 'c0000000-0000-4000-8000-000000000001',
   'd0000000-0000-4000-8000-000000000003', 'Sofía', 'Correa', 8, false, false, 'enabled'),
  ('f0000000-0000-4000-8000-000000000008', 'c0000000-0000-4000-8000-000000000001',
   'd0000000-0000-4000-8000-000000000005', 'Nadia', 'Vidal', 5, true, false, 'enabled'),
  ('f0000000-0000-4000-8000-000000000009', 'c0000000-0000-4000-8000-000000000001',
   'd0000000-0000-4000-8000-000000000005', 'Tomás', 'Aguirre', 10, false, false, 'enabled'),
  ('f0000000-0000-4000-8000-000000000010', 'c0000000-0000-4000-8000-000000000001',
   'd0000000-0000-4000-8000-000000000007', 'Inés', 'Bermúdez', 2, true, false, 'enabled'),
  ('f0000000-0000-4000-8000-000000000011', 'c0000000-0000-4000-8000-000000000001',
   'd0000000-0000-4000-8000-000000000007', 'Julián', 'Ortiz', 12, false, true, 'enabled')
on conflict (id) do nothing;

-- Apodos de torneo: el nombre del plantel es el del acta; el apodo es el de la pileta.
update public.players p
   set nickname = v.nickname
  from (values
    ('f0000000-0000-4000-8000-000000000002'::uuid, 'Carla M.'),
    ('f0000000-0000-4000-8000-000000000003'::uuid, 'Dieguito'),
    ('f0000000-0000-4000-8000-000000000004'::uuid, 'Bruno'),
    ('f0000000-0000-4000-8000-000000000005'::uuid, 'Lu'),
    ('f0000000-0000-4000-8000-000000000008'::uuid, 'Nadi')
  ) as v(player_id, nickname)
 where p.id = v.player_id
   and p.nickname is distinct from v.nickname;

-- Seis de esos deportistas son, además, las cuentas del demo: así la ficha del plantel puede
-- llevar a la página de la persona (`/panel/personas/$id`) y se puede ver el camino completo. Va
-- como `update` y no dentro del `insert` para que también alcance a un stack que ya tenía el demo
-- cargado: `on conflict do nothing` no toca las filas que ya existen.
update public.players p
   set user_id = u.id
  from (values
    ('f0000000-0000-4000-8000-000000000001'::uuid, 'a0000000-0000-4000-8000-000000000001'::uuid),
    ('f0000000-0000-4000-8000-000000000002'::uuid, 'a0000000-0000-4000-8000-000000000003'::uuid),
    ('f0000000-0000-4000-8000-000000000003'::uuid, 'a0000000-0000-4000-8000-000000000004'::uuid),
    ('f0000000-0000-4000-8000-000000000004'::uuid, 'a0000000-0000-4000-8000-000000000002'::uuid),
    ('f0000000-0000-4000-8000-000000000005'::uuid, 'a0000000-0000-4000-8000-000000000009'::uuid),
    ('f0000000-0000-4000-8000-000000000008'::uuid, 'a0000000-0000-4000-8000-000000000008'::uuid)
  ) as u(player_id, id)
 where p.id = u.player_id
   and p.user_id is distinct from u.id;

-- ---------------------------------------------------------------------------
-- Rol global
-- ---------------------------------------------------------------------------
-- El administrador de plataforma se siembra por SQL, igual que el bootstrap
-- (`snippets/bootstrap-first-admin.sql`): `grant_platform_admin` exige que quien otorgue ya sea
-- administrador. Nora no juega ni organiza: sirve para mirar el panel de plataforma desde afuera.

insert into public.platform_admins (profile_id) values
  ('a0000000-0000-4000-8000-000000000005')
on conflict (profile_id) do nothing;

-- ---------------------------------------------------------------------------
-- Staff y links
-- ---------------------------------------------------------------------------

insert into public.tournament_staff (tournament_id, profile_id, role) values
  ('c0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000002', 'scorer'),
  ('c0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000006', 'admin'),
  ('c0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000007', 'registrar')
on conflict (tournament_id, profile_id) do nothing;

insert into public.tournament_invites (
  id, tournament_id, kind, role, token, created_by, expires_on
) values
  ('e0000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000001',
   'staff', 'registrar', '11111111111111111111111111111111',
   'a0000000-0000-4000-8000-000000000001', null),
  ('e0000000-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-000000000001',
   'registration', null, '22222222222222222222222222222222',
   'a0000000-0000-4000-8000-000000000001', '2027-03-10')
on conflict (id) do nothing;
