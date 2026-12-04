-- Eliminar un torneo desde el panel de plataforma, con auditoría.
--
-- Normativo:
--   * docs/SCOPE-V1.md §9 — «eliminar un torneo, con confirmación y auditoría» es una capacidad del
--     administrador de plataforma y sus acciones quedan en `admin_audit_log`.
--   * docs/ARCHITECTURE.md § Autorización — la regla vive en `app.is_platform_admin()`; la prueba
--     usa roles reales (`set local role` + `request.jwt.claims`), no el dueño de la base.
--
-- Lo que se verifica:
--   1. La puerta: sin sesión, sin rol y con el rol de dueño del torneo devuelve `KR001`. `anon` no
--      tiene privilegio de ejecución.
--   2. Un id inexistente como administrador devuelve `KR007`.
--   3. El camino feliz: el torneo desaparece y con él equipos, plantel, partidos, eventos, días y
--      canchas; el torneo testigo queda intacto.
--   4. La auditoría: exactamente una fila nueva (contada antes/después, no con un número fijo), con
--      la acción, el objetivo, el actor y la instantánea (`name`, `slug`, `status`, `is_public`,
--      `owner_id` y los conteos de equipos, partidos y jugadores).

begin;

select plan(31);

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'a5000000-0000-4000-8000-000000000001',
   'authenticated', 'authenticated', 'duena5@example.test', '', now(),
   '{"provider":"email","providers":["email"]}', '{"full_name":"Dueña"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'b5000000-0000-4000-8000-000000000002',
   'authenticated', 'authenticated', 'plataforma5@example.test', '', now(),
   '{"provider":"email","providers":["email"]}', '{"full_name":"Administración"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'c5000000-0000-4000-8000-000000000003',
   'authenticated', 'authenticated', 'ajena5@example.test', '', now(),
   '{"provider":"email","providers":["email"]}', '{"full_name":"Ajena"}', now(), now());

insert into public.platform_admins (profile_id, granted_by)
values ('b5000000-0000-4000-8000-000000000002', null);

-- Torneo a borrar (con hijos de todas las tablas que cuelgan de él) y un testigo que no se toca.
insert into public.tournaments (id, slug, name, category, format, status, is_public, owner_id) values
  ('11111111-5555-4111-8111-111111111101', 'copa-borrada', 'Copa Borrada', 'mixed', 'round_robin',
   'published', true, 'a5000000-0000-4000-8000-000000000001'),
  ('22222222-5555-4222-8222-222222222202', 'copa-testigo', 'Copa Testigo', 'mixed', 'round_robin',
   'published', true, 'a5000000-0000-4000-8000-000000000001');

insert into public.teams (id, tournament_id, name) values
  ('33333333-5555-4333-8333-333333333301', '11111111-5555-4111-8111-111111111101', 'Alfa'),
  ('33333333-5555-4333-8333-333333333302', '11111111-5555-4111-8111-111111111101', 'Bravo'),
  ('33333333-5555-4333-8333-333333333303', '22222222-5555-4222-8222-222222222202', 'Testigo');

insert into public.players (id, tournament_id, team_id, first_name, cap_number, user_id) values
  ('44444444-5555-4444-8444-444444444401', '11111111-5555-4111-8111-111111111101',
   '33333333-5555-4333-8333-333333333301', 'Ana', 7, 'c5000000-0000-4000-8000-000000000003'),
  ('44444444-5555-4444-8444-444444444402', '11111111-5555-4111-8111-111111111101',
   '33333333-5555-4333-8333-333333333302', 'Bruno', 8, null),
  ('44444444-5555-4444-8444-444444444403', '22222222-5555-4222-8222-222222222202',
   '33333333-5555-4333-8333-333333333303', 'Carla', 7, null);

insert into public.matches (id, tournament_id, phase, round, slot, home_team_id, away_team_id) values
  ('66666666-5555-4666-8666-666666666601', '11111111-5555-4111-8111-111111111101',
   'round_robin', 1, 1, '33333333-5555-4333-8333-333333333301',
   '33333333-5555-4333-8333-333333333302'),
  ('66666666-5555-4666-8666-666666666602', '22222222-5555-4222-8222-222222222202',
   'round_robin', 1, 1, '33333333-5555-4333-8333-333333333303', null);

