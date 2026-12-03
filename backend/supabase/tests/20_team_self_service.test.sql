-- Autoservicio del equipo: el gorro de sus jugadores y el techo del torneo cerrado.
--
-- Normativo: docs/SCOPE-V1.md §10 — el capitán y el vice cambian el gorro de su plantel; el
-- deportista vinculado cambia el suyo; un torneo `finished` ya no se edita. La RLS no se afloja:
-- la escritura entra por una función angosta (`set_player_cap`), no por `update_player`.
--
-- Lo que se prueba: la función existe, el permiso por equipo manda, la regla del gorro único se
-- reusa, la persona vinculada puede lo suyo, y el torneo terminado cierra nombre, gorro e imágenes.

begin;

select plan(13);

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('00000000-0000-0000-0000-000000000000','a2000000-0000-4000-8000-000000000001','authenticated','authenticated','duena@example.test','',now(),'{"provider":"email","providers":["email"]}','{"full_name":"Dueña"}',now(),now()),
  ('00000000-0000-0000-0000-000000000000','b2000000-0000-4000-8000-000000000002','authenticated','authenticated','capitan@example.test','',now(),'{"provider":"email","providers":["email"]}','{"full_name":"Capitán"}',now(),now()),
  ('00000000-0000-0000-0000-000000000000','c2000000-0000-4000-8000-000000000003','authenticated','authenticated','jugadora@example.test','',now(),'{"provider":"email","providers":["email"]}','{"full_name":"Jugadora"}',now(),now()),
  ('00000000-0000-0000-0000-000000000000','d2000000-0000-4000-8000-000000000004','authenticated','authenticated','ajena@example.test','',now(),'{"provider":"email","providers":["email"]}','{"full_name":"Ajena"}',now(),now());

insert into public.tournaments (id, slug, name, category, format, status, is_public, owner_id)
values ('11111111-2222-4111-8111-111111111112','autoservicio','Torneo con autoservicio','mixed','round_robin','published',true,'a2000000-0000-4000-8000-000000000001');

insert into public.teams (id, tournament_id, name, created_by)
values ('22222222-3333-4222-8222-222222222222','11111111-2222-4111-8111-111111111112','Tiburones','a2000000-0000-4000-8000-000000000001');

insert into public.players (id, tournament_id, team_id, first_name, cap_number, is_captain, user_id)
values
  ('33333333-4444-4333-8333-333333333332','11111111-2222-4111-8111-111111111112','22222222-3333-4222-8222-222222222222','Capitán',4,true,'b2000000-0000-4000-8000-000000000002'),
  ('33333333-4444-4333-8333-333333333333','11111111-2222-4111-8111-111111111112','22222222-3333-4222-8222-222222222222','Jugadora',5,false,'c2000000-0000-4000-8000-000000000003');

select has_function('public','set_player_cap',array['uuid','integer'],'existe set_player_cap');
select has_function('app','tournament_open',array['uuid'],'existe app.tournament_open');

-- El capitán, con su cuenta vinculada, corrige el nombre del equipo y el gorro de su plantel.
select set_config('request.jwt.claims','{"sub":"b2000000-0000-4000-8000-000000000002","role":"authenticated"}',true);

select lives_ok(
  $$ select public.update_team('22222222-3333-4222-8222-222222222222','Tiburones Azules') $$,
  'el capitán corrige el nombre de su equipo'
);
select is(
  (select name from public.teams where id = '22222222-3333-4222-8222-222222222222'),
  'Tiburones Azules',
  'el nombre queda guardado'
);

select lives_ok(
  $$ select public.set_player_cap('33333333-4444-4333-8333-333333333333',7) $$,
  'el capitán cambia el gorro de una jugadora de su equipo'
);
select is(
  (select cap_number from public.players where id = '33333333-4444-4333-8333-333333333333'),
  7::smallint,
  'el gorro queda guardado'
);

select throws_ok(
  $$ select public.set_player_cap('33333333-4444-4333-8333-333333333333',4) $$,
  'KR062',
  'cap_number_taken: 4',
  'el gorro que ya usa otra persona del equipo se rechaza'
);

-- Una cuenta ajena no toca el plantel de nadie.
select set_config('request.jwt.claims','{"sub":"d2000000-0000-4000-8000-000000000004","role":"authenticated"}',true);

select throws_ok(
  $$ select public.set_player_cap('33333333-4444-4333-8333-333333333333',8) $$,
  'KR041',
  'player_not_editable: 33333333-4444-4333-8333-333333333333',
  'una cuenta ajena no cambia el gorro'
);

-- La persona vinculada cambia el suyo sin ser capitana.
select set_config('request.jwt.claims','{"sub":"c2000000-0000-4000-8000-000000000003","role":"authenticated"}',true);

select lives_ok(
  $$ select public.set_player_cap('33333333-4444-4333-8333-333333333333',9) $$,
  'la jugadora vinculada cambia su propio gorro'
);
select is(
  (select cap_number from public.players where id = '33333333-4444-4333-8333-333333333333'),
  9::smallint,
  'su gorro queda guardado'
);

-- El techo: un torneo terminado ya no se edita, ni el nombre ni el gorro ni las imágenes.
update public.tournaments set status = 'finished' where id = '11111111-2222-4111-8111-111111111112';

select set_config('request.jwt.claims','{"sub":"b2000000-0000-4000-8000-000000000002","role":"authenticated"}',true);

select throws_ok(
  $$ select public.set_player_cap('33333333-4444-4333-8333-333333333333',10) $$,
  'KR098',
  'tournament_closed: 11111111-2222-4111-8111-111111111112',
  'el torneo terminado no deja cambiar el gorro'
);

select throws_ok(
  $$ select public.update_team('22222222-3333-4222-8222-222222222222','Tiburones del Sur') $$,
  'KR098',
  'tournament_closed: 11111111-2222-4111-8111-111111111112',
  'el torneo terminado no deja cambiar el nombre del equipo'
);

select throws_ok(
  $$ select public.set_team_banner('22222222-3333-4222-8222-222222222222','22222222-3333-4222-8222-222222222222/banner.png') $$,
  'KR098',
  'tournament_closed: 11111111-2222-4111-8111-111111111112',
  'el torneo terminado no deja cambiar el banner del equipo'
);

select * from finish();
rollback;
