-- El plantel respeta el techo del torneo: un torneo `finished` no admite alta, corrección ni baja.
--
-- Normativo: docs/SCOPE-V1.md §10 — «El techo es el estado del torneo: un torneo `finished` ya no
-- se edita». La misma regla que ya cierra el nombre del equipo, el gorro y las imágenes (`KR098`)
-- ahora cierra también `create_player`, `update_player` y `delete_player`.
--
-- Lo que se prueba: el torneo abierto sigue editable y el cerrado rechaza las tres escrituras
-- antes de validar el plantel, así el error que se explica es el cierre y no una regla de gorro.

begin;

select plan(6);

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('00000000-0000-0000-0000-000000000000','aaaaaaaa-3000-4000-8000-000000000001','authenticated','authenticated','duena-plantel@example.test','',now(),'{"provider":"email","providers":["email"]}','{"full_name":"Dueña"}',now(),now());

insert into public.tournaments (id, slug, name, category, format, status, is_public, owner_id)
values
  ('11111111-3333-4333-8333-333333333333','plantel-cerrado','Plantel cerrado','mixed','round_robin','finished',true,'aaaaaaaa-3000-4000-8000-000000000001'),
  ('44444444-3333-4333-8333-333333333333','plantel-abierto','Plantel abierto','mixed','round_robin','published',true,'aaaaaaaa-3000-4000-8000-000000000001');

insert into public.teams (id, tournament_id, name) values
  ('dddddddd-3333-4333-8333-333333333331','11111111-3333-4333-8333-333333333333','Tiburones'),
  ('dddddddd-3333-4333-8333-333333333332','44444444-3333-4333-8333-333333333333','Delfines');

insert into public.players (id, tournament_id, team_id, first_name, cap_number, category) values
  ('eeeeeeee-3333-4333-8333-333333333331','11111111-3333-4333-8333-333333333333','dddddddd-3333-4333-8333-333333333331','Ana',4,'Elite Femenina'),
  ('eeeeeeee-3333-4333-8333-333333333332','44444444-3333-4333-8333-333333333333','dddddddd-3333-4333-8333-333333333332','Bruno',5,'Elite Masculina');

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"aaaaaaaa-3000-4000-8000-000000000001","role":"authenticated"}',true);

-- El torneo abierto sigue aceptando las tres escrituras.
select lives_ok(
  $$ select public.create_player('44444444-3333-4333-8333-333333333333','dddddddd-3333-4333-8333-333333333332','Carla','Méndez',6,'Sub 19 Femenina') $$,
  'en un torneo abierto se sigue dando de alta'
);

select lives_ok(
  $$ select public.update_player('eeeeeeee-3333-4333-8333-333333333332','dddddddd-3333-4333-8333-333333333332','Bruno','Sosa',5,'Elite Masculina',false,false,'enabled') $$,
  'en un torneo abierto se sigue corrigiendo'
);

-- El torneo terminado rechaza el alta, la corrección y la baja con el mismo código que el resto
-- del autoservicio.
select throws_ok(
  $$ select public.create_player('11111111-3333-4333-8333-333333333333','dddddddd-3333-4333-8333-333333333331','Carla','Méndez',6,'Sub 19 Femenina') $$,
  'KR098',
  'tournament_closed: 11111111-3333-4333-8333-333333333333',
  'un torneo terminado no admite altas de deportistas'
);

select throws_ok(
  $$ select public.update_player('eeeeeeee-3333-4333-8333-333333333331','dddddddd-3333-4333-8333-333333333331','Ana','Gómez',4,'Elite Femenina',false,false,'enabled') $$,
  'KR098',
  'tournament_closed: 11111111-3333-4333-8333-333333333333',
  'un torneo terminado no admite correcciones'
);

select throws_ok(
  $$ select public.delete_player('eeeeeeee-3333-4333-8333-333333333331') $$,
  'KR098',
  'tournament_closed: 11111111-3333-4333-8333-333333333333',
  'un torneo terminado no admite bajas'
);

select is(
  (select count(*) from public.players where tournament_id = '11111111-3333-4333-8333-333333333333'),
  1::bigint,
  'la baja rechazada no borró la fila del plantel'
);

select * from finish();

rollback;
