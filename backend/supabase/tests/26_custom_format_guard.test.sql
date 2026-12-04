-- Formatos y fixture: pasar a personalizado convierte el cuadro; salir de personalizado exige
-- vaciarlo.
--
-- Normativo:
--   * docs/SCOPE-V1.md §11 — pedido del usuario (5/12): un torneo en un formato automático se pasa a
--     personalizado y sus partidos quedan editables en el canva.
--   * docs/SCOPE-V1.md §11 — las siembras y los derivados sin equipos no se pueden editar a mano: se
--     descartan si no tienen historia y bloquean la conversión si la tienen (`KR049`).
--   * docs/SCOPE-V1.md §11 — salir del personalizado con cruces cargados se sigue rechazando
--     (`KR048`); entre formatos automáticos el cambio sigue permitido.
--
-- Se ejercita con los roles de la Data API: `set local role` + `request.jwt.claims`.

begin;

select plan(20);

-- ---------------------------------------------------------------------------
-- Fixtures: dueña y una persona ajena
-- ---------------------------------------------------------------------------

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'aaaaaaaa-1111-1111-1111-111111111111',
   'authenticated', 'authenticated', 'owner@example.test', '', now(),
   '{"provider":"email","providers":["email"]}', '{"full_name":"Dueña"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'bbbbbbbb-2222-2222-2222-222222222222',
   'authenticated', 'authenticated', 'outsider@example.test', '', now(),
   '{"provider":"email","providers":["email"]}', '{"full_name":"Ajena"}', now(), now());

insert into public.tournaments (id, slug, name, category, format, owner_id) values
  ('11111111-1111-1111-1111-111111111111', 'g-convert', 'Grupos a personalizado',
   'mixed', 'groups_playoff', 'aaaaaaaa-1111-1111-1111-111111111111'),
  ('22222222-2222-2222-2222-222222222222', 'elim-convert', 'Eliminación a personalizado',
   'mixed', 'single_elimination', 'aaaaaaaa-1111-1111-1111-111111111111'),
  ('33333333-3333-3333-3333-333333333333', 'auto-locked', 'Automático con historia',
   'mixed', 'groups_playoff', 'aaaaaaaa-1111-1111-1111-111111111111'),
  ('44444444-4444-4444-4444-444444444444', 'custom-with-match', 'Personalizado con cruces',
   'mixed', 'custom', 'aaaaaaaa-1111-1111-1111-111111111111'),
  ('55555555-5555-5555-5555-555555555555', 'auto-auto', 'Automático a automático',
   'mixed', 'round_robin', 'aaaaaaaa-1111-1111-1111-111111111111'),
  ('66666666-6666-6666-6666-666666666666', 'auto-empty', 'Automático vacío',
   'mixed', 'round_robin', 'aaaaaaaa-1111-1111-1111-111111111111'),
  ('77777777-7777-7777-7777-777777777777', 'custom-empty', 'Personalizado vacío',
   'mixed', 'custom', 'aaaaaaaa-1111-1111-1111-111111111111');

-- Dos equipos alcanzan para los cruces con equipos explícitos.
insert into public.teams (id, tournament_id, name) values
  ('a1111111-1111-1111-1111-111111111111', '11111111-1111-1111-1111-111111111111', 'Alfa'),
  ('a2222222-2222-2222-2222-222222222222', '11111111-1111-1111-1111-111111111111', 'Bravo'),
  ('b1111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-222222222222', 'Alfa'),
  ('b2222222-2222-2222-2222-222222222222', '22222222-2222-2222-2222-222222222222', 'Bravo');

