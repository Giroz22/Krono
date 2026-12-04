-- Estado y visibilidad: dos ejes, cada uno con su regla.
--
-- Normativo:
--   * docs/SCOPE-V1.md §1 — el estado recorre el ciclo de vida; la visibilidad la decide el
--     organizador y es independiente del estado.
--   * docs/SCOPE-V1.md §9 — el administrador de plataforma despublica sin borrar ni decidir la
--     visibilidad por el organizador.
--   * docs/ARCHITECTURE.md § Autorización — la RLS es el límite; acá se prueba con roles reales.
--
-- Lo que se verifica:
--   1. La tabla de transiciones del ciclo de vida (KR016) y el retiro con partidos jugados (KR017).
--   2. Que publicar/retirar no toquen la visibilidad, y que `published_at` no se reescriba.
--   3. Que un borrador no se vea aunque esté configurado público, y que un torneo privado lo vean
--      las personas invitadas (torneo, equipos y planteles completos), no el resto.
--   4. Que el primer partido pase a `in_progress` el torneo publicado.
--   5. Que un torneo terminado o cancelado no se edite.
--   6. Que `unpublish_tournament` del panel de plataforma no pise `is_public`.

begin;

select plan(36);

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'aaaaaaaa-1111-1111-1111-111111111111',
   'authenticated', 'authenticated', 'owner@example.test', '', now(),
   '{"provider":"email","providers":["email"]}', '{"full_name":"Dueña"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'bbbbbbbb-2222-2222-2222-222222222222',
   'authenticated', 'authenticated', 'outsider@example.test', '', now(),
   '{"provider":"email","providers":["email"]}', '{"full_name":"Ajena"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'cccccccc-3333-3333-3333-333333333333',
   'authenticated', 'authenticated', 'player@example.test', '', now(),
   '{"provider":"email","providers":["email"]}', '{"full_name":"Jugadora"}', now(), now());

insert into public.tournaments (id, slug, name, category, format, status, is_public, owner_id)
values
  ('11111111-1111-1111-1111-111111111111', 'ciclo', 'Ciclo', 'mixed', 'round_robin', 'draft', false,
   'aaaaaaaa-1111-1111-1111-111111111111'),
  ('22222222-2222-2222-2222-222222222222', 'privado', 'Privado', 'mixed', 'round_robin', 'published', false,
   'aaaaaaaa-1111-1111-1111-111111111111'),
  ('33333333-3333-3333-3333-333333333333', 'publico', 'Público', 'mixed', 'round_robin', 'published', true,
   'aaaaaaaa-1111-1111-1111-111111111111'),
  ('44444444-4444-4444-4444-444444444444', 'borrador-publico', 'Borrador público', 'mixed', 'round_robin',
   'draft', true, 'aaaaaaaa-1111-1111-1111-111111111111'),
  ('55555555-5555-5555-5555-555555555555', 'terminado', 'Terminado', 'mixed', 'round_robin', 'finished', false,
   'aaaaaaaa-1111-1111-1111-111111111111'),
  ('66666666-6666-6666-6666-666666666666', 'cancelado', 'Cancelado', 'mixed', 'round_robin', 'cancelled', false,
   'aaaaaaaa-1111-1111-1111-111111111111');

insert into public.teams (id, tournament_id, name) values
  ('d0000000-0000-4000-8000-000000000001', '22222222-2222-2222-2222-222222222222', 'Alfa'),
  ('d0000000-0000-4000-8000-000000000002', '22222222-2222-2222-2222-222222222222', 'Bravo'),
  ('d0000000-0000-4000-8000-000000000003', '33333333-3333-3333-3333-333333333333', 'Charlie'),
  ('d0000000-0000-4000-8000-000000000004', '33333333-3333-3333-3333-333333333333', 'Delta'),
  ('d0000000-0000-4000-8000-000000000005', '55555555-5555-5555-5555-555555555555', 'Eco'),
  ('d0000000-0000-4000-8000-000000000006', '66666666-6666-6666-6666-666666666666', 'Fox');

insert into public.players (id, tournament_id, team_id, first_name, cap_number, user_id) values
  ('f0000000-0000-4000-8000-000000000001', '22222222-2222-2222-2222-222222222222',
   'd0000000-0000-4000-8000-000000000001', 'Ana', 7, 'cccccccc-3333-3333-3333-333333333333'),
  ('f0000000-0000-4000-8000-000000000002', '22222222-2222-2222-2222-222222222222',
   'd0000000-0000-4000-8000-000000000002', 'Bruno', 8, null),
  ('f0000000-0000-4000-8000-000000000003', '33333333-3333-3333-3333-333333333333',
   'd0000000-0000-4000-8000-000000000003', 'Carla', 7, null),
  ('f0000000-0000-4000-8000-000000000004', '33333333-3333-3333-3333-333333333333',
   'd0000000-0000-4000-8000-000000000004', 'Dante', 7, null),
  ('f0000000-0000-4000-8000-000000000005', '55555555-5555-5555-5555-555555555555',
   'd0000000-0000-4000-8000-000000000005', 'Eva', 7, null);

