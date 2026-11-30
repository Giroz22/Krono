-- Equipos de un torneo: public.teams, public.create_team y public.delete_team.
--
-- Normativo:
--   * docs/SCOPE-V1.md §2 (Equipos y planteles) — equipo con nombre y club; la inscripción tiene
--     dos vías y el organizador conserva el control.
--   * RLS: el equipo lo ve quien administra el torneo, su delegado, y cualquiera cuando el torneo
--     es público y está publicado. Un borrador con equipos no se filtra.
--
-- Fixtures: dueña (A) y ajena (H); un torneo borrador y uno publicado.

begin;

select plan(26);

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'aaaaaaaa-1111-1111-1111-111111111111',
   'authenticated', 'authenticated', 'owner@example.test', '', now(),
   '{"provider":"email","providers":["email"]}', '{"full_name":"Dueña"}',
   '2026-03-01T00:00:00Z', '2026-03-01T00:00:00Z')
on conflict (id) do nothing;

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'bbbbbbbb-2222-2222-2222-222222222222',
   'authenticated', 'authenticated', 'outsider@example.test', '', now(),
   '{"provider":"email","providers":["email"]}', '{"full_name":"Ajena"}',
   '2026-03-02T00:00:00Z', '2026-03-02T00:00:00Z')
on conflict (id) do nothing;

-- Torneo borrador de la dueña y torneo publicado y público (para la lectura anónima).
insert into public.tournaments (
  id, slug, name, category, format, status, is_public, owner_id, starts_on, ends_on
) values
  ('11111111-1111-1111-1111-111111111111', 'copa-borrador', 'Copa Borrador',
   'mixed', 'round_robin', 'draft', true, 'aaaaaaaa-1111-1111-1111-111111111111',
   '2027-03-01', '2027-03-02'),
  ('22222222-2222-2222-2222-222222222222', 'copa-publica', 'Copa Pública',
   'women', 'groups_playoff', 'published', true, 'aaaaaaaa-1111-1111-1111-111111111111',
   '2027-04-01', '2027-04-02');

-- ---------------------------------------------------------------------------
-- Modelo
-- ---------------------------------------------------------------------------

select has_table('public', 'teams', 'existe la tabla public.teams');

select has_function(
  'public', 'create_team', array['uuid', 'text', 'text', 'uuid'],
  'existe public.create_team con la firma acordada'
);

select has_function(
  'public', 'delete_team', array['uuid'],
  'existe public.delete_team'
);

select is(
  (select relrowsecurity from pg_class where oid = 'public.teams'::regclass),
  true,
  'teams nace con RLS activo'
);

select is(
  (select column_default
   from information_schema.columns
   where table_schema = 'public' and table_name = 'tournaments' and column_name = 'team_mode'),
  $$'organizer'::team_mode$$,
  'team_mode nace en organizer: abrir la puerta es una acción explícita'
);

-- ---------------------------------------------------------------------------
-- Alta (dueña)
-- ---------------------------------------------------------------------------

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"aaaaaaaa-1111-1111-1111-111111111111","role":"authenticated"}',
  true
);

select lives_ok(
  $$ select public.create_team('11111111-1111-1111-1111-111111111111', '  Tiburones  ', '  Club Náutico  ') $$,
  'la organizadora crea un equipo'
);

select is(
  (select name from public.teams where tournament_id = '11111111-1111-1111-1111-111111111111'),
  'Tiburones',
  'el nombre del equipo se guarda recortado'
);

select is(
  (select club from public.teams where name = 'Tiburones'),
  'Club Náutico',
  'el club se guarda recortado'
);

select is(
  (select created_by from public.teams where name = 'Tiburones'),
  'aaaaaaaa-1111-1111-1111-111111111111'::uuid,
  'el alta registra quién cargó el equipo'
);

select lives_ok(
  $$ select public.create_team('11111111-1111-1111-1111-111111111111', 'Delfines', '') $$,
  'un equipo puede ir sin club'
);

select is(
  (select club from public.teams where name = 'Delfines'),
  null,
  'el club vacío se guarda como NULL'
);

-- El nombre es único por torneo y sin distinguir mayúsculas.
select throws_ok(
  $$ select public.create_team('11111111-1111-1111-1111-111111111111', 'TIBURONES') $$,
  'KR022',
  'team_name_taken: TIBURONES',
  'el mismo nombre con otra caja se rechaza dentro del torneo'
);