-- Grupos + playoff: dos grupos con la misma ronda y casillas (la conversión las fusiona en una
-- fecha) más dos cruces de playoff sin equipos (una siembra y un derivado) que se descartan.
insert into public.matches (
  id, tournament_id, phase, round, slot, group_name,
  home_team_id, away_team_id, home_label, away_label,
  home_source_match_id, away_source_match_id
) values
  ('10000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111',
   'group', 1, 1, 'A', 'a1111111-1111-1111-1111-111111111111',
   'a2222222-2222-2222-2222-222222222222', null, null, null, null),
  ('10000000-0000-0000-0000-000000000002', '11111111-1111-1111-1111-111111111111',
   'group', 1, 2, 'A', 'a1111111-1111-1111-1111-111111111111',
   'a2222222-2222-2222-2222-222222222222', null, null, null, null),
  ('10000000-0000-0000-0000-000000000003', '11111111-1111-1111-1111-111111111111',
   'group', 1, 1, 'B', 'a1111111-1111-1111-1111-111111111111',
   'a2222222-2222-2222-2222-222222222222', null, null, null, null),
  ('10000000-0000-0000-0000-000000000004', '11111111-1111-1111-1111-111111111111',
   'group', 1, 2, 'B', 'a1111111-1111-1111-1111-111111111111',
   'a2222222-2222-2222-2222-222222222222', null, null, null, null),
  ('10000000-0000-0000-0000-000000000005', '11111111-1111-1111-1111-111111111111',
   'playoff', 1, 1, null, null, null, '1º Grupo A', '2º Grupo B', null, null),
  ('10000000-0000-0000-0000-000000000006', '11111111-1111-1111-1111-111111111111',
   'playoff', 2, 1, null, null, null, null, null,
   '10000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000005');

-- Eliminación directa con dos cruces de equipos explícitos en rondas distintas.
insert into public.matches (tournament_id, phase, round, slot, home_team_id, away_team_id) values
  ('22222222-2222-2222-2222-222222222222', 'playoff', 1, 1,
   'b1111111-1111-1111-1111-111111111111', 'b2222222-2222-2222-2222-222222222222'),
  ('22222222-2222-2222-2222-222222222222', 'playoff', 2, 1,
   'b1111111-1111-1111-1111-111111111111', 'b2222222-2222-2222-2222-222222222222');

-- Un cruce sin equipos con marcador: no se descarta en silencio.
insert into public.matches (tournament_id, phase, round, slot, home_label, away_label, home_score) values
  ('33333333-3333-3333-3333-333333333333', 'playoff', 1, 1, '1º Grupo A', '2º Grupo B', 1);

insert into public.matches (tournament_id, phase, round, slot, home_label, away_label) values
  ('44444444-4444-4444-4444-444444444444', 'custom', 1, 1, 'Alfa', 'Bravo'),
  ('55555555-5555-5555-5555-555555555555', 'round_robin', 1, 1, 'Alfa', 'Bravo');

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"aaaaaaaa-1111-1111-1111-111111111111","role":"authenticated"}',
  true
);

-- ---------------------------------------------------------------------------
-- Grupos + playoff → personalizado: equipos, fecha, cancha y resultados se conservan
-- ---------------------------------------------------------------------------

select lives_ok(
  $$
    select public.update_tournament(
      '11111111-1111-1111-1111-111111111111', 'Grupos a personalizado', 'mixed', 'custom'
    )
  $$,
  'un torneo con partidos se pasa a personalizado'
);

select is(
  (select format from public.tournaments where id = '11111111-1111-1111-1111-111111111111'),
  'custom'::public.tournament_format,
  'el torneo queda en formato personalizado'
);

select is(
  (select count(*)::int from public.matches
    where tournament_id = '11111111-1111-1111-1111-111111111111'),
  4,
  'quedan los cuatro cruces con equipos; las siembras y el derivado se descartan'
);

select is(
  (select count(*)::int from public.matches
    where tournament_id = '11111111-1111-1111-1111-111111111111'
      and phase <> 'custom'),
  0,
  'todos los cruces pasan a la fase personalizada'
);

select is(
  (select count(*)::int from public.matches
    where tournament_id = '11111111-1111-1111-1111-111111111111'
      and (group_name is not null or home_label is not null or away_label is not null
           or home_source_match_id is not null or away_source_match_id is not null)),
  0,
  'la conversión limpia grupo, siembras y vínculos del cuadro'
);

select is(
  (select count(distinct (round, slot))::int from public.matches
    where tournament_id = '11111111-1111-1111-1111-111111111111'),
  4,
  'cada cruce conserva una casilla única en el canva'
);

select is(
  (select count(*)::int from public.matches
    where tournament_id = '11111111-1111-1111-1111-111111111111'
      and round = 1),
  4,
  'las dos rondas de grupo comparten la fecha 1'
);

