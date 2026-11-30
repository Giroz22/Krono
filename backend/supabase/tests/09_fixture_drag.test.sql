-- Mover equipos entre cruces: public.swap_match_teams.
begin;

select plan(14);

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('00000000-0000-0000-0000-000000000000','aaaaaaaa-1111-1111-1111-111111111111','authenticated','authenticated','owner@example.test','',now(),'{"provider":"email","providers":["email"]}','{"full_name":"Dueña Test"}',now(),now()),
  ('00000000-0000-0000-0000-000000000000','bbbbbbbb-2222-2222-2222-222222222222','authenticated','authenticated','outsider@example.test','',now(),'{"provider":"email","providers":["email"]}','{"full_name":"Ajena Test"}',now(),now());

insert into public.tournaments (id, slug, name, category, format, status, is_public, owner_id)
values ('11111111-1111-1111-1111-111111111111','arrastre','Arrastre','mixed','round_robin','draft',false,'aaaaaaaa-1111-1111-1111-111111111111');

insert into public.teams (id, tournament_id, name) values
  ('d0000000-0000-4000-8000-000000000001','11111111-1111-1111-1111-111111111111','Alfa'),
  ('d0000000-0000-4000-8000-000000000002','11111111-1111-1111-1111-111111111111','Bravo'),
  ('d0000000-0000-4000-8000-000000000003','11111111-1111-1111-1111-111111111111','Charlie'),
  ('d0000000-0000-4000-8000-000000000004','11111111-1111-1111-1111-111111111111','Delta');

insert into public.matches (id, tournament_id, phase, round, slot, home_team_id, away_team_id) values
  ('cccccccc-0000-4000-8000-000000000001','11111111-1111-1111-1111-111111111111','round_robin',1,1,'d0000000-0000-4000-8000-000000000001','d0000000-0000-4000-8000-000000000002'),
  ('cccccccc-0000-4000-8000-000000000002','11111111-1111-1111-1111-111111111111','round_robin',1,2,'d0000000-0000-4000-8000-000000000003','d0000000-0000-4000-8000-000000000004');

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"aaaaaaaa-1111-1111-1111-111111111111","role":"authenticated"}',true);

select has_function('public','swap_match_teams',array['uuid','text','uuid','text'],'existe swap_match_teams');

select lives_ok(
  $$ select public.swap_match_teams('cccccccc-0000-4000-8000-000000000001','away','cccccccc-0000-4000-8000-000000000002','home') $$,
  'el organizador intercambia dos equipos'
);

select is(
  (select away_team_id from public.matches where id = 'cccccccc-0000-4000-8000-000000000001'),
  'd0000000-0000-4000-8000-000000000003'::uuid,
  'el equipo del segundo cruce llegó al primero'
);

select is(
  (select home_team_id from public.matches where id = 'cccccccc-0000-4000-8000-000000000002'),
  'd0000000-0000-4000-8000-000000000002'::uuid,
  'el equipo del primer cruce llegó al segundo'
);

-- Cambiar de lado dentro del mismo cruce es válido: no enfrenta a nadie consigo mismo.
select lives_ok(
  $$ select public.swap_match_teams('cccccccc-0000-4000-8000-000000000001','home','cccccccc-0000-4000-8000-000000000001','away') $$,
  'intercambiar los dos lados del mismo cruce cambia la localía'
);

-- Un movimiento que dejaría un equipo contra sí mismo se rechaza. Las filas se cargan como dueño
-- de la base: `matches` no tiene política de escritura.
reset role;
insert into public.matches (id, tournament_id, phase, round, slot, home_team_id, away_team_id) values
  ('cccccccc-0000-4000-8000-000000000003','11111111-1111-1111-1111-111111111111','round_robin',2,1,'d0000000-0000-4000-8000-000000000001','d0000000-0000-4000-8000-000000000002'),
  ('cccccccc-0000-4000-8000-000000000004','11111111-1111-1111-1111-111111111111','round_robin',2,2,'d0000000-0000-4000-8000-000000000002','d0000000-0000-4000-8000-000000000003');

select throws_ok(
  $$ select public.swap_match_teams('cccccccc-0000-4000-8000-000000000003','home','cccccccc-0000-4000-8000-000000000004','home') $$,
  'KR053',
  'same_team',
  'mover un equipo sobre su propio rival deja un equipo contra sí mismo'
);

