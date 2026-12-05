-- Jugadas registradas sin conexión: el reenvío no duplica y conserva la hora de la jugada.
--
-- Normativo:
--   * Pedido del usuario (4/12): si a la mesa se le va el wifi mientras toma goles y faltas, lo
--     registrado se guarda en el navegador y se manda al recuperar la conexión.
--   * docs/SCOPE-V1.md §4.0 — el reloj del partido es del servidor; los eventos no se editan, se
--     anulan con motivo.
--
-- Lo que se verifica acá es la parte del servidor: el `id` lo propone el navegador (reenviar no
-- duplica), la hora y el período de la jugada vienen de la mesa cuando el partido sigue en juego del
-- lado del servidor, y quedan acotados al tiempo reglamentario.

begin;

select plan(19);

-- ---------------------------------------------------------------------------
-- Fixtures: mesa, torneo con dos equipos, un jugador y tres partidos
-- ---------------------------------------------------------------------------

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'eeeeeeee-7777-7777-7777-777777777777',
   'authenticated', 'authenticated', 'mesa@example.test', '', now(),
   '{"provider":"email","providers":["email"]}', '{"full_name":"Mesa"}', now(), now());

insert into public.tournaments (id, slug, name, category, format, status, is_public, owner_id)
values ('66666666-7777-7777-7777-777777777777', 'sin-conexion', 'Torneo sin conexión',
        'mixed', 'round_robin', 'in_progress', true,
        'eeeeeeee-7777-7777-7777-777777777777');

insert into public.teams (id, tournament_id, name) values
  ('77777777-8888-8888-8888-888888888881', '66666666-7777-7777-7777-777777777777', 'Alfa'),
  ('77777777-8888-8888-8888-888888888882', '66666666-7777-7777-7777-777777777777', 'Bravo');

insert into public.players (id, tournament_id, team_id, first_name, last_name, cap_number)
values ('88888888-9999-9999-9999-999999999991', '66666666-7777-7777-7777-777777777777',
        '77777777-8888-8888-8888-888888888881', 'Nadia', 'Vidal', 7);

-- m1: en juego (pausado por la prueba para que el reloj sea determinista).
-- m2: terminado. m3: sin empezar.
insert into public.matches (id, tournament_id, phase, round, slot, clock_state, period, elapsed_ms,
                            home_team_id, away_team_id)
values ('99999999-1111-1111-1111-111111111111', '66666666-7777-7777-7777-777777777777',
        'group', 1, 1, 'paused', 1, 60000,
        '77777777-8888-8888-8888-888888888881', '77777777-8888-8888-8888-888888888882'),
       ('99999999-2222-2222-2222-222222222222', '66666666-7777-7777-7777-777777777777',
        'group', 1, 2, 'finished', 2, 1800000,
        '77777777-8888-8888-8888-888888888881', '77777777-8888-8888-8888-888888888882'),
       ('99999999-3333-3333-3333-333333333333', '66666666-7777-7777-7777-777777777777',
        'group', 1, 3, 'idle', 0, 0,
        '77777777-8888-8888-8888-888888888881', '77777777-8888-8888-8888-888888888882');

-- Un evento que ya existe en otro partido: sirve para el id de otro cruce.
insert into public.match_events (id, match_id, tournament_id, kind, team_id, period, clock_ms)
values ('aaaaaaaa-0000-0000-0000-000000000001', '99999999-2222-2222-2222-222222222222',
        '66666666-7777-7777-7777-777777777777', 'goal',
        '77777777-8888-8888-8888-888888888881', 2, 1700000);

-- ---------------------------------------------------------------------------
-- Firma: los tres parámetros del reenvío existen y son opcionales
-- ---------------------------------------------------------------------------

select has_function(
  'public',
  'record_match_event',
  array['uuid', 'public.match_event_kind', 'uuid', 'uuid', 'smallint', 'text', 'boolean', 'text',
        'boolean', 'smallint', 'uuid', 'bigint', 'smallint'],
  'el evento acepta id del navegador, hora y período de la mesa'
);

select is(
  (select pronargs = 13 and pronargdefaults = 10 from pg_proc
   where oid = 'public.record_match_event(uuid, public.match_event_kind, uuid, uuid, smallint, text, boolean, text, boolean, smallint, uuid, bigint, smallint)'::regprocedure),
  true,
  'los tres parámetros nuevos son opcionales: la mesa en línea no cambia'
);

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"eeeeeeee-7777-7777-7777-777777777777","role":"authenticated"}',
  true
);

-- ---------------------------------------------------------------------------
-- En línea: el reloj lo pone el servidor
-- ---------------------------------------------------------------------------

select is(
  (select clock_ms from public.record_match_event(
     '99999999-1111-1111-1111-111111111111', 'goal', '77777777-8888-8888-8888-888888888881')),
  60000::bigint,
  'sin hora de la mesa, el evento se sella con el reloj del servidor'
);

-- ---------------------------------------------------------------------------
-- Cola sin conexión: idempotencia
-- ---------------------------------------------------------------------------

select is(
  (select id from public.record_match_event(
     '99999999-1111-1111-1111-111111111111', 'goal', '77777777-8888-8888-8888-888888888881',
     null, null, null, false, null, false, null,
     'bbbbbbbb-0000-0000-0000-000000000001', 90000::bigint, 1::smallint)),
  'bbbbbbbb-0000-0000-0000-000000000001'::uuid,
  'el id del evento lo propone el navegador'
);

select is(
  (select clock_ms from public.match_events
   where id = 'bbbbbbbb-0000-0000-0000-000000000001'),
  90000::bigint,
  'la jugada conserva la hora que vio la mesa, no la del reenvío'
);

