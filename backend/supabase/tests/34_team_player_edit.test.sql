-- El equipo corrige la información de su plantel: nombre, gorro, categoría, apodo y capitanías.
--
-- Normativo: docs/SCOPE-V1.md §10 — el capitán, el vice y el delegado administran su equipo; no
-- dan de alta ni de baja, pero corrigen a quienes ya están. El torneo conserva el control total y
-- un torneo `finished` no se edita.
--
-- Lo que se prueba: el capitán edita a un compañero, no puede tocar otro equipo, el apodo se
-- valida, el estado y el equipo no cambian, y el techo del torneo rechaza.

begin;

select plan(8);

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('00000000-0000-0000-0000-000000000000','aaaaaaaa-6000-4000-8000-000000000001','authenticated','authenticated','duena-equipo@example.test','',now(),'{"provider":"email","providers":["email"]}','{"full_name":"Dueña"}',now(),now()),
  ('00000000-0000-0000-0000-000000000000','bbbbbbbb-6000-4000-8000-000000000002','authenticated','authenticated','capitan-equipo@example.test','',now(),'{"provider":"email","providers":["email"]}','{"full_name":"Capitán"}',now(),now()),
  ('00000000-0000-0000-0000-000000000000','cccccccc-6000-4000-8000-000000000003','authenticated','authenticated','ajena-equipo@example.test','',now(),'{"provider":"email","providers":["email"]}','{"full_name":"Ajena"}',now(),now());

insert into public.tournaments (id, slug, name, category, format, status, is_public, owner_id)
values
  ('11111111-6666-4666-8666-666666666666','equipo-plantel','Equipo y plantel','mixed','round_robin','published',true,'aaaaaaaa-6000-4000-8000-000000000001'),
  ('77777777-6666-4666-8666-666666666666','equipo-cerrado','Equipo cerrado','mixed','round_robin','finished',true,'aaaaaaaa-6000-4000-8000-000000000001');

insert into public.teams (id, tournament_id, name) values
  ('dddddddd-6666-4666-8666-666666666661','11111111-6666-4666-8666-666666666666','Tiburones'),
  ('dddddddd-6666-4666-8666-666666666662','11111111-6666-4666-8666-666666666666','Delfines'),
  ('dddddddd-6666-4666-8666-666666666663','77777777-6666-4666-8666-666666666666','Orcas');

insert into public.players (id, tournament_id, team_id, first_name, cap_number, category, user_id, is_captain) values
  ('eeeeeeee-6000-4000-8000-000000000001','11111111-6666-4666-8666-666666666666','dddddddd-6666-4666-8666-666666666661','Carla',5,'Elite Femenina',null,false),
  ('eeeeeeee-6000-4000-8000-000000000002','11111111-6666-4666-8666-666666666666','dddddddd-6666-4666-8666-666666666661','Bruno',4,'Elite Masculina','bbbbbbbb-6000-4000-8000-000000000002',true),
  ('eeeeeeee-6000-4000-8000-000000000003','11111111-6666-4666-8666-666666666666','dddddddd-6666-4666-8666-666666666662','Diego',4,'Elite Masculina','cccccccc-6000-4000-8000-000000000003',false),
  ('eeeeeeee-6000-4000-8000-000000000004','77777777-6666-4666-8666-666666666666','dddddddd-6666-4666-8666-666666666663','Eva',4,'Elite Femenina',null,false);

-- El capitán corrige a una compañera de su equipo.
select set_config('request.jwt.claims','{"sub":"bbbbbbbb-6000-4000-8000-000000000002","role":"authenticated"}',true);

select lives_ok(
  $$ select public.update_team_player('eeeeeeee-6000-4000-8000-000000000001','Carla María','Méndez',7,'Sub 19 Femenina','Pulpo',false,false) $$,
  'el capitán corrige nombre, gorro, categoría y apodo de una compañera'
);

select is(
  (select first_name from public.players where id = 'eeeeeeee-6000-4000-8000-000000000001'),
  'Carla María',
  'el nombre queda guardado'
);

select is(
  (select nickname from public.players where id = 'eeeeeeee-6000-4000-8000-000000000001'),
  'Pulpo',
  'el apodo queda guardado'
);

select is(
  (select team_id = 'dddddddd-6666-4666-8666-666666666661' and status = 'enabled'
   from public.players where id = 'eeeeeeee-6000-4000-8000-000000000001'),
  true,
  'la corrección no mueve de equipo ni cambia el estado'
);

-- Un capitán de otro equipo no toca este plantel.
select set_config('request.jwt.claims','{"sub":"cccccccc-6000-4000-8000-000000000003","role":"authenticated"}',true);

select throws_ok(
  $$ select public.update_team_player('eeeeeeee-6000-4000-8000-000000000001','Intrusa','Méndez',8,'Sub 19 Femenina',null,false,false) $$,
  'KR041',
  'player_not_editable: eeeeeeee-6000-4000-8000-000000000001',
  'un capitán ajeno no edita el plantel'
);

-- El largo del apodo se valida igual que en la puerta de la ficha.
select set_config('request.jwt.claims','{"sub":"bbbbbbbb-6000-4000-8000-000000000002","role":"authenticated"}',true);

select throws_ok(
  $$ select public.update_team_player('eeeeeeee-6000-4000-8000-000000000001','Carla','Méndez',7,'Sub 19 Femenina',repeat('x', 31),false,false) $$,
  'KR099',
  'nickname_invalid',
  'un apodo de más de 30 caracteres se rechaza'
);

select lives_ok(
  $$ select public.update_team_player('eeeeeeee-6000-4000-8000-000000000001','Carla María','Méndez',7,'Sub 19 Femenina','Pulpo',false,true) $$,
  'el capitán marca a su vice'
);

-- El techo del torneo.
select set_config('request.jwt.claims','{"sub":"aaaaaaaa-6000-4000-8000-000000000001","role":"authenticated"}',true);

select throws_ok(
  $$ select public.update_team_player('eeeeeeee-6000-4000-8000-000000000004','Eva','Ruiz',5,'Elite Femenina',null,false,false) $$,
  'KR098',
  'tournament_closed: 77777777-6666-4666-8666-666666666666',
  'un torneo terminado no admite correcciones del equipo'
);

select * from finish();

rollback;
