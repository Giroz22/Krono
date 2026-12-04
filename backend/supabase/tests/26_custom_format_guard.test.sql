-- Formatos y fixture: la frontera del formato personalizado exige un cuadro vacío.
--
-- Normativo:
--   * docs/SCOPE-V1.md §11 — en formato personalizado el cuadro se arma a mano; un mapa no puede
--     mostrar a la vez la tarjeta de grupo y el nodo personalizado.
--   * docs/SCOPE-V1.md §1 — los formatos automáticos siguen intercambiándose con partidos cargados;
--     el generador reemplaza el cuadro y se niega con resultados (`KR042`).
--
-- Se ejercita con los roles de la Data API: `set local role` + `request.jwt.claims`.

begin;

select plan(10);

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

-- Automático con partidos, personalizado con partidos, y los dos vacíos.
insert into public.tournaments (id, slug, name, category, format, owner_id) values
  ('11111111-1111-1111-1111-111111111111', 'auto-con-partidos', 'Automático con partidos',
   'mixed', 'round_robin', 'aaaaaaaa-1111-1111-1111-111111111111'),
  ('22222222-2222-2222-2222-222222222222', 'personalizado-con-partidos',
   'Personalizado con partidos', 'mixed', 'custom', 'aaaaaaaa-1111-1111-1111-111111111111'),
  ('33333333-3333-3333-3333-333333333333', 'auto-vacio', 'Automático vacío',
   'mixed', 'round_robin', 'aaaaaaaa-1111-1111-1111-111111111111'),
  ('44444444-4444-4444-4444-444444444444', 'personalizado-vacio', 'Personalizado vacío',
   'mixed', 'custom', 'aaaaaaaa-1111-1111-1111-111111111111');

insert into public.matches (tournament_id, phase, round, slot, home_label, away_label) values
  ('11111111-1111-1111-1111-111111111111', 'round_robin', 1, 1, 'Alfa', 'Bravo'),
  ('22222222-2222-2222-2222-222222222222', 'custom', 1, 1, 'Alfa', 'Bravo');

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"aaaaaaaa-1111-1111-1111-111111111111","role":"authenticated"}',
  true
);

-- ---------------------------------------------------------------------------
-- Entrar al personalizado con partidos cargados
-- ---------------------------------------------------------------------------

select throws_ok(
  $$
    select public.update_tournament(
      '11111111-1111-1111-1111-111111111111', 'Automático con partidos', 'mixed', 'custom'
    )
  $$,
  'KR048',
  null,
  'no se entra al formato personalizado con partidos cargados'
);

select is(
  (select format from public.tournaments where id = '11111111-1111-1111-1111-111111111111'),
  'round_robin'::public.tournament_format,
  'el rechazo no cambia el formato'
);

-- Los formatos automáticos siguen intercambiándose: el generador reemplaza el cuadro.
select lives_ok(
  $$
    select public.update_tournament(
      '11111111-1111-1111-1111-111111111111', 'Automático con partidos', 'mixed',
      'single_elimination'
    )
  $$,
  'entre formatos automáticos el cambio con partidos sigue permitido'
);

select is(
  (select format from public.tournaments where id = '11111111-1111-1111-1111-111111111111'),
  'single_elimination'::public.tournament_format,
  'el formato automático nuevo se guarda'
);

-- ---------------------------------------------------------------------------
-- Salir del personalizado con cruces cargados
-- ---------------------------------------------------------------------------

select throws_ok(
  $$
    select public.update_tournament(
      '22222222-2222-2222-2222-222222222222', 'Personalizado con partidos', 'mixed', 'round_robin'
    )
  $$,
  'KR048',
  null,
  'no se sale del formato personalizado con cruces cargados'
);

-- ---------------------------------------------------------------------------
-- La frontera se cruza con el cuadro vacío
-- ---------------------------------------------------------------------------

select lives_ok(
  $$
    select public.update_tournament(
      '33333333-3333-3333-3333-333333333333', 'Automático vacío', 'mixed', 'custom'
    )
  $$,
  'sin partidos se entra al formato personalizado'
);

select is(
  (select format from public.tournaments where id = '33333333-3333-3333-3333-333333333333'),
  'custom'::public.tournament_format,
  'el torneo queda en formato personalizado'
);

select lives_ok(
  $$
    select public.update_tournament(
      '44444444-4444-4444-4444-444444444444', 'Personalizado vacío', 'mixed', 'round_robin'
    )
  $$,
  'sin cruces se sale del formato personalizado'
);

select is(
  (select format from public.tournaments where id = '44444444-4444-4444-4444-444444444444'),
  'round_robin'::public.tournament_format,
  'el formato automático nuevo se guarda al salir del personalizado'
);

-- ---------------------------------------------------------------------------
-- El permiso manda: sin administrar, el rechazo es KR013 y no KR048
-- ---------------------------------------------------------------------------

select set_config(
  'request.jwt.claims',
  '{"sub":"bbbbbbbb-2222-2222-2222-222222222222","role":"authenticated"}',
  true
);

select throws_ok(
  $$
    select public.update_tournament(
      '11111111-1111-1111-1111-111111111111', 'Automático con partidos', 'mixed', 'custom'
    )
  $$,
  'KR013',
  null,
  'quien no administra recibe permiso denegado, no el detalle del fixture'
);

select * from finish();

rollback;
