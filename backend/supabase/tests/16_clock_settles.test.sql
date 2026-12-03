-- El reloj se cierra solo: el período y el partido terminan por tiempo, no por botón.
--
-- Normativo:
--   * docs/rules-cmas.md 14.2 — dos períodos de `period_minutes` con `intermission_minutes`.
--   * docs/SCOPE-V1.md §4.0 — el reloj es del servidor.
--
-- Lo que se prueba: con el panel cerrado, el estado se deduce del tiempo transcurrido; la duración
-- del partido queda sellada al cumplirse el tiempo reglamentario; leer no escribe; y la primera
-- acción de la mesa materializa el estado en la fila.

begin;

select plan(23);

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('00000000-0000-0000-0000-000000000000','aaaaaaaa-1111-1111-1111-111111111111','authenticated','authenticated','owner@example.test','',now(),'{"provider":"email","providers":["email"]}','{"full_name":"Dueña Test"}',now(),now()),
  ('00000000-0000-0000-0000-000000000000','bbbbbbbb-2222-2222-2222-222222222222','authenticated','authenticated','outsider@example.test','',now(),'{"provider":"email","providers":["email"]}','{"full_name":"Ajena Test"}',now(),now());

insert into public.tournaments (id, slug, name, category, format, status, is_public, owner_id, period_minutes, intermission_minutes)
values
  ('11111111-1111-1111-1111-111111111111','reloj','Reloj','mixed','round_robin','published',true,'aaaaaaaa-1111-1111-1111-111111111111',15,3),
  ('22222222-2222-2222-2222-222222222222','cierre','Cierre','mixed','round_robin','draft',false,'aaaaaaaa-1111-1111-1111-111111111111',15,3);

insert into public.teams (id, tournament_id, name) values
  ('d0000000-0000-4000-8000-000000000001','11111111-1111-1111-1111-111111111111','Alfa'),
  ('d0000000-0000-4000-8000-000000000002','11111111-1111-1111-1111-111111111111','Bravo'),
  ('d0000000-0000-4000-8000-000000000003','22222222-2222-2222-2222-222222222222','Charlie'),
  ('d0000000-0000-4000-8000-000000000004','22222222-2222-2222-2222-222222222222','Delta');

insert into public.players (id, tournament_id, team_id, first_name, cap_number) values
  ('f0000000-0000-4000-8000-000000000001','11111111-1111-1111-1111-111111111111','d0000000-0000-4000-8000-000000000001','Ana',7);

insert into public.matches (id, tournament_id, phase, round, slot, group_name, home_team_id, away_team_id) values
  ('cccccccc-0000-4000-8000-000000000001','11111111-1111-1111-1111-111111111111','round_robin',1,1,'A','d0000000-0000-4000-8000-000000000001','d0000000-0000-4000-8000-000000000002'),
  ('cccccccc-0000-4000-8000-000000000002','22222222-2222-2222-2222-222222222222','round_robin',1,1,'A','d0000000-0000-4000-8000-000000000003','d0000000-0000-4000-8000-000000000004'),
  ('cccccccc-0000-4000-8000-000000000003','11111111-1111-1111-1111-111111111111','round_robin',1,2,'A','d0000000-0000-4000-8000-000000000001','d0000000-0000-4000-8000-000000000002'),
  ('cccccccc-0000-4000-8000-000000000004','11111111-1111-1111-1111-111111111111','round_robin',1,3,'A','d0000000-0000-4000-8000-000000000001','d0000000-0000-4000-8000-000000000002'),
  ('cccccccc-0000-4000-8000-000000000005','11111111-1111-1111-1111-111111111111','round_robin',1,4,'A','d0000000-0000-4000-8000-000000000001','d0000000-0000-4000-8000-000000000002'),
  ('cccccccc-0000-4000-8000-000000000006','11111111-1111-1111-1111-111111111111','round_robin',1,5,'A','d0000000-0000-4000-8000-000000000001','d0000000-0000-4000-8000-000000000002'),
  ('cccccccc-0000-4000-8000-000000000007','22222222-2222-2222-2222-222222222222','round_robin',1,2,'A','d0000000-0000-4000-8000-000000000003','d0000000-0000-4000-8000-000000000004');

