-- Apodo del deportista en el torneo: lo edita la persona vinculada o quien administra el torneo.
--
-- Normativo: docs/SCOPE-V1.md §10 — el deportista vinculado edita su propia fila y el organizador
-- conserva el control; un torneo `finished` no se edita.
--
-- Lo que se prueba: la persona vinculada edita su apodo, el organizador edita el de cualquiera, el
-- capitán no edita el de un compañero, el largo se valida, vacío borra y el torneo cerrado rechaza.

begin;

select plan(8);

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('00000000-0000-0000-0000-000000000000','aaaaaaaa-5000-4000-8000-000000000001','authenticated','authenticated','duena-apodo@example.test','',now(),'{"provider":"email","providers":["email"]}','{"full_name":"Dueña"}',now(),now()),
  ('00000000-0000-0000-0000-000000000000','bbbbbbbb-5000-4000-8000-000000000002','authenticated','authenticated','jugadora-apodo@example.test','',now(),'{"provider":"email","providers":["email"]}','{"full_name":"Jugadora"}',now(),now()),
  ('00000000-0000-0000-0000-000000000000','cccccccc-5000-4000-8000-000000000003','authenticated','authenticated','capitan-apodo@example.test','',now(),'{"provider":"email","providers":["email"]}','{"full_name":"Capitán"}',now(),now()),
  ('00000000-0000-0000-0000-000000000000','dddddddd-5000-4000-8000-000000000004','authenticated','authenticated','ajena-apodo@example.test','',now(),'{"provider":"email","providers":["email"]}','{"full_name":"Ajena"}',now(),now());

insert into public.tournaments (id, slug, name, category, format, status, is_public, owner_id)
values
  ('11111111-5555-4555-8555-555555555555','apodos','Apodos','mixed','round_robin','published',true,'aaaaaaaa-5000-4000-8000-000000000001'),
  ('66666666-5555-4555-8555-555555555555','apodos-cerrado','Apodos cerrado','mixed','round_robin','finished',true,'aaaaaaaa-5000-4000-8000-000000000001');

insert into public.teams (id, tournament_id, name) values
  ('dddddddd-5555-4555-8555-555555555551','11111111-5555-4555-8555-555555555555','Tiburones');

insert into public.players (id, tournament_id, team_id, first_name, cap_number, category, user_id, is_captain) values
  ('eeeeeeee-5000-4000-8000-000000000001','11111111-5555-4555-8555-555555555555','dddddddd-5555-4555-8555-555555555551','Ana',4,'Elite Femenina','bbbbbbbb-5000-4000-8000-000000000002',false),
  ('eeeeeeee-5000-4000-8000-000000000002','11111111-5555-4555-8555-555555555555','dddddddd-5555-4555-8555-555555555551','Carla',5,'Elite Femenina','cccccccc-5000-4000-8000-000000000003',true),
  ('eeeeeeee-5000-4000-8000-000000000003','11111111-5555-4555-8555-555555555555','dddddddd-5555-4555-8555-555555555551','Diego',6,'Elite Masculina',null,false),
  ('eeeeeeee-5000-4000-8000-000000000004','66666666-5555-4555-8555-555555555555',null,'Eva',null,'Elite Femenina',null,false);

-- La persona vinculada edita su propio apodo.
select set_config('request.jwt.claims','{"sub":"bbbbbbbb-5000-4000-8000-000000000002","role":"authenticated"}',true);

select lives_ok(
  $$ select public.set_player_nickname('eeeeeeee-5000-4000-8000-000000000001','Pulpo') $$,
  'la persona vinculada escribe su apodo'
);
select is(
  (select nickname from public.players where id = 'eeeeeeee-5000-4000-8000-000000000001'),
  'Pulpo',
  'el apodo queda guardado'
);

-- Quien administra el torneo edita el apodo de una fila sin cuenta.
select set_config('request.jwt.claims','{"sub":"aaaaaaaa-5000-4000-8000-000000000001","role":"authenticated"}',true);

select lives_ok(
  $$ select public.set_player_nickname('eeeeeeee-5000-4000-8000-000000000003','Tibio') $$,
  'el organizador escribe el apodo de un deportista sin cuenta'
);

-- Una cuenta ajena y el capitán no editan la identidad de otra persona.
select set_config('request.jwt.claims','{"sub":"dddddddd-5000-4000-8000-000000000004","role":"authenticated"}',true);

select throws_ok(
  $$ select public.set_player_nickname('eeeeeeee-5000-4000-8000-000000000001','Ajeno') $$,
  'KR041',
  'player_not_editable: eeeeeeee-5000-4000-8000-000000000001',
  'una cuenta ajena no edita el apodo'
);

select set_config('request.jwt.claims','{"sub":"cccccccc-5000-4000-8000-000000000003","role":"authenticated"}',true);

select throws_ok(
  $$ select public.set_player_nickname('eeeeeeee-5000-4000-8000-000000000003','Capitan') $$,
  'KR041',
  'player_not_editable: eeeeeeee-5000-4000-8000-000000000003',
  'el capitán no edita el apodo de un compañero'
);

-- El largo y el vacío se validan sobre la fila propia.
select set_config('request.jwt.claims','{"sub":"bbbbbbbb-5000-4000-8000-000000000002","role":"authenticated"}',true);

select throws_ok(
  $$ select public.set_player_nickname('eeeeeeee-5000-4000-8000-000000000001', repeat('x', 31)) $$,
  'KR099',
  'nickname_invalid',
  'un apodo de más de 30 caracteres se rechaza'
);

select lives_ok(
  $$ select public.set_player_nickname('eeeeeeee-5000-4000-8000-000000000001','') $$,
  'el apodo se puede borrar con vacío'
);

-- El techo del torneo.
select set_config('request.jwt.claims','{"sub":"aaaaaaaa-5000-4000-8000-000000000001","role":"authenticated"}',true);

select throws_ok(
  $$ select public.set_player_nickname('eeeeeeee-5000-4000-8000-000000000004','Tarde') $$,
  'KR098',
  'tournament_closed: 66666666-5555-4555-8555-555555555555',
  'un torneo terminado no admite apodos nuevos'
);

select * from finish();

rollback;
