-- Operación en vivo: reloj del servidor y eventos de solo agregado.
begin;

select plan(42);

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('00000000-0000-0000-0000-000000000000','aaaaaaaa-1111-1111-1111-111111111111','authenticated','authenticated','owner@example.test','',now(),'{"provider":"email","providers":["email"]}','{"full_name":"Dueña Test"}',now(),now()),
  ('00000000-0000-0000-0000-000000000000','bbbbbbbb-2222-2222-2222-222222222222','authenticated','authenticated','outsider@example.test','',now(),'{"provider":"email","providers":["email"]}','{"full_name":"Ajena Test"}',now(),now());

insert into public.tournaments (id, slug, name, category, format, status, is_public, owner_id)
values
  ('11111111-1111-1111-1111-111111111111','vivo','Vivo','mixed','round_robin','draft',false,'aaaaaaaa-1111-1111-1111-111111111111'),
  ('22222222-2222-2222-2222-222222222222','publicado','Publicado','mixed','round_robin','published',true,'aaaaaaaa-1111-1111-1111-111111111111');

insert into public.teams (id, tournament_id, name) values
  ('d0000000-0000-4000-8000-000000000001','11111111-1111-1111-1111-111111111111','Alfa'),
  ('d0000000-0000-4000-8000-000000000002','11111111-1111-1111-1111-111111111111','Bravo'),
  ('d0000000-0000-4000-8000-000000000003','22222222-2222-2222-2222-222222222222','Charlie'),
  ('d0000000-0000-4000-8000-000000000004','22222222-2222-2222-2222-222222222222','Delta');

insert into public.players (id, tournament_id, team_id, first_name, cap_number) values
  ('f0000000-0000-4000-8000-000000000001','11111111-1111-1111-1111-111111111111','d0000000-0000-4000-8000-000000000001','Ana',7),
  ('f0000000-0000-4000-8000-000000000002','11111111-1111-1111-1111-111111111111','d0000000-0000-4000-8000-000000000002','Bruno',7);

-- Dos piletas: la mesa lleva un partido por cancha a la vez.
insert into public.tournament_courts (id, tournament_id, name, position) values
  ('e0000000-0000-4000-8000-000000000001','11111111-1111-1111-1111-111111111111','Piscina 1',1),
  ('e0000000-0000-4000-8000-000000000002','11111111-1111-1111-1111-111111111111','Piscina 2',2);

insert into public.matches (id, tournament_id, phase, round, slot, court_id, home_team_id, away_team_id) values
  ('cccccccc-0000-4000-8000-000000000001','11111111-1111-1111-1111-111111111111','round_robin',1,1,'e0000000-0000-4000-8000-000000000001','d0000000-0000-4000-8000-000000000001','d0000000-0000-4000-8000-000000000002'),
  ('cccccccc-0000-4000-8000-000000000002','11111111-1111-1111-1111-111111111111','round_robin',1,2,'e0000000-0000-4000-8000-000000000001','d0000000-0000-4000-8000-000000000002','d0000000-0000-4000-8000-000000000001'),
  ('cccccccc-0000-4000-8000-000000000003','22222222-2222-2222-2222-222222222222','round_robin',1,1,null,'d0000000-0000-4000-8000-000000000003','d0000000-0000-4000-8000-000000000004'),
  ('cccccccc-0000-4000-8000-000000000004','11111111-1111-1111-1111-111111111111','round_robin',1,3,'e0000000-0000-4000-8000-000000000002','d0000000-0000-4000-8000-000000000001','d0000000-0000-4000-8000-000000000002'),
  ('cccccccc-0000-4000-8000-000000000005','22222222-2222-2222-2222-222222222222','round_robin',1,2,null,'d0000000-0000-4000-8000-000000000003','d0000000-0000-4000-8000-000000000004');

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"aaaaaaaa-1111-1111-1111-111111111111","role":"authenticated"}',true);

select has_table('public','match_events','existe la tabla de eventos');
select has_column('public','matches','clock_state','matches tiene estado de reloj');
select has_function('public','start_match',array['uuid'],'existe start_match');
select has_function('public','record_match_event',array['uuid','public.match_event_kind','uuid','uuid','smallint','text','boolean','text','boolean','smallint','uuid','bigint','smallint'],'existe record_match_event');
select has_function('public','annul_match_event',array['uuid','text'],'existe annul_match_event');
select has_function('public','match_clock',array['uuid'],'existe match_clock');