insert into public.matches (id, tournament_id, phase, round, slot, home_team_id, away_team_id, started_at) values
  ('cccccccc-0000-4000-8000-000000000001', '33333333-3333-3333-3333-333333333333',
   'round_robin', 1, 1, 'd0000000-0000-4000-8000-000000000003', 'd0000000-0000-4000-8000-000000000004', null),
  -- Un partido ya arrancado en el torneo privado: retirarlo a borrador escondería resultados.
  ('cccccccc-0000-4000-8000-000000000002', '22222222-2222-2222-2222-222222222222',
   'round_robin', 1, 1, 'd0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-000000000002', now());

-- El panel de plataforma no pisa la visibilidad, así que su actor tiene el rol global.
insert into public.platform_admins (profile_id) values ('aaaaaaaa-1111-1111-1111-111111111111');

-- ---------------------------------------------------------------------------
-- 1. Las puertas
-- ---------------------------------------------------------------------------

select has_function('public', 'set_tournament_status', array['uuid', 'public.tournament_status'], 'existe set_tournament_status');
select has_function('public', 'set_tournament_public', array['uuid', 'boolean'], 'existe set_tournament_public');
select hasnt_function('public', 'publish_tournament', array['uuid'], 'publicar ya no es una puerta aparte');
select hasnt_function('public', 'withdraw_tournament', array['uuid'], 'retirar ya no es una puerta aparte');

-- ---------------------------------------------------------------------------
-- 2. El ciclo de vida, paso por paso (torneo «Ciclo», borrador)
-- ---------------------------------------------------------------------------

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"aaaaaaaa-1111-1111-1111-111111111111","role":"authenticated"}',
  true
);

select throws_ok(
  $$ select public.set_tournament_status('11111111-1111-1111-1111-111111111111', 'in_progress') $$,
  'KR016',
  'invalid_status_transition: draft -> in_progress',
  'un borrador no salta a en curso'
);

select lives_ok(
  $$ select public.set_tournament_status('11111111-1111-1111-1111-111111111111', 'published') $$,
  'el borrador se publica'
);

select is(
  (select status from public.tournaments where id = '11111111-1111-1111-1111-111111111111'),
  'published'::public.tournament_status,
  'el torneo queda publicado'
);

-- La primera publicación deja la fecha; la guardamos para comparar más adelante.
create temp table first_publish as
select published_at from public.tournaments where id = '11111111-1111-1111-1111-111111111111';

select lives_ok(
  $$ select public.set_tournament_status('11111111-1111-1111-1111-111111111111', 'published') $$,
  'repetir el estado es un no-op válido'
);

select throws_ok(
  $$ select public.set_tournament_status('11111111-1111-1111-1111-111111111111', 'finished') $$,
  'KR016',
  'invalid_status_transition: published -> finished',
  'publicado no salta a finalizado'
);

select lives_ok(
  $$ select public.set_tournament_status('11111111-1111-1111-1111-111111111111', 'in_progress') $$,
  'un torneo publicado arranca'
);

select is(
  (select status from public.tournaments where id = '11111111-1111-1111-1111-111111111111'),
  'in_progress'::public.tournament_status,
  'el torneo queda en curso'
);

select throws_ok(
  $$ select public.set_tournament_status('11111111-1111-1111-1111-111111111111', 'draft') $$,
  'KR016',
  'invalid_status_transition: in_progress -> draft',
  'un torneo en curso no vuelve a borrador'
);

select lives_ok(
  $$ select public.set_tournament_status('11111111-1111-1111-1111-111111111111', 'finished') $$,
  'el torneo en curso se finaliza'
);

select lives_ok(
  $$ select public.set_tournament_status('11111111-1111-1111-1111-111111111111', 'in_progress') $$,
  'un torneo finalizado se reabre para corregir'
);

select lives_ok(
  $$ select public.set_tournament_status('11111111-1111-1111-1111-111111111111', 'cancelled') $$,
  'el torneo en curso se cancela'
);

select lives_ok(
  $$ select public.set_tournament_status('11111111-1111-1111-1111-111111111111', 'draft') $$,
  'un torneo cancelado se reactiva en borrador'
);

select lives_ok(
  $$ select public.set_tournament_status('11111111-1111-1111-1111-111111111111', 'published') $$,
  'se vuelve a publicar después de reactivar'
);

select is(
  (select published_at from public.tournaments where id = '11111111-1111-1111-1111-111111111111'),
  (select published_at from first_publish),
  'published_at es la primera publicación: no se reescribe'
);

