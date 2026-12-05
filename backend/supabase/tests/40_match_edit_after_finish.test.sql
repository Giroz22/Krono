-- Corregir un partido ya terminado: la mesa agrega la jugada, el reloj sellado es el techo.
--
-- Normativo:
--   * docs/SCOPE-V1.md §4.0 — operación en vivo: el cierre sella el reloj y el marcador, y corregir
--     es agregar el hecho con su hora o anular con motivo, nunca editar en silencio.
--   * docs/rules-cmas.md §1 — el sistema muestra, no arbitra: registra lo que la mesa decide.
--
-- Lo que se verifica acá es que la corrección posterior al cierre no inventa tiempo ni deja la fila
-- sellada mintiendo: la jugada se acota al tiempo jugado (`elapsed_ms`) y un gol insertado después
-- del cierre recalcula el marcador sellado, además de contar en la tabla.

begin;

select plan(20);

-- ---------------------------------------------------------------------------
-- Fixtures: mesa, ajena, torneo con dos equipos, un jugador y un partido cortado a los 10 minutos
-- ---------------------------------------------------------------------------

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'a4040404-0000-4000-8000-000000000001',
   'authenticated', 'authenticated', 'mesa-correccion@example.test', '', now(),
   '{"provider":"email","providers":["email"]}', '{"full_name":"Mesa Corrección"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'a4040404-0000-4000-8000-000000000002',
   'authenticated', 'authenticated', 'ajena-correccion@example.test', '', now(),
   '{"provider":"email","providers":["email"]}', '{"full_name":"Ajena Corrección"}', now(), now());

insert into public.tournaments (id, slug, name, category, format, status, is_public, owner_id)
values ('40404040-0000-4000-8000-000000000040', 'correccion', 'Torneo corrección',
        'mixed', 'round_robin', 'in_progress', true,
        'a4040404-0000-4000-8000-000000000001');

insert into public.teams (id, tournament_id, name) values
  ('4a4a4a4a-0000-4000-8000-000000000041', '40404040-0000-4000-8000-000000000040', 'Alfa'),
  ('4a4a4a4a-0000-4000-8000-000000000042', '40404040-0000-4000-8000-000000000040', 'Bravo');

insert into public.players (id, tournament_id, team_id, first_name, cap_number) values
  ('4b4b4b4b-0000-4000-8000-000000000041', '40404040-0000-4000-8000-000000000040',
   '4a4a4a4a-0000-4000-8000-000000000041', 'Nadia', 7),
  ('4b4b4b4b-0000-4000-8000-000000000042', '40404040-0000-4000-8000-000000000040',
   '4a4a4a4a-0000-4000-8000-000000000042', 'Bruno', 9);

-- El partido se cortó a los 10 minutos (lluvia): el tiempo jugado sellado son 600000 ms, aunque la
-- capacidad reglamentaria del torneo sean dos períodos de 15 (1800000 ms).
insert into public.matches (
  id, tournament_id, phase, round, slot, clock_state, period, elapsed_ms,
  home_team_id, away_team_id, home_score, away_score
) values (
  '4c4c4c4c-0000-4000-8000-000000000041', '40404040-0000-4000-8000-000000000040',
  'round_robin', 1, 1, 'finished', 2, 600000,
  '4a4a4a4a-0000-4000-8000-000000000041', '4a4a4a4a-0000-4000-8000-000000000042', 1, 0
);

-- El gol que el cierre contó: así el marcador sellado arranca en 1-0, como lo dejó `finish_match`.
insert into public.match_events (id, match_id, tournament_id, kind, team_id, player_id, period, clock_ms)
values ('4d4d4d4d-0000-4000-8000-000000000041', '4c4c4c4c-0000-4000-8000-000000000041',
        '40404040-0000-4000-8000-000000000040', 'goal',
        '4a4a4a4a-0000-4000-8000-000000000041', '4b4b4b4b-0000-4000-8000-000000000041', 1, 300000);

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"a4040404-0000-4000-8000-000000000001","role":"authenticated"}',
  true
);

