-- Horario de sede: `matches.scheduled_at` es la pared de la pileta, no un instante.
--
-- Normativo:
--   * Defecto corregido: un día de 09:00 se mostraba 04:00 en un navegador en UTC−5, porque la columna
--     era `timestamptz` y el calendario se armaba sin zona.
--   * La hora del calendario es la de la sede y la ven igual todas las cuentas, en cualquier huso.

begin;

select plan(7);

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'eeeeeeee-5555-5555-5555-555555555555',
   'authenticated', 'authenticated', 'horario@example.test', '', now(),
   '{"provider":"email","providers":["email"]}', '{"full_name":"Dueña"}', now(), now());

insert into public.tournaments (id, slug, name, category, format, status, is_public, owner_id, starts_on, ends_on)
values ('66666666-6666-6666-6666-666666666666', 'horario', 'Torneo con horario',
        'mixed', 'round_robin', 'published', true,
        'eeeeeeee-5555-5555-5555-555555555555', '2027-03-14', '2027-03-14');

insert into public.teams (id, tournament_id, name) values
  ('77777777-7777-7777-7777-777777777771', '66666666-6666-6666-6666-666666666666', 'Alfa'),
  ('77777777-7777-7777-7777-777777777772', '66666666-6666-6666-6666-666666666666', 'Bravo');

insert into public.players (id, tournament_id, team_id, first_name, last_name, cap_number)
values ('88888888-8888-8888-8888-888888888881', '66666666-6666-6666-6666-666666666666',
        '77777777-7777-7777-7777-777777777771', 'Nadia', 'Vidal', 7);

-- ---------------------------------------------------------------------------
-- Tipo de columna: sin zona
-- ---------------------------------------------------------------------------

select is(
  (select data_type from information_schema.columns
   where table_schema = 'public' and table_name = 'matches' and column_name = 'scheduled_at'),
  'timestamp without time zone',
  'matches.scheduled_at guarda hora de sede, sin zona'
);

select is(
  (select data_type from information_schema.columns
   where table_schema = 'public' and table_name = 'match_overview' and column_name = 'scheduled_at'),
  'timestamp without time zone',
  'la vista de partidos conserva la hora de sede'
);

select is(
  (select data_type from information_schema.columns
   where table_schema = 'public' and table_name = 'player_match_history' and column_name = 'scheduled_at'),
  'timestamp without time zone',
  'el historial del deportista conserva la hora de sede'
);

-- ---------------------------------------------------------------------------
-- La programación guarda exactamente el día y la hora escritos
-- ---------------------------------------------------------------------------

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"eeeeeeee-5555-5555-5555-555555555555","role":"authenticated"}',
  true
);

select is(
  (select public.generate_fixture('66666666-6666-6666-6666-666666666666')),
  1,
  'dos equipos generan un cruce'
);

select is(
  (select public.set_tournament_days(
     '66666666-6666-6666-6666-666666666666',
     '[{"day":"2027-03-14","starts_at":"09:00","ends_at":"12:00"}]'::jsonb)),
  1,
  'el cruce entra en el día'
);

select is(
  (select m.scheduled_at::text from public.matches m
   where m.tournament_id = '66666666-6666-6666-6666-666666666666'),
  '2027-03-14 09:00:00',
  'la programación guarda 09:00 y no las 04:00 de otro huso'
);

select is(
  (select (public.update_match_schedule(
     (select m.id from public.matches m
      where m.tournament_id = '66666666-6666-6666-6666-666666666666'),
     '2027-03-14 11:30:00'::timestamp)).scheduled_at::text),
  '2027-03-14 11:30:00',
  'mover el partido guarda la hora escrita, sin convertirla'
);

select * from finish();
rollback;