insert into public.match_events (match_id, tournament_id, kind, team_id, period, clock_ms) values
  ('66666666-5555-4666-8666-666666666601', '11111111-5555-4111-8111-111111111101', 'goal',
   '33333333-5555-4333-8333-333333333301', 1, 60000);

insert into public.tournament_days (tournament_id, day, starts_at, ends_at) values
  ('11111111-5555-4111-8111-111111111101', '2027-03-06', '09:00', '18:00'),
  ('22222222-5555-4222-8222-222222222202', '2027-03-07', '09:00', '18:00');

insert into public.tournament_courts (tournament_id, name) values
  ('11111111-5555-4111-8111-111111111101', 'Pileta 1'),
  ('22222222-5555-4222-8222-222222222202', 'Pileta 9');

-- El conteo de auditoría se toma acá: los asserts comparan antes/después, no un número fijo.
create temp table audit_before as
select count(*)::int as n from public.admin_audit_log;

-- ---------------------------------------------------------------------------
-- 1. La puerta
-- ---------------------------------------------------------------------------

select has_function('public', 'delete_tournament', array['uuid'], 'existe delete_tournament');

select ok(
  has_function_privilege('authenticated', 'public.delete_tournament(uuid)', 'execute'),
  'authenticated puede ejecutarla'
);

select ok(
  not has_function_privilege('anon', 'public.delete_tournament(uuid)', 'execute'),
  'anon no tiene privilegio de ejecución'
);

-- Sin sesión: rol authenticated sin claims, que es lo que ve la base antes del login.
set local role authenticated;
select set_config('request.jwt.claims', '', true);

select throws_ok(
  $$ select public.delete_tournament('11111111-5555-4111-8111-111111111101') $$,
  'KR001',
  'platform_admin_required',
  'sin sesión no se borra un torneo'
);

-- Cuenta autenticada que no es administradora.
select set_config(
  'request.jwt.claims',
  '{"sub":"c5000000-0000-4000-8000-000000000003","role":"authenticated"}',
  true
);

select throws_ok(
  $$ select public.delete_tournament('11111111-5555-4111-8111-111111111101') $$,
  'KR001',
  'platform_admin_required',
  'una cuenta ajena no borra un torneo'
);

-- El dueño tampoco: la acción es del panel de plataforma y exige el rol.
select set_config(
  'request.jwt.claims',
  '{"sub":"a5000000-0000-4000-8000-000000000001","role":"authenticated"}',
  true
);

select throws_ok(
  $$ select public.delete_tournament('11111111-5555-4111-8111-111111111101') $$,
  'KR001',
  'platform_admin_required',
  'el dueño no borra su torneo por esta vía'
);

select is(
  (select count(*)::int from public.tournaments where id = '11111111-5555-4111-8111-111111111101'),
  1,
  'los intentos rechazados no tocaron el torneo'
);

-- ---------------------------------------------------------------------------
-- 2. El administrador de plataforma: id inexistente y después el borrado real
-- ---------------------------------------------------------------------------

select set_config(
  'request.jwt.claims',
  '{"sub":"b5000000-0000-4000-8000-000000000002","role":"authenticated"}',
  true
);

select throws_ok(
  $$ select public.delete_tournament('99999999-9999-4999-8999-999999999999') $$,
  'KR007',
  'tournament_not_found: 99999999-9999-4999-8999-999999999999',
  'un id inexistente se informa con KR007'
);

select lives_ok(
  $$ select public.delete_tournament('11111111-5555-4111-8111-111111111101') $$,
  'el administrador de plataforma elimina el torneo'
);

-- ---------------------------------------------------------------------------
-- 3. La cascada: se fue el torneo y todo lo que colgaba de él
-- ---------------------------------------------------------------------------

reset role;
select set_config('request.jwt.claims', '', true);

select is(
  (select count(*)::int from public.tournaments where id = '11111111-5555-4111-8111-111111111101'),
  0,
  'el torneo desapareció'
);