-- Escenarios de reloj, escritos a mano para no depender de esperas reales.
-- m1: 40 minutos de pared en el período 1 → el tiempo ya cerró el partido.
update public.matches set clock_state = 'running', period = 1, period_started_ms = 0, elapsed_ms = 0,
  running_since = clock_timestamp() - interval '40 minutes',
  started_at = clock_timestamp() - interval '40 minutes'
where id = 'cccccccc-0000-4000-8000-000000000001';

-- m2: mismo escenario en el segundo torneo, para probar la materialización desde una RPC.
update public.matches set clock_state = 'running', period = 1, period_started_ms = 0, elapsed_ms = 0,
  running_since = clock_timestamp() - interval '40 minutes',
  started_at = clock_timestamp() - interval '40 minutes'
where id = 'cccccccc-0000-4000-8000-000000000002';

-- m3: 5 minutos jugados → todavía corre el período 1.
update public.matches set clock_state = 'running', period = 1, period_started_ms = 0, elapsed_ms = 0,
  running_since = clock_timestamp() - interval '5 minutes',
  started_at = clock_timestamp() - interval '5 minutes'
where id = 'cccccccc-0000-4000-8000-000000000003';

-- m4: 16 minutos → período 1 cumplido, entretiempo en curso.
update public.matches set clock_state = 'running', period = 1, period_started_ms = 0, elapsed_ms = 0,
  running_since = clock_timestamp() - interval '16 minutes',
  started_at = clock_timestamp() - interval '16 minutes'
where id = 'cccccccc-0000-4000-8000-000000000004';

-- m5: 20 minutos → el entretiempo ya terminó y corre el período 2.
update public.matches set clock_state = 'running', period = 1, period_started_ms = 0, elapsed_ms = 0,
  running_since = clock_timestamp() - interval '20 minutes',
  started_at = clock_timestamp() - interval '20 minutes'
where id = 'cccccccc-0000-4000-8000-000000000005';

-- m6: pausado a mano por el árbitro → nadie lo reanuda solo (15.3.3).
update public.matches set clock_state = 'paused', period = 1, period_started_ms = 0, elapsed_ms = 300000,
  running_since = null,
  started_at = clock_timestamp() - interval '30 minutes'
where id = 'cccccccc-0000-4000-8000-000000000006';

-- m1 corre el partido completo sin que nadie lo cierre.
select is(
  (select clock_state from public.match_clock('cccccccc-0000-4000-8000-000000000001')),
  'finished'::public.match_clock_state,
  'el partido termina por tiempo aunque nadie lo cierre'
);

select is(
  (select period from public.match_clock('cccccccc-0000-4000-8000-000000000001')),
  2::smallint,
  'el reloj queda en el segundo período, no en un tercero'
);

select is(
  (select elapsed_ms from public.match_clock('cccccccc-0000-4000-8000-000000000001')),
  1800000::bigint,
  'el tiempo de juego se detiene en los dos períodos reglamentarios'
);

select is(
  (select total_ms from public.match_clock('cccccccc-0000-4000-8000-000000000001')),
  1980000::bigint,
  'la duración del partido se sella a los 33 minutos de pared (30 de juego + 3 de entretiempo)'
);

select is(
  (select capacity_ms from public.match_clock('cccccccc-0000-4000-8000-000000000001')),
  1800000::bigint,
  'el reloj informa cuánto dura el partido completo'
);

select is(
  (select clock_state from public.matches where id = 'cccccccc-0000-4000-8000-000000000001'),
  'running'::public.match_clock_state,
  'leer el reloj no escribe: la fila queda como estaba'
);

