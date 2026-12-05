-- Cronograma en tiempo real: el estado del partido se deduce del reloj.
--
-- Normativo:
--   * Pedido del usuario: un partido programado a las 19:00 está «programado», pasa a «próximo a
--     iniciar» cuando falta poco y a «retrasado» cinco minutos después de la hora si nadie lo
--     arranca, sin que el dueño cambie el estado a mano.
--   * docs/SCOPE-V1.md §4.0 — el estado del partido lo dice el servidor, no la pantalla de la mesa.
--   * docs/rules-cmas.md §14 — la duración del partido no cambia; esto solo dice cuándo se espera
--     que empiece.
--
-- Esta prueba cubre la parte que hace la base: la hora de pared de la sede se convierte en instante
-- con el huso del torneo y los dos umbrales salen calculados en la vista. El tramo en sí lo decide
-- el cliente con el reloj de su equipo (frontend/src/features/tournaments/matchStatus.ts), y eso se
-- prueba del lado del frontend.

begin;

select plan(25);

-- ---------------------------------------------------------------------------
-- Fixtures: dueña, torneo publicado y dos cruces (uno con hora, uno sin programar)
-- ---------------------------------------------------------------------------

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'eeeeeeee-6666-6666-6666-666666666666',
   'authenticated', 'authenticated', 'cronograma@example.test', '', now(),
   '{"provider":"email","providers":["email"]}', '{"full_name":"Dueña"}', now(), now());

insert into public.tournaments (
  id, slug, name, category, format, status, is_public, owner_id, starts_on, ends_on
) values (
  '66666666-6666-6666-6666-666666666667', 'cronograma', 'Torneo con cronograma',
  'mixed', 'round_robin', 'published', true,
  'eeeeeeee-6666-6666-6666-666666666666', '2027-03-14', '2027-03-15'
);

insert into public.matches (id, tournament_id, phase, round, slot, scheduled_at) values
  ('77777777-7777-7777-7777-777777777771', '66666666-6666-6666-6666-666666666667',
   'group', 1, 1, '2027-03-14 19:00:00'),
  ('77777777-7777-7777-7777-777777777772', '66666666-6666-6666-6666-666666666667',
   'group', 1, 2, null);

-- ---------------------------------------------------------------------------
-- Modelo: el huso de la sede y los umbrales
-- ---------------------------------------------------------------------------