select lives_ok(
  $$ select public.create_team('22222222-2222-2222-2222-222222222222', 'Tiburones') $$,
  'el mismo nombre en otro torneo sí se acepta'
);

select throws_ok(
  $$ select public.create_team('11111111-1111-1111-1111-111111111111', 'X') $$,
  'KR020',
  'team_name_invalid',
  'un nombre de un carácter se rechaza'
);

select throws_ok(
  $$ select public.create_team('11111111-1111-1111-1111-111111111111', repeat('a', 61)) $$,
  'KR020',
  'team_name_invalid',
  'un nombre de más de 60 caracteres se rechaza'
);

select throws_ok(
  $$ select public.create_team('11111111-1111-1111-1111-111111111111', 'Orcas', repeat('c', 61)) $$,
  'KR021',
  'team_club_invalid',
  'un club de más de 60 caracteres se rechaza'
);

select throws_ok(
  $$ select public.create_team('99999999-9999-9999-9999-999999999999', 'Fantasma') $$,
  'KR007',
  'tournament_not_found: 99999999-9999-9999-9999-999999999999',
  'un torneo inexistente responde KR007'
);

-- ---------------------------------------------------------------------------
-- Ajenos y sin sesión
-- ---------------------------------------------------------------------------

select set_config(
  'request.jwt.claims',
  '{"sub":"bbbbbbbb-2222-2222-2222-222222222222","role":"authenticated"}',
  true
);

select throws_ok(
  $$ select public.create_team('11111111-1111-1111-1111-111111111111', 'Ajenos') $$,
  'KR013',
  'tournament_not_editable: 11111111-1111-1111-1111-111111111111',
  'quien no administra el torneo no carga equipos'
);

reset role;
select set_config('request.jwt.claims', '', true);
set local role anon;

select throws_ok(
  $$ select public.create_team('11111111-1111-1111-1111-111111111111', 'Anónimos') $$,
  '42501',
  null,
  'anon no puede crear equipos'
);

-- Anónimo leyendo: el borrador no se ve, el publicado sí.
select is(
  (select count(*)::int from public.teams where tournament_id = '11111111-1111-1111-1111-111111111111'),
  0,
  'los equipos de un torneo en borrador no se ven sin sesión'
);

select ok(
  (select count(*) from public.teams where tournament_id = '22222222-2222-2222-2222-222222222222') > 0,
  'los equipos de un torneo publicado y público sí se ven sin sesión'
);

-- ---------------------------------------------------------------------------
-- Baja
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
  $$ select public.delete_team(
       (select id from public.teams where name = 'Delfines' and tournament_id = '11111111-1111-1111-1111-111111111111')
     ) $$,
  'la organizadora borra un equipo'
);

select is(
  (select count(*)::int from public.teams where name = 'Delfines'),
  0,
  'el equipo borrado desaparece'
);

select throws_ok(
  $$ select public.delete_team('99999999-9999-9999-9999-999999999999') $$,
  'KR023',
  'team_not_found: 99999999-9999-9999-9999-999999999999',
  'borrar un equipo inexistente responde KR023'
);

-- El id se toma con la sesión de la dueña: para la ajena el equipo ni siquiera es visible (RLS),
-- y una subconsulta vacía llevaría a KR023 en lugar del rechazo de permiso que se quiere probar.
select id as tiburones_id
from public.teams
where name = 'Tiburones' and tournament_id = '11111111-1111-1111-1111-111111111111'
\gset

select set_config(
  'request.jwt.claims',
  '{"sub":"bbbbbbbb-2222-2222-2222-222222222222","role":"authenticated"}',
  true
);

select throws_ok(
  format('select public.delete_team(%L::uuid)', :'tiburones_id'),
  'KR013',
  'tournament_not_editable: 11111111-1111-1111-1111-111111111111',
  'quien no administra el torneo no borra equipos'
);

-- Se vuelve a la sesión de la dueña para comprobar el estado: para la ajena el equipo no existe.
select set_config(
  'request.jwt.claims',
  '{"sub":"aaaaaaaa-1111-1111-1111-111111111111","role":"authenticated"}',
  true
);

select is(
  (select count(*)::int from public.teams where name = 'Tiburones' and tournament_id = '11111111-1111-1111-1111-111111111111'),
  1,
  'el rechazo deja el equipo en su lugar'
);

select * from finish();

rollback;