select is(
  (select count(*)::int from public.teams where tournament_id = '11111111-5555-4111-8111-111111111101'),
  0,
  'sus equipos desaparecieron'
);

select is(
  (select count(*)::int from public.players where tournament_id = '11111111-5555-4111-8111-111111111101'),
  0,
  'su plantel desapareció'
);

select is(
  (select count(*)::int from public.matches where tournament_id = '11111111-5555-4111-8111-111111111101'),
  0,
  'su fixture desapareció'
);

select is(
  (select count(*)::int from public.match_events
   where tournament_id = '11111111-5555-4111-8111-111111111101'),
  0,
  'sus eventos desaparecieron'
);

select is(
  (select count(*)::int from public.tournament_days
   where tournament_id = '11111111-5555-4111-8111-111111111101'),
  0,
  'sus días desaparecieron'
);

select is(
  (select count(*)::int from public.tournament_courts
   where tournament_id = '11111111-5555-4111-8111-111111111101'),
  0,
  'sus canchas desaparecieron'
);

-- El testigo confirma que la cascada no se llevó otra cosa.
select is(
  (select count(*)::int from public.teams where tournament_id = '22222222-5555-4222-8222-222222222202'),
  1,
  'el torneo testigo conserva sus equipos'
);

select is(
  (select count(*)::int from public.players where tournament_id = '22222222-5555-4222-8222-222222222202'),
  1,
  'el torneo testigo conserva su plantel'
);

select is(
  (select count(*)::int from public.matches where tournament_id = '22222222-5555-4222-8222-222222222202'),
  1,
  'el torneo testigo conserva su fixture'
);

select is(
  (select count(*)::int from public.tournament_days
   where tournament_id = '22222222-5555-4222-8222-222222222202'),
  1,
  'el torneo testigo conserva sus días'
);

-- ---------------------------------------------------------------------------
-- 4. La auditoría: una fila nueva, legible sin el torneo
-- ---------------------------------------------------------------------------

select is(
  (select count(*)::int from public.admin_audit_log) - (select n from audit_before),
  1,
  'queda exactamente una fila nueva en la auditoría'
);

select is(
  (select count(*)::int from public.admin_audit_log
   where action = 'delete_tournament'
     and target_kind = 'tournament'
     and target_id = '11111111-5555-4111-8111-111111111101'),
  1,
  'la fila es de la acción nueva y apunta al torneo borrado'
);

select is(
  (select actor_id from public.admin_audit_log where action = 'delete_tournament'),
  'b5000000-0000-4000-8000-000000000002'::uuid,
  'la auditoría guarda el actor real'
);

select is(
  (select detail ->> 'name' from public.admin_audit_log where action = 'delete_tournament'),
  'Copa Borrada',
  'el detalle conserva el nombre'
);

select is(
  (select detail ->> 'slug' from public.admin_audit_log where action = 'delete_tournament'),
  'copa-borrada',
  'el detalle conserva el slug'
);

select is(
  (select detail ->> 'status' from public.admin_audit_log where action = 'delete_tournament'),
  'published',
  'el detalle conserva el estado que tenía'
);

select is(
  (select (detail ->> 'is_public')::boolean
   from public.admin_audit_log where action = 'delete_tournament'),
  true,
  'el detalle conserva la visibilidad que tenía'
);

select is(
  (select (detail ->> 'owner_id')::uuid
   from public.admin_audit_log where action = 'delete_tournament'),
  'a5000000-0000-4000-8000-000000000001'::uuid,
  'el detalle conserva al dueño'
);

select is(
  (select (detail ->> 'teams')::int from public.admin_audit_log where action = 'delete_tournament'),
  2,
  'el detalle conserva el conteo de equipos'
);

select is(
  (select (detail ->> 'matches')::int from public.admin_audit_log where action = 'delete_tournament'),
  1,
  'el detalle conserva el conteo de partidos'
);

select is(
  (select (detail ->> 'players')::int from public.admin_audit_log where action = 'delete_tournament'),
  2,
  'el detalle conserva el conteo de jugadores'
);

select * from finish();
rollback;