select is(
  (select column_default from information_schema.columns
   where table_schema = 'public' and table_name = 'tournaments' and column_name = 'time_zone'),
  '''America/Bogota''::text',
  'el huso de la sede tiene un valor por defecto: Bogotá'
);

select is(
  (select is_nullable from information_schema.columns
   where table_schema = 'public' and table_name = 'tournaments' and column_name = 'time_zone'),
  'NO',
  'un torneo siempre sabe en qué huso se juega'
);

select has_column(
  'public', 'my_tournaments', 'time_zone',
  'el panel ve el huso de la sede para poder corregirlo'
);

select col_type_is(
  'public', 'match_overview', 'scheduled_at_utc', 'timestamp with time zone',
  'la vista expone la hora de la sede como instante'
);

select col_type_is(
  'public', 'match_overview', 'late_at', 'timestamp with time zone',
  'la vista expone desde cuándo el partido está retrasado'
);

select is(
  app.match_starts_soon_lead(),
  '00:15:00'::interval,
  '«próximo a iniciar» empieza 15 minutos antes de la hora'
);

select is(
  app.match_late_grace(),
  '00:05:00'::interval,
  '«retrasado» empieza 5 minutos después de la hora'
);

select is(
  app.time_zone_valid('America/Argentina/Buenos_Aires'),
  true,
  'un huso que Postgres conoce es válido'
);

select is(
  app.time_zone_valid('Nope/Nowhere'),
  false,
  'un huso inventado no es válido'
);

select ok(
  has_table_privilege('anon', 'public.match_overview', 'select'),
  'el anónimo puede leer el cronograma del partido'
);

-- ---------------------------------------------------------------------------
-- La conversión: 19:00 de Bogotá es 00:00 UTC del día siguiente
-- ---------------------------------------------------------------------------

select is(
  (select scheduled_at_utc from public.match_overview
   where id = '77777777-7777-7777-7777-777777777771'),
  '2027-03-15 00:00:00+00'::timestamptz,
  'la hora de pared se vuelve instante con el huso de la sede'
);

select is(
  (select starts_soon_at from public.match_overview
   where id = '77777777-7777-7777-7777-777777777771'),
  '2027-03-14 23:45:00+00'::timestamptz,
  'el umbral de «próximo a iniciar» queda 15 minutos antes'
);

select is(
  (select late_at from public.match_overview
   where id = '77777777-7777-7777-7777-777777777771'),
  '2027-03-15 00:05:00+00'::timestamptz,
  'el umbral de «retrasado» queda 5 minutos después'
);

select is(
  (select tournament_time_zone from public.match_overview
   where id = '77777777-7777-7777-7777-777777777771'),
  'America/Bogota',
  'la vista dice en qué huso se juega el partido'
);

select is(
  (select scheduled_at_utc from public.match_overview
   where id = '77777777-7777-7777-7777-777777777772'),
  null::timestamptz,
  'un partido sin horario no tiene instante'
);

select is(
  (select late_at from public.match_overview
   where id = '77777777-7777-7777-7777-777777777772'),
  null::timestamptz,
  'un partido sin horario no está retrasado'
);

-- ---------------------------------------------------------------------------
-- El huso se valida: la tabla no acepta un huso inventado
-- ---------------------------------------------------------------------------

select throws_ok(
  $$
    update public.tournaments set time_zone = 'Nope/Nowhere'
     where id = '66666666-6666-6666-6666-666666666667'
  $$,
  '23514',
  null,
  'la tabla rechaza un huso que no existe'
);

-- ---------------------------------------------------------------------------
-- Alta y edición: el huso entra por RPC y se puede corregir
-- ---------------------------------------------------------------------------

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"eeeeeeee-6666-6666-6666-666666666666","role":"authenticated"}',
  true
);

select is(
  (select (public.create_tournament(
     'Copa en Madrid', 'mixed', 'round_robin', null, null, null, 'Europe/Madrid'
   )).time_zone),
  'Europe/Madrid',
  'el alta guarda el huso que manda el cliente'
);

select is(
  (select (public.create_tournament('Copa sin huso', 'mixed', 'round_robin')).time_zone),
  'America/Bogota',
  'sin huso, el alta usa el del producto'
);

select throws_ok(
  $$ select public.create_tournament('Copa rara', 'mixed', 'round_robin', null, null, null, 'Nope/Nowhere') $$,
  'KR087',
  null,
  'el alta rechaza un huso inexistente'
);

select is(
  (select (public.update_tournament(
     '66666666-6666-6666-6666-666666666667', 'Torneo con cronograma', 'mixed', 'round_robin',
     '2027-03-14', '2027-03-15', null, 'Europe/Madrid'
   )).time_zone),
  'Europe/Madrid',
  'la edición corrige el huso de la sede'
);

select is(
  (select scheduled_at_utc from public.match_overview
   where id = '77777777-7777-7777-7777-777777777771'),
  '2027-03-14 18:00:00+00'::timestamptz,
  'con otro huso, la misma hora de pared es otro instante'
);

select is(
  (select (public.update_tournament(
     '66666666-6666-6666-6666-666666666667', 'Torneo con cronograma', 'mixed', 'round_robin',
     '2027-03-14', '2027-03-15'
   )).time_zone),
  'Europe/Madrid',
  'la edición sin huso conserva el que estaba'
);

select throws_ok(
  $$ select public.update_tournament(
       '66666666-6666-6666-6666-666666666667', 'Torneo con cronograma', 'mixed', 'round_robin',
       null, null, null, 'Nope/Nowhere'
     ) $$,
  'KR087',
  null,
  'la edición rechaza un huso inexistente'
);

select is(
  app.check_time_zone('  America/Bogota  '),
  'America/Bogota',
  'el huso se guarda recortado'
);

select * from finish();

rollback;