select lives_ok(
  $$ select public.start_match('cccccccc-0000-4000-8000-000000000001') $$,
  'la mesa arranca el reloj'
);

select is(
  (select clock_state from public.matches where id = 'cccccccc-0000-4000-8000-000000000001'),
  'running'::public.match_clock_state,
  'el partido queda corriendo'
);

select is(
  (select period from public.matches where id = 'cccccccc-0000-4000-8000-000000000001'),
  1::smallint,
  'arranca en el primer período'
);

select ok(
  (select started_at is not null from public.matches where id = 'cccccccc-0000-4000-8000-000000000001'),
  'el arranque queda sellado'
);

-- Otra cancha, otro reloj: el torneo deja de ser el límite y pasa a serlo la cancha.
select lives_ok(
  $$ select public.start_match('cccccccc-0000-4000-8000-000000000004') $$,
  'la mesa arranca un segundo partido en otra cancha del mismo torneo'
);

select is(
  (select count(*)::int from public.matches
    where tournament_id = '11111111-1111-1111-1111-111111111111' and clock_state = 'running'),
  2,
  'dos canchas llevan dos relojes a la vez'
);

select throws_ok(
  $$ select public.start_match('cccccccc-0000-4000-8000-000000000002') $$,
  'KR071',
  'match_already_running',
  'no se opera un segundo partido en la cancha que ya tiene el reloj corriendo'
);

-- Sin cancha no hay manera de afirmar que son lugares distintos: comparten un mismo lugar.
select lives_ok(
  $$ select public.start_match('cccccccc-0000-4000-8000-000000000003') $$,
  'el partido sin cancha de otro torneo arranca'
);

select throws_ok(
  $$ select public.start_match('cccccccc-0000-4000-8000-000000000005') $$,
  'KR071',
  'match_already_running',
  'dos partidos sin cancha tampoco corren juntos'
);

-- El reloj es del servidor: pasan 120 ms y el tiempo reportado también.
select pg_sleep(0.12);
select ok(
  (select elapsed_ms from public.match_clock('cccccccc-0000-4000-8000-000000000001')) >= 100,
  'el reloj corre solo, sin que el cliente lo empuje'
);

select lives_ok(
  $$ select public.record_match_event('cccccccc-0000-4000-8000-000000000001','goal','d0000000-0000-4000-8000-000000000001','f0000000-0000-4000-8000-000000000001') $$,
  'se registra un gol con jugador'
);

select is(
  (select count(*)::int from public.match_events where match_id = 'cccccccc-0000-4000-8000-000000000001' and kind = 'goal'),
  1,
  'el gol queda en el registro'
);

select ok(
  (select clock_ms > 0 from public.match_events where match_id = 'cccccccc-0000-4000-8000-000000000001'),
  'el evento queda sellado con el tiempo de partido'
);

select throws_ok(
  $$ select public.record_match_event('cccccccc-0000-4000-8000-000000000001','goal','d0000000-0000-4000-8000-000000000001','f0000000-0000-4000-8000-000000000002') $$,
  'KR076',
  'event_invalid',
  'un jugador de otro equipo no puede marcar'
);

-- La falta dice cuál de las 24 infracciones es (17.7.1) y el árbitro marca penal y expulsión.
select lives_ok(
  $$ select public.record_match_event('cccccccc-0000-4000-8000-000000000001','foul','d0000000-0000-4000-8000-000000000002',null,null,null,true,'16.3.8',false,null) $$,
  'una falta se registra con su infracción y la decisión del árbitro'
);

select throws_ok(
  $$ select public.record_match_event('cccccccc-0000-4000-8000-000000000001','foul','d0000000-0000-4000-8000-000000000002') $$,
  'KR076',
  'event_invalid',
  'una falta sin infracción ni descripción se rechaza'
);