-- ---------------------------------------------------------------------------
-- 3. Retirar un torneo que ya se jugó esconde resultados: se rechaza
-- ---------------------------------------------------------------------------

select throws_ok(
  $$ select public.set_tournament_status('22222222-2222-2222-2222-222222222222', 'draft') $$,
  'KR017',
  'tournament_has_started: 22222222-2222-2222-2222-222222222222',
  'un torneo con partidos jugados no vuelve a borrador'
);

-- ---------------------------------------------------------------------------
-- 4. Visibilidad: público lo ve cualquiera; privado, las personas invitadas
-- ---------------------------------------------------------------------------

reset role;
select set_config('request.jwt.claims', '', true);
set local role anon;

select is(
  (select count(*)::int from public.tournaments where id = '33333333-3333-3333-3333-333333333333'),
  1,
  'anon ve el torneo publicado y público'
);

select is(
  (select count(*)::int from public.tournaments where id = '22222222-2222-2222-2222-222222222222'),
  0,
  'anon no ve el torneo publicado y privado'
);

select is(
  (select count(*)::int from public.tournaments where id = '11111111-1111-1111-1111-111111111111'),
  0,
  'anon no ve un torneo en borrador'
);

select is(
  (select count(*)::int from public.tournaments where id = '44444444-4444-4444-4444-444444444444'),
  0,
  'un borrador configurado público tampoco se ve: la visibilidad empieza al publicar'
);

select is(
  (select count(*)::int from public.teams where tournament_id = '22222222-2222-2222-2222-222222222222'),
  0,
  'anon no ve los equipos de un torneo privado'
);

select is(
  (select count(*)::int from public.teams where tournament_id = '33333333-3333-3333-3333-333333333333'),
  2,
  'anon ve los equipos de un torneo público'
);

reset role;
select set_config('request.jwt.claims', '', true);
set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"bbbbbbbb-2222-2222-2222-222222222222","role":"authenticated"}',
  true
);

select is(
  (select count(*)::int from public.tournaments where id = '22222222-2222-2222-2222-222222222222'),
  0,
  'quien no fue invitado no ve el torneo privado'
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
  (select count(*)::int from public.tournaments where id = '22222222-2222-2222-2222-222222222222'),
  1,
  'la persona invitada ve el torneo privado'
);

select is(
  (select count(*)::int from public.teams where tournament_id = '22222222-2222-2222-2222-222222222222'),
  2,
  'la persona invitada ve los equipos del torneo privado'
);

select is(
  (select count(*)::int from public.players where tournament_id = '22222222-2222-2222-2222-222222222222'),
  2,
  'la persona invitada ve el plantel completo, no sólo su fila'
);

-- ---------------------------------------------------------------------------
-- 5. Operar alinea el estado: el primer partido pone el torneo en curso
-- ---------------------------------------------------------------------------

reset role;
select set_config('request.jwt.claims', '', true);
set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"aaaaaaaa-1111-1111-1111-111111111111","role":"authenticated"}',
  true
);

select lives_ok(
  $$ select public.start_match('cccccccc-0000-4000-8000-000000000001') $$,
  'la mesa arranca el primer partido del torneo publicado'
);

select is(
  (select status from public.tournaments where id = '33333333-3333-3333-3333-333333333333'),
  'in_progress'::public.tournament_status,
  'el torneo publicado pasa a en curso solo'
);

-- ---------------------------------------------------------------------------
-- 6. El techo del ciclo de vida: terminado o cancelado no se edita
-- ---------------------------------------------------------------------------

select throws_ok(
  $$ select public.set_player_cap('f0000000-0000-4000-8000-000000000005', 9) $$,
  'KR098',
  'tournament_closed: 55555555-5555-5555-5555-555555555555',
  'un torneo terminado no deja editar el plantel'
);

select throws_ok(
  $$ select public.update_team('d0000000-0000-4000-8000-000000000006', 'Fox Nuevo') $$,
  'KR098',
  'tournament_closed: 66666666-6666-6666-6666-666666666666',
  'un torneo cancelado no deja editar el equipo'
);

-- ---------------------------------------------------------------------------
-- 7. El panel de plataforma despublica sin decidir la visibilidad
-- ---------------------------------------------------------------------------

select lives_ok(
  $$ select public.unpublish_tournament('33333333-3333-3333-3333-333333333333') $$,
  'el administrador de plataforma despublica'
);

select is(
  (select status from public.tournaments where id = '33333333-3333-3333-3333-333333333333'),
  'draft'::public.tournament_status,
  'despublicar devuelve el torneo a borrador'
);

select is(
  (select is_public from public.tournaments where id = '33333333-3333-3333-3333-333333333333'),
  true,
  'despublicar no pisa la visibilidad elegida por el organizador'
);

select * from finish();
rollback;
