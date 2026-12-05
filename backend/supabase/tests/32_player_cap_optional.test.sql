-- El gorro es opcional al asignar un deportista a un equipo.
--
-- Normativo: docs/SCOPE-V1.md §2 — el plantel conserva el gorro único dentro del equipo; lo que
-- cambia es la obligatoriedad. El pedido del usuario: el equipo se arma antes de saber los números.
--
-- Lo que se prueba: el alta con equipo y sin gorro se acepta, varios pendientes conviven, el rango
-- sigue validándose cuando hay número, el repetido se rechaza y el autoservicio puede dejarlo vacío.

begin;

select plan(7);

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('00000000-0000-0000-0000-000000000000','aaaaaaaa-4000-4000-8000-000000000001','authenticated','authenticated','duena-gorro@example.test','',now(),'{"provider":"email","providers":["email"]}','{"full_name":"Dueña"}',now(),now());

insert into public.tournaments (id, slug, name, category, format, status, is_public, owner_id, squad_max, lineup_max)
values
  ('11111111-4444-4444-8444-444444444444','gorro-opcional','Gorro opcional','mixed','round_robin','published',true,'aaaaaaaa-4000-4000-8000-000000000001',12,10);

insert into public.teams (id, tournament_id, name) values
  ('dddddddd-4444-4444-8444-444444444441','11111111-4444-4444-8444-444444444444','Tiburones');

insert into public.players (id, tournament_id, team_id, first_name, cap_number, category) values
  ('eeeeeeee-4444-4444-8444-444444444441','11111111-4444-4444-8444-444444444444','dddddddd-4444-4444-8444-444444444441','Ana',5,'Elite Femenina');

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"aaaaaaaa-4000-4000-8000-000000000001","role":"authenticated"}',true);

select lives_ok(
  $$ select public.create_player('11111111-4444-4444-8444-444444444444','dddddddd-4444-4444-8444-444444444441','Bruno','Sosa',null,'Sub 19 Masculina') $$,
  'un deportista se suma al equipo sin número de gorro'
);

select lives_ok(
  $$ select public.create_player('11111111-4444-4444-8444-444444444444','dddddddd-4444-4444-8444-444444444441','Carla','Méndez',null,'Sub 19 Femenina') $$,
  'varios deportistas pueden tener el gorro pendiente en el mismo equipo'
);

select throws_ok(
  $$ select public.create_player('11111111-4444-4444-8444-444444444444','dddddddd-4444-4444-8444-444444444441','Diego','Ferreyra',0,'Sub 24 Masculina') $$,
  'KR061',
  'cap_number_invalid',
  'si el gorro viene, el rango 1..99 se sigue validando'
);

select throws_ok(
  $$ select public.create_player('11111111-4444-4444-8444-444444444444','dddddddd-4444-4444-8444-444444444441','Diego','Ferreyra',100,'Sub 24 Masculina') $$,
  'KR061',
  'cap_number_invalid',
  'el gorro fuera de rango se rechaza'
);

select throws_ok(
  $$ select public.create_player('11111111-4444-4444-8444-444444444444','dddddddd-4444-4444-8444-444444444441','Diego','Ferreyra',5,'Sub 24 Masculina') $$,
  'KR062',
  'cap_number_taken: 5',
  'el gorro repetido dentro del equipo se sigue rechazando'
);

select lives_ok(
  $$ select public.set_player_cap('eeeeeeee-4444-4444-8444-444444444441',null) $$,
  'el autoservicio del equipo puede dejar el gorro pendiente'
);

select is(
  (select cap_number from public.players where id = 'eeeeeeee-4444-4444-8444-444444444441'),
  null::smallint,
  'el gorro queda vacío en la fila'
);

select * from finish();

rollback;