select lives_ok(
  $$ select public.record_match_event('cccccccc-0000-4000-8000-000000000001','foul','d0000000-0000-4000-8000-000000000002',null,null,'Empujón en la boya') $$,
  'una falta descrita con palabras de la mesa se registra sin infracción del catálogo'
);

select throws_ok(
  $$ select public.record_match_event('cccccccc-0000-4000-8000-000000000001','penalty','d0000000-0000-4000-8000-000000000002',null,3::smallint) $$,
  'KR076',
  'event_invalid',
  'un penal de 3 minutos no existe (17.3: 1, 2 o 5)'
);

select lives_ok(
  $$ select public.record_match_event('cccccccc-0000-4000-8000-000000000001','penalty','d0000000-0000-4000-8000-000000000002','f0000000-0000-4000-8000-000000000002',2::smallint) $$,
  'un penal de 2 minutos se registra'
);

select lives_ok(
  $$ select public.pause_match('cccccccc-0000-4000-8000-000000000001') $$,
  'la mesa pausa el reloj'
);

select is(
  (select clock_state from public.matches where id = 'cccccccc-0000-4000-8000-000000000001'),
  'paused'::public.match_clock_state,
  'el partido queda pausado'
);

select is(
  (select running_since from public.matches where id = 'cccccccc-0000-4000-8000-000000000001'),
  null,
  'pausado no tiene marca de arranque'
);

select lives_ok(
  $$ select public.start_match('cccccccc-0000-4000-8000-000000000001') $$,
  'se reanuda con el mismo control'
);

select lives_ok(
  $$ select public.next_period('cccccccc-0000-4000-8000-000000000001') $$,
  'se pasa al segundo período'
);

select is(
  (select period from public.matches where id = 'cccccccc-0000-4000-8000-000000000001'),
  2::smallint,
  'el período queda en dos'
);

select lives_ok(
  $$ select public.finish_match('cccccccc-0000-4000-8000-000000000001') $$,
  'la mesa cierra el partido'
);

select is(
  (select home_score::int from public.matches where id = 'cccccccc-0000-4000-8000-000000000001'),
  1,
  'el marcador se sella con los goles del local'
);

select is(
  (select away_score::int from public.matches where id = 'cccccccc-0000-4000-8000-000000000001'),
  0,
  'el visitante no convirtió'
);

select throws_ok(
  $$ select public.record_match_event('cccccccc-0000-4000-8000-000000000001','goal','d0000000-0000-4000-8000-000000000002') $$,
  'KR074',
  'match_finished',
  'un partido cerrado no recibe eventos'
);

-- Anular el gol corrige el marcador sellado y deja rastro.
select lives_ok(
  format('select public.annul_match_event(%L::uuid, %L)', (select id from public.match_events where kind = 'goal' limit 1), 'gol cargado por error'),
  'se anula el gol con motivo'
);

select is(
  (select home_score::int from public.matches where id = 'cccccccc-0000-4000-8000-000000000001'),
  0,
  'el marcador del partido cerrado se corrige'
);

select ok(
  (select annulled_by is not null and annul_reason is not null and annulled_at is not null
   from public.match_events where kind = 'goal' limit 1),
  'la anulación sella quién, cuándo y por qué'
);

select throws_ok(
  format('select public.annul_match_event(%L::uuid, %L)', (select id from public.match_events where kind = 'goal' limit 1), 'otra vez'),
  'KR078',
  'event_already_annulled',
  'no se anula dos veces'
);

select set_config('request.jwt.claims','{"sub":"bbbbbbbb-2222-2222-2222-222222222222","role":"authenticated"}',true);

select throws_ok(
  $$ select public.start_match('cccccccc-0000-4000-8000-000000000002') $$,
  'KR070',
  'match_not_scoreable: cccccccc-0000-4000-8000-000000000002',
  'quien no es mesa no opera el partido'
);

reset role;
select set_config('request.jwt.claims','',true);
set local role anon;

select throws_ok(
  $$ select public.start_match('cccccccc-0000-4000-8000-000000000003') $$,
  '42501',
  null,
  'anon no opera partidos'
);

select is(
  (select home_score::int from public.match_clock('cccccccc-0000-4000-8000-000000000001')),
  0,
  'el reloj y el marcador se pueden leer sin sesión'
);

select * from finish();
rollback;