select is(
  (select clock_state from public.match_overview where id = 'cccccccc-0000-4000-8000-000000000001'),
  'finished'::public.match_clock_state,
  'la lista de partidos cuenta el partido como terminado sin esperar a la mesa'
);

select is(
  (select sum(played)::int from public.standings
    where tournament_id = '11111111-1111-1111-1111-111111111111'),
  2,
  'la tabla cuenta el partido terminado por reloj'
);

select is(
  (select clock_state from public.match_clock('cccccccc-0000-4000-8000-000000000003')),
  'running'::public.match_clock_state,
  'un período que todavía no se cumplió sigue corriendo'
);

select ok(
  (select elapsed_ms from public.match_clock('cccccccc-0000-4000-8000-000000000003'))
    between 300000::bigint and 310000::bigint,
  'el tiempo jugado avanza con el reloj'
);

select is(
  (select clock_state from public.match_clock('cccccccc-0000-4000-8000-000000000004')),
  'paused'::public.match_clock_state,
  'cumplido el período 1 el reloj se detiene en el entretiempo'
);

select is(
  (select elapsed_ms from public.match_clock('cccccccc-0000-4000-8000-000000000004')),
  900000::bigint,
  'el período cerrado deja el tiempo justo, sin sobrepasar la duración'
);

select ok(
  (select intermission_ends_at is not null from public.match_clock('cccccccc-0000-4000-8000-000000000004')),
  'el entretiempo tiene hora de fin'
);

select is(
  (select period from public.match_clock('cccccccc-0000-4000-8000-000000000005')),
  2::smallint,
  'terminado el entretiempo, el período 2 arranca solo'
);

select ok(
  (select elapsed_ms from public.match_clock('cccccccc-0000-4000-8000-000000000005'))
    between 1020000::bigint and 1030000::bigint,
  'el período 2 descuenta lo jugado después del entretiempo'
);

select is(
  (select clock_state from public.match_clock('cccccccc-0000-4000-8000-000000000006')),
  'paused'::public.match_clock_state,
  'una pausa del árbitro no se reanuda sola'
);

-- La mesa sigue operando: la primera acción materializa el estado que el tiempo ya fijó.
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"aaaaaaaa-1111-1111-1111-111111111111","role":"authenticated"}',true);

select lives_ok(
  $$ select public.start_match('cccccccc-0000-4000-8000-000000000007') $$,
  'la mesa arranca un partido del torneo que tenía un reloj viejo'
);

reset role;

select is(
  (select clock_state from public.matches where id = 'cccccccc-0000-4000-8000-000000000002'),
  'finished'::public.match_clock_state,
  'arrancar otro partido cierra el que el tiempo ya había terminado'
);

select is(
  (select elapsed_ms from public.matches where id = 'cccccccc-0000-4000-8000-000000000002'),
  1800000::bigint,
  'el partido cerrado guarda el tiempo reglamentario, no la hora de la última lectura'
);

select ok(
  (select finished_at is not null from public.matches where id = 'cccccccc-0000-4000-8000-000000000002'),
  'el final queda sellado en la fila'
);

select is(
  (select total_ms from public.match_clock('cccccccc-0000-4000-8000-000000000002')),
  1980000::bigint,
  'la duración guardada es la del cumplimiento del tiempo, no la del cierre'
);

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"aaaaaaaa-1111-1111-1111-111111111111","role":"authenticated"}',true);

select throws_ok(
  $$ select public.record_match_event('cccccccc-0000-4000-8000-000000000002','goal','d0000000-0000-4000-8000-000000000003','f0000000-0000-4000-8000-000000000001') $$,
  'KR074',
  'match_finished',
  'terminado el partido por tiempo, no se le agregan eventos'
);

reset role;

select is(
  (select count(*)::int from public.matches
    where tournament_id = '22222222-2222-2222-2222-222222222222' and clock_state = 'running'),
  1,
  'queda un solo partido corriendo en el torneo'
);

select * from finish();
rollback;