delete from public.matches
where id in ('cccccccc-0000-4000-8000-000000000003','cccccccc-0000-4000-8000-000000000004');

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"aaaaaaaa-1111-1111-1111-111111111111","role":"authenticated"}',true);

select throws_ok(
  $$ select public.swap_match_teams('cccccccc-0000-4000-8000-000000000001','middle','cccccccc-0000-4000-8000-000000000002','home') $$,
  'KR055',
  'slot_invalid',
  'un lado que no es home ni away se rechaza'
);

select throws_ok(
  $$ select public.swap_match_teams('99999999-9999-9999-9999-999999999999','home','cccccccc-0000-4000-8000-000000000002','home') $$,
  'KR050',
  'match_not_found: 99999999-9999-9999-9999-999999999999',
  'un cruce inexistente responde KR050'
);

select set_config('request.jwt.claims','{"sub":"bbbbbbbb-2222-2222-2222-222222222222","role":"authenticated"}',true);

select throws_ok(
  $$ select public.swap_match_teams('cccccccc-0000-4000-8000-000000000001','away','cccccccc-0000-4000-8000-000000000002','home') $$,
  'KR013',
  'tournament_not_editable: 11111111-1111-1111-1111-111111111111',
  'quien no administra no mueve equipos'
);

reset role;
select set_config('request.jwt.claims','',true);
update public.matches set home_score = 1, away_score = 0 where id = 'cccccccc-0000-4000-8000-000000000002';

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"aaaaaaaa-1111-1111-1111-111111111111","role":"authenticated"}',true);

select throws_ok(
  $$ select public.swap_match_teams('cccccccc-0000-4000-8000-000000000001','away','cccccccc-0000-4000-8000-000000000002','home') $$,
  'KR051',
  'match_locked',
  'un cruce con resultado no se toca'
);

-- Un lado derivado (siembra en el cuadro) no se arrastra.
reset role;
insert into public.matches (id, tournament_id, phase, round, slot, home_label, away_label) values
  ('cccccccc-0000-4000-8000-000000000003','11111111-1111-1111-1111-111111111111','playoff',1,1,'1º Grupo A','2º Grupo B');

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"aaaaaaaa-1111-1111-1111-111111111111","role":"authenticated"}',true);

select throws_ok(
  $$ select public.swap_match_teams('cccccccc-0000-4000-8000-000000000003','home','cccccccc-0000-4000-8000-000000000001','home') $$,
  'KR056',
  'slot_derived',
  'una siembra del cuadro no se mueve a mano'
);

-- Torneos distintos.
reset role;
insert into public.tournaments (id, slug, name, category, format, owner_id)
values ('22222222-2222-2222-2222-222222222222','otro-torneo','Otro Torneo','mixed','round_robin','aaaaaaaa-1111-1111-1111-111111111111');

insert into public.matches (id, tournament_id, phase, round, slot, home_team_id) values
  ('cccccccc-0000-4000-8000-000000000009','22222222-2222-2222-2222-222222222222','round_robin',1,1,'d0000000-0000-4000-8000-000000000001');

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"aaaaaaaa-1111-1111-1111-111111111111","role":"authenticated"}',true);

select throws_ok(
  $$ select public.swap_match_teams('cccccccc-0000-4000-8000-000000000001','home','cccccccc-0000-4000-8000-000000000009','home') $$,
  'KR054',
  'matches_different_tournament',
  'no se mueven equipos entre torneos distintos'
);

reset role;
select set_config('request.jwt.claims','',true);
set local role anon;

select throws_ok(
  $$ select public.swap_match_teams('cccccccc-0000-4000-8000-000000000001','home','cccccccc-0000-4000-8000-000000000002','home') $$,
  '42501',
  null,
  'anon no puede mover equipos'
);

reset role;
select set_config('request.jwt.claims','',true);
set local role authenticated;
select set_config('request.jwt.claims','{"role":"authenticated"}',true);

select throws_ok(
  $$ select public.swap_match_teams('cccccccc-0000-4000-8000-000000000001','home','cccccccc-0000-4000-8000-000000000002','home') $$,
  'KR012',
  'not_authenticated',
  'authenticated sin sub no tiene actor'
);

select * from finish();
rollback;