select is(
  (select min(position_x)::int from public.matches
    where tournament_id = '11111111-1111-1111-1111-111111111111'),
  40,
  'los nodos nacen en la columna de su fecha'
);

select is(
  (select count(*)::int from public.matches
    where tournament_id = '11111111-1111-1111-1111-111111111111'
      and home_team_id is not null and away_team_id is not null),
  4,
  'los dos equipos de cada cruce se conservan'
);

-- ---------------------------------------------------------------------------
-- Eliminación directa → personalizado: las rondas se conservan como fechas
-- ---------------------------------------------------------------------------

select lives_ok(
  $$
    select public.update_tournament(
      '22222222-2222-2222-2222-222222222222', 'Eliminación a personalizado', 'mixed', 'custom'
    )
  $$,
  'la eliminación directa también se convierte'
);

select is(
  (select count(distinct round)::int from public.matches
    where tournament_id = '22222222-2222-2222-2222-222222222222'),
  2,
  'las rondas con equipos quedan como fechas distintas'
);

-- ---------------------------------------------------------------------------
-- Un cruce sin equipos con historia no se descarta
-- ---------------------------------------------------------------------------

select throws_ok(
  $$
    select public.update_tournament(
      '33333333-3333-3333-3333-333333333333', 'Automático con historia', 'mixed', 'custom'
    )
  $$,
  'KR049',
  null,
  'un cruce sin equipos con marcador frena la conversión'
);

-- ---------------------------------------------------------------------------
-- Salir del personalizado con cruces cargados sigue bloqueado
-- ---------------------------------------------------------------------------

select throws_ok(
  $$
    select public.update_tournament(
      '44444444-4444-4444-4444-444444444444', 'Personalizado con cruces', 'mixed', 'round_robin'
    )
  $$,
  'KR048',
  null,
  'no se sale del personalizado con cruces cargados'
);

-- ---------------------------------------------------------------------------
-- Entre formatos automáticos el cambio sigue permitido
-- ---------------------------------------------------------------------------

select lives_ok(
  $$
    select public.update_tournament(
      '55555555-5555-5555-5555-555555555555', 'Automático a automático', 'mixed',
      'single_elimination'
    )
  $$,
  'entre formatos automáticos el cambio con partidos sigue permitido'
);

select is(
  (select format from public.tournaments where id = '55555555-5555-5555-5555-555555555555'),
  'single_elimination'::public.tournament_format,
  'el formato automático nuevo se guarda'
);

-- ---------------------------------------------------------------------------
-- La frontera se cruza con el cuadro vacío
-- ---------------------------------------------------------------------------

select lives_ok(
  $$
    select public.update_tournament(
      '66666666-6666-6666-6666-666666666666', 'Automático vacío', 'mixed', 'custom'
    )
  $$,
  'sin partidos se entra al formato personalizado'
);

select is(
  (select format from public.tournaments where id = '66666666-6666-6666-6666-666666666666'),
  'custom'::public.tournament_format,
  'el torneo vacío queda en formato personalizado'
);

select lives_ok(
  $$
    select public.update_tournament(
      '77777777-7777-7777-7777-777777777777', 'Personalizado vacío', 'mixed', 'round_robin'
    )
  $$,
  'sin cruces se sale del formato personalizado'
);

select is(
  (select format from public.tournaments where id = '77777777-7777-7777-7777-777777777777'),
  'round_robin'::public.tournament_format,
  'el formato automático nuevo se guarda al salir del personalizado'
);

-- ---------------------------------------------------------------------------
-- El permiso manda: sin administrar, el rechazo es KR013
-- ---------------------------------------------------------------------------

select set_config(
  'request.jwt.claims',
  '{"sub":"bbbbbbbb-2222-2222-2222-222222222222","role":"authenticated"}',
  true
);

select throws_ok(
  $$
    select public.update_tournament(
      '44444444-4444-4444-4444-444444444444', 'Personalizado con cruces', 'mixed', 'round_robin'
    )
  $$,
  'KR013',
  null,
  'quien no administra recibe permiso denegado, no el detalle del fixture'
);

select * from finish();

rollback;