-- La puerta es la misma función: la corrección post-partido no agrega una RPC nueva.
select has_function(
  'public',
  'record_match_event',
  array['uuid', 'public.match_event_kind', 'uuid', 'uuid', 'smallint', 'text', 'boolean', 'text',
        'boolean', 'smallint', 'uuid', 'bigint', 'smallint'],
  'la corrección después del cierre entra por la misma record_match_event de 13 argumentos'
);

-- ---------------------------------------------------------------------------
-- 1. Un gol con hora y período entra en un partido terminado y mueve el marcador sellado
-- ---------------------------------------------------------------------------

select is(
  (select clock_ms from public.record_match_event(
     '4c4c4c4c-0000-4000-8000-000000000041', 'goal', '4a4a4a4a-0000-4000-8000-000000000042',
     '4b4b4b4b-0000-4000-8000-000000000042', null, null, false, null, false, null,
     null, 540000::bigint, 2::smallint)),
  540000::bigint,
  'el gol agregado después del cierre conserva el minuto que declaró la mesa'
);

select is(
  (select period from public.match_events
   where match_id = '4c4c4c4c-0000-4000-8000-000000000041' and team_id = '4a4a4a4a-0000-4000-8000-000000000042'
     and kind = 'goal'),
  2::smallint,
  'el gol queda en el período que declaró la mesa: el último del partido'
);

select is(
  (select created_by from public.match_events
   where match_id = '4c4c4c4c-0000-4000-8000-000000000041' and team_id = '4a4a4a4a-0000-4000-8000-000000000042'
     and kind = 'goal'),
  'a4040404-0000-4000-8000-000000000001'::uuid,
  'el evento guarda quién lo registró, como cualquier otro'
);

select is(
  (select home_score::int from public.matches where id = '4c4c4c4c-0000-4000-8000-000000000041'),
  1,
  'el marcador sellado del local no se toca por un gol del visitante'
);

select is(
  (select away_score::int from public.matches where id = '4c4c4c4c-0000-4000-8000-000000000041'),
  1,
  'el gol del visitante posterior al cierre recalcula el marcador sellado'
);

-- ---------------------------------------------------------------------------
-- 7. La tabla cuenta el gol agregado después del cierre: la vista deriva de los eventos
-- ---------------------------------------------------------------------------

select is(
  (select goals_for from public.standings
   where tournament_id = '40404040-0000-4000-8000-000000000040'
     and team_id = '4a4a4a4a-0000-4000-8000-000000000042'),
  1,
  'el gol agregado después del cierre suma en la tabla de posiciones'
);

select is(
  (select goals_against from public.standings
   where tournament_id = '40404040-0000-4000-8000-000000000040'
     and team_id = '4a4a4a4a-0000-4000-8000-000000000041'),
  1,
  'el mismo gol cuenta como gol en contra del rival'
);

-- ---------------------------------------------------------------------------
-- 2. Una falta con hora se registra y no cambia el marcador
-- ---------------------------------------------------------------------------

select is(
  (select clock_ms from public.record_match_event(
     '4c4c4c4c-0000-4000-8000-000000000041', 'foul', '4a4a4a4a-0000-4000-8000-000000000041',
     '4b4b4b4b-0000-4000-8000-000000000041', null, null, true, '16.3.1', true, 2::smallint,
     null, 480000::bigint, 2::smallint)),
  480000::bigint,
  'una falta agregada después del cierre se sella con el minuto que declaró la mesa'
);

select is(
  (select home_score::int from public.matches where id = '4c4c4c4c-0000-4000-8000-000000000041'),
  1,
  'la falta no toca el marcador sellado del local'
);

select is(
  (select away_score::int from public.matches where id = '4c4c4c4c-0000-4000-8000-000000000041'),
  1,
  'la falta no toca el marcador sellado del visitante'
);

-- ---------------------------------------------------------------------------
-- 3. El techo es el tiempo jugado sellado, no la capacidad reglamentaria
-- ---------------------------------------------------------------------------