-- Se lee de la fila ya insertada: volver a llamar a la RPC registraría otro gol.
select is(
  (select created_by from public.match_events
   where id = 'bbbbbbbb-0000-0000-0000-000000000001'),
  'eeeeeeee-7777-7777-7777-777777777777'::uuid,
  'el evento guarda quién lo registró'
);

select lives_ok(
  $$
    select public.record_match_event(
      '99999999-1111-1111-1111-111111111111', 'goal', '77777777-8888-8888-8888-888888888881',
      null, null, null, false, null, false, null,
      'bbbbbbbb-0000-0000-0000-000000000001', 90000::bigint, 1::smallint)
  $$,
  'reenviar la misma jugada no falla'
);

select is(
  (select count(*)::int from public.match_events
   where id = 'bbbbbbbb-0000-0000-0000-000000000001'),
  1,
  'reenviar la misma jugada no duplica el gol'
);

-- Un evento que el servidor ya tenía y después se anuló: el reenvío devuelve la fila anulada y no
-- vuelve a contarla. Anular es de la mesa por RPC, pero acá se marca directo: `match_events` no tiene
-- políticas de escritura.
reset role;
update public.match_events set annulled_at = now(), annul_reason = 'prueba'
 where id = 'bbbbbbbb-0000-0000-0000-000000000001';
set local role authenticated;

select is(
  (select annulled_at is not null from public.record_match_event(
     '99999999-1111-1111-1111-111111111111', 'goal', '77777777-8888-8888-8888-888888888881',
     null, null, null, false, null, false, null,
     'bbbbbbbb-0000-0000-0000-000000000001', 90000::bigint, 1::smallint)),
  true,
  'el reenvío no resucita un evento anulado'
);

-- ---------------------------------------------------------------------------
-- La hora y el período quedan acotados al partido
-- ---------------------------------------------------------------------------

select is(
  (select clock_ms from public.record_match_event(
     '99999999-1111-1111-1111-111111111111', 'goal', '77777777-8888-8888-8888-888888888881',
     null, null, null, false, null, false, null, null, 999999999::bigint, 1::smallint)),
  1800000::bigint,
  'una hora por encima de los dos períodos se recorta al tiempo reglamentario'
);

select is(
  (select clock_ms from public.record_match_event(
     '99999999-1111-1111-1111-111111111111', 'goal', '77777777-8888-8888-8888-888888888881',
     null, null, null, false, null, false, null, null, (-50)::bigint, 1::smallint)),
  0::bigint,
  'una hora negativa cae en cero'
);

-- El partido pasa al segundo período con el reloj detenido.
reset role;
update public.matches set period = 2, elapsed_ms = 1000000
 where id = '99999999-1111-1111-1111-111111111111';
set local role authenticated;

select is(
  (select period from public.record_match_event(
     '99999999-1111-1111-1111-111111111111', 'foul', '77777777-8888-8888-8888-888888888881',
     null, null, null, false, '16.3.1', false, null, null, 960000::bigint, 1::smallint)),
  1::smallint,
  'una falta del primer período reenviada durante el segundo queda en el primero'
);

select is(
  (select period from public.record_match_event(
     '99999999-1111-1111-1111-111111111111', 'goal', '77777777-8888-8888-8888-888888888881',
     null, null, null, false, null, false, null, null, 1100000::bigint, 9::smallint)),
  2::smallint,
  'un período imposible se recorta al período actual'
);

-- ---------------------------------------------------------------------------
-- Partido terminado: solo entran las jugadas de la cola, con su hora
-- ---------------------------------------------------------------------------

select is(
  (select clock_ms from public.record_match_event(
     '99999999-2222-2222-2222-222222222222', 'goal', '77777777-8888-8888-8888-888888888881',
     null, null, null, false, null, false, null, null, 1750000::bigint, 2::smallint)),
  1750000::bigint,
  'una jugada de la cola entra aunque el reloj ya haya cerrado el partido'
);

select throws_ok(
  $$
    select public.record_match_event(
      '99999999-2222-2222-2222-222222222222', 'goal', '77777777-8888-8888-8888-888888888881')
  $$,
  'KR074',
  'match_finished',
  'sin hora de la mesa, un partido terminado sigue rechazando jugadas'
);

select throws_ok(
  $$
    select public.record_match_event(
      '99999999-3333-3333-3333-333333333333', 'goal', '77777777-8888-8888-8888-888888888881',
      null, null, null, false, null, false, null, null, 0::bigint, 1::smallint)
  $$,
  'KR073',
  'match_not_started',
  'una jugada no puede existir en un partido que no empezó'
);

select throws_ok(
  $$
    select public.record_match_event(
      '99999999-1111-1111-1111-111111111111', 'goal', '77777777-8888-8888-8888-888888888881',
      null, null, null, false, null, false, null,
      'aaaaaaaa-0000-0000-0000-000000000001', 90000::bigint, 1::smallint)
  $$,
  'KR076',
  'event_invalid',
  'el id de una jugada de otro partido no se puede reusar'
);

-- Una jugada de la cola tampoco entra sin equipo del torneo.
select throws_ok(
  $$
    select public.record_match_event(
      '99999999-1111-1111-1111-111111111111', 'goal', '77777777-8888-8888-8888-888888888889',
      null, null, null, false, null, false, null, null, 90000::bigint, 1::smallint)
  $$,
  'KR076',
  'event_invalid',
  'la jugada reenviada sigue exigiendo un equipo del torneo'
);

select is(
  (select count(*)::int from public.match_events
   where match_id = '99999999-1111-1111-1111-111111111111'),
  6,
  'ninguna jugada rechazada dejó filas a medias'
);

select * from finish();

rollback;