select is(
  (select clock_ms from public.record_match_event(
     '4c4c4c4c-0000-4000-8000-000000000041', 'goal', '4a4a4a4a-0000-4000-8000-000000000041',
     '4b4b4b4b-0000-4000-8000-000000000041', null, null, false, null, false, null,
     null, 999999::bigint, 2::smallint)),
  600000::bigint,
  'un minuto por encima del tiempo jugado se recorta al reloj sellado, no a los dos períodos'
);

select is(
  (select period from public.match_events
   where match_id = '4c4c4c4c-0000-4000-8000-000000000041'
     and clock_ms = 600000 and kind = 'goal'),
  2::smallint,
  'un período imposible se sigue recortando al período final'
);

select is(
  (select home_score::int from public.matches where id = '4c4c4c4c-0000-4000-8000-000000000041'),
  2,
  'el segundo gol del local también recalcula el marcador sellado'
);

-- ---------------------------------------------------------------------------
-- 4. Sin hora declarada, un partido terminado sigue rechazando la jugada
-- ---------------------------------------------------------------------------

select throws_ok(
  $$
    select public.record_match_event(
      '4c4c4c4c-0000-4000-8000-000000000041', 'goal', '4a4a4a4a-0000-4000-8000-000000000041',
      '4b4b4b4b-0000-4000-8000-000000000041')
  $$,
  'KR074',
  'match_finished',
  'sin hora declarada el partido terminado sigue cerrado: la corrección siempre dice cuándo pasó'
);

-- ---------------------------------------------------------------------------
-- 5. Permisos: la corrección no abre la puerta a quien no opera la mesa
-- ---------------------------------------------------------------------------

select set_config(
  'request.jwt.claims',
  '{"sub":"a4040404-0000-4000-8000-000000000002","role":"authenticated"}',
  true
);

select throws_ok(
  $$
    select public.record_match_event(
      '4c4c4c4c-0000-4000-8000-000000000041', 'goal', '4a4a4a4a-0000-4000-8000-000000000041',
      '4b4b4b4b-0000-4000-8000-000000000041', null, null, false, null, false, null,
      null, 300000::bigint, 1::smallint)
  $$,
  'KR070',
  'match_not_scoreable: 4c4c4c4c-0000-4000-8000-000000000041',
  'quien no es mesa no agrega jugadas a un partido terminado'
);

select set_config('request.jwt.claims', '', true);
select set_config('request.jwt.claims', '{"role":"authenticated"}', true);

select throws_ok(
  $$
    select public.record_match_event(
      '4c4c4c4c-0000-4000-8000-000000000041', 'goal', '4a4a4a4a-0000-4000-8000-000000000041',
      '4b4b4b4b-0000-4000-8000-000000000041', null, null, false, null, false, null,
      null, 300000::bigint, 1::smallint)
  $$,
  'KR012',
  'not_authenticated',
  'sin sesión no hay corrección posible'
);

-- ---------------------------------------------------------------------------
-- 6. Anular después del cierre devuelve el marcador sellado al valor anterior
-- ---------------------------------------------------------------------------

select set_config(
  'request.jwt.claims',
  '{"sub":"a4040404-0000-4000-8000-000000000001","role":"authenticated"}',
  true
);

select lives_ok(
  format(
    'select public.annul_match_event(%L::uuid, %L)',
    (select id from public.match_events
     where match_id = '4c4c4c4c-0000-4000-8000-000000000041'
       and team_id = '4a4a4a4a-0000-4000-8000-000000000042' and kind = 'goal'),
    'el gol no fue del visitante, fue del local'
  ),
  'se anula el gol agregado después del cierre, con motivo'
);

select is(
  (select away_score::int from public.matches where id = '4c4c4c4c-0000-4000-8000-000000000041'),
  0,
  'anular el gol agregado después del cierre devuelve el marcador sellado al valor anterior'
);

select is(
  (select goals_for from public.standings
   where tournament_id = '40404040-0000-4000-8000-000000000040'
     and team_id = '4a4a4a4a-0000-4000-8000-000000000042'),
  0,
  'la tabla deja de contar el gol anulado'
);

select * from finish();

rollback;
