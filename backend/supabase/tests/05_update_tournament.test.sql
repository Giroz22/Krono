-- Edición de un torneo existente: public.update_tournament.
--
-- Normativo:
--   * docs/SCOPE-V1.md §1 (Torneo) — nombre, fechas, sede, categoría y formato son datos del
--     torneo; quien lo administra los corrige sin borrarlo.
--   * docs/ARCHITECTURE.md § Autorización — el permiso es `app.can_manage_tournament`: dueño o
--     staff con rol `admin`. Un anotador (`scorer`) no edita datos del torneo.
--   * El slug no cambia al renombrar: es la identidad pública (URL e invitaciones).
--
-- Los roles se ejercitan como los ve la Data API: `set local role` + `request.jwt.claims`.

begin;

select plan(30);

-- ---------------------------------------------------------------------------
-- Fixtures: dueña, staff administrador, staff anotador y una persona ajena
-- ---------------------------------------------------------------------------
--   A  aaaaaaaa  dueña
--   S  cccccccc  staff con rol admin
--   X  dddddddd  staff con rol scorer (no edita datos)
--   H  bbbbbbbb  persona sin vínculo con el torneo

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'aaaaaaaa-1111-1111-1111-111111111111',
   'authenticated', 'authenticated', 'owner@example.test', '', now(),
   '{"provider":"email","providers":["email"]}', '{"full_name":"Dueña"}',
   '2026-03-01T00:00:00Z', '2026-03-01T00:00:00Z'),
  ('00000000-0000-0000-0000-000000000000', 'bbbbbbbb-2222-2222-2222-222222222222',
   'authenticated', 'authenticated', 'outsider@example.test', '', now(),
   '{"provider":"email","providers":["email"]}', '{"full_name":"Ajena"}',
   '2026-03-02T00:00:00Z', '2026-03-02T00:00:00Z'),
  ('00000000-0000-0000-0000-000000000000', 'cccccccc-3333-3333-3333-333333333333',
   'authenticated', 'authenticated', 'staff-admin@example.test', '', now(),
   '{"provider":"email","providers":["email"]}', '{"full_name":"Staff Admin"}',
   '2026-03-03T00:00:00Z', '2026-03-03T00:00:00Z'),
  ('00000000-0000-0000-0000-000000000000', 'dddddddd-4444-4444-4444-444444444444',
   'authenticated', 'authenticated', 'scorer@example.test', '', now(),
   '{"provider":"email","providers":["email"]}', '{"full_name":"Anotador"}',
   '2026-03-04T00:00:00Z', '2026-03-04T00:00:00Z');

-- Torneo de trabajo, creado por la dueña.
insert into public.tournaments (
  id, slug, name, category, format, owner_id, venue, starts_on, ends_on
) values (
  '11111111-1111-1111-1111-111111111111', 'copa-de-prueba', 'Copa de Prueba',
  'mixed', 'round_robin', 'aaaaaaaa-1111-1111-1111-111111111111',
  'Pileta Central', '2026-11-01', '2026-11-02'
);

insert into public.tournament_staff (tournament_id, profile_id, role) values
  ('11111111-1111-1111-1111-111111111111', 'cccccccc-3333-3333-3333-333333333333', 'admin'),
  ('11111111-1111-1111-1111-111111111111', 'dddddddd-4444-4444-4444-444444444444', 'scorer');

-- ---------------------------------------------------------------------------
-- Estructura y privilegios
-- ---------------------------------------------------------------------------

select has_function(
  'public',
  'update_tournament',
  array['uuid', 'text', 'public.tournament_category', 'public.tournament_format', 'date', 'date', 'text', 'text'],
  'existe public.update_tournament con la firma acordada'
);

select is(
  (select prosecdef from pg_proc
   where oid = 'public.update_tournament(uuid, text, public.tournament_category, public.tournament_format, date, date, text, text)'::regprocedure),
  true,
  'update_tournament es security definer'
);

select is(
  (select array_to_string(proconfig, ',') from pg_proc
   where oid = 'public.update_tournament(uuid, text, public.tournament_category, public.tournament_format, date, date, text, text)'::regprocedure),
  'search_path=public, pg_temp',
  'update_tournament fija search_path = public, pg_temp'
);

select is(
  (select prorettype = 'public.tournaments'::regtype from pg_proc
   where oid = 'public.update_tournament(uuid, text, public.tournament_category, public.tournament_format, date, date, text, text)'::regprocedure),
  true,
  'update_tournament devuelve la fila de public.tournaments'
);

-- ---------------------------------------------------------------------------
-- La dueña corrige todos los datos
-- ---------------------------------------------------------------------------

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"aaaaaaaa-1111-1111-1111-111111111111","role":"authenticated"}',
  true
);

select lives_ok(
  $$
    select public.update_tournament(
      '11111111-1111-1111-1111-111111111111',
      '  Copa de Primavera  ',
      'women',
      'groups_playoff',
      '2027-03-14',
      '2027-03-15',
      '  Pileta del Club  '
    )
  $$,
  'la dueña edita el torneo'
);

select is(
  (select name from public.tournaments where id = '11111111-1111-1111-1111-111111111111'),
  'Copa de Primavera',
  'el nombre se guarda recortado'
);

select is(
  (select venue from public.tournaments where id = '11111111-1111-1111-1111-111111111111'),
  'Pileta del Club',
  'la sede se guarda recortada'
);

select is(
  (select category from public.tournaments where id = '11111111-1111-1111-1111-111111111111'),
  'women'::public.tournament_category,
  'la categoría se actualiza'
);

select is(
  (select format from public.tournaments where id = '11111111-1111-1111-1111-111111111111'),
  'groups_playoff'::public.tournament_format,
  'el formato se actualiza'
);

select is(
  (select starts_on from public.tournaments where id = '11111111-1111-1111-1111-111111111111'),
  '2027-03-14'::date,
  'la fecha de inicio se actualiza'
);

select is(
  (select ends_on from public.tournaments where id = '11111111-1111-1111-1111-111111111111'),
  '2027-03-15'::date,
  'la fecha de fin se actualiza'
);

select is(
  (select slug from public.tournaments where id = '11111111-1111-1111-1111-111111111111'),
  'copa-de-prueba',
  'el slug no cambia al renombrar: la URL del torneo sigue viva'
);

select is(
  (select status from public.tournaments where id = '11111111-1111-1111-1111-111111111111'),
  'draft'::public.tournament_status,
  'editar datos no cambia el estado'
);

select is(
  (select owner_id from public.tournaments where id = '11111111-1111-1111-1111-111111111111'),
  'aaaaaaaa-1111-1111-1111-111111111111'::uuid,
  'editar datos no cambia el dueño'
);

-- Un vacío limpia el dato; las dos fechas pueden quedar nulas.
select lives_ok(
  $$
    select public.update_tournament(
      '11111111-1111-1111-1111-111111111111',
      'Copa de Primavera',
      'women',
      'groups_playoff',
      null,
      null,
      '   '
    )
  $$,
  'un torneo puede quedar sin fechas ni sede'
);

select is(
  (select venue from public.tournaments where id = '11111111-1111-1111-1111-111111111111'),
  null,
  'la sede en blanco se guarda como NULL, no como cadena vacía'
);

select is(
  (select starts_on from public.tournaments where id = '11111111-1111-1111-1111-111111111111'),
  null,
  'la fecha de inicio vacía se guarda como NULL'
);

-- ---------------------------------------------------------------------------
-- Validaciones
-- ---------------------------------------------------------------------------

select throws_ok(
  $$
    select public.update_tournament('11111111-1111-1111-1111-111111111111', 'ab', 'women', 'round_robin')
  $$,
  'KR009',
  'tournament_name_invalid',
  'un nombre de menos de 3 caracteres se rechaza'
);

select throws_ok(
  $$
    select public.update_tournament(
      '11111111-1111-1111-1111-111111111111', repeat('a', 121), 'women', 'round_robin'
    )
  $$,
  'KR009',
  'tournament_name_invalid',
  'un nombre de más de 120 caracteres se rechaza'
);

select throws_ok(
  $$
    select public.update_tournament(
      '11111111-1111-1111-1111-111111111111', 'Copa Válida', 'women', 'round_robin',
      '2027-05-10', '2027-05-09'
    )
  $$,
  'KR010',
  'tournament_dates_invalid',
  'un fin anterior al inicio se rechaza'
);

select throws_ok(
  $$
    select public.update_tournament(
      '11111111-1111-1111-1111-111111111111', 'Copa Válida', 'women', 'round_robin',
      null, null, repeat('x', 121)
    )
  $$,
  'KR011',
  'tournament_venue_too_long',
  'una sede de más de 120 caracteres se rechaza'
);

select throws_ok(
  $$
    select public.update_tournament(
      '99999999-9999-9999-9999-999999999999', 'Copa Fantasma', 'women', 'round_robin'
    )
  $$,
  'KR007',
  'tournament_not_found: 99999999-9999-9999-9999-999999999999',
  'un torneo inexistente responde KR007'
);

select is(
  (select name from public.tournaments where id = '11111111-1111-1111-1111-111111111111'),
  'Copa de Primavera',
  'un intento rechazado no deja el torneo a medio editar'
);

-- ---------------------------------------------------------------------------
-- Staff: el administrador edita, el anotador no
-- ---------------------------------------------------------------------------

select set_config(
  'request.jwt.claims',
  '{"sub":"cccccccc-3333-3333-3333-333333333333","role":"authenticated"}',
  true
);

select lives_ok(
  $$
    select public.update_tournament(
      '11111111-1111-1111-1111-111111111111', 'Copa del Staff', 'women', 'round_robin'
    )
  $$,
  'el staff con rol admin puede editar los datos del torneo'
);

select is(
  (select name from public.tournaments where id = '11111111-1111-1111-1111-111111111111'),
  'Copa del Staff',
  'el cambio del staff admin queda guardado'
);

select set_config(
  'request.jwt.claims',
  '{"sub":"dddddddd-4444-4444-4444-444444444444","role":"authenticated"}',
  true
);

select throws_ok(
  $$
    select public.update_tournament(
      '11111111-1111-1111-1111-111111111111', 'Copa del Anotador', 'women', 'round_robin'
    )
  $$,
  'KR013',
  'tournament_not_editable: 11111111-1111-1111-1111-111111111111',
  'un anotador no edita los datos del torneo'
);

select is(
  (select name from public.tournaments where id = '11111111-1111-1111-1111-111111111111'),
  'Copa del Staff',
  'el rechazo del anotador no cambia nada'
);

-- ---------------------------------------------------------------------------
-- Ajenos y sin sesión
-- ---------------------------------------------------------------------------

select set_config(
  'request.jwt.claims',
  '{"sub":"bbbbbbbb-2222-2222-2222-222222222222","role":"authenticated"}',
  true
);

select throws_ok(
  $$
    select public.update_tournament(
      '11111111-1111-1111-1111-111111111111', 'Copa Ajena', 'women', 'round_robin'
    )
  $$,
  'KR013',
  'tournament_not_editable: 11111111-1111-1111-1111-111111111111',
  'quien no administra el torneo no puede editarlo'
);

reset role;
select set_config('request.jwt.claims', '', true);
set local role anon;

select throws_ok(
  $$
    select public.update_tournament(
      '11111111-1111-1111-1111-111111111111', 'Copa Anónima', 'women', 'round_robin'
    )
  $$,
  '42501',
  null,
  'anon no puede invocar la edición: el privilegio se recortó'
);

reset role;
select set_config('request.jwt.claims', '', true);
set local role authenticated;
select set_config('request.jwt.claims', '{"role":"authenticated"}', true);

select throws_ok(
  $$
    select public.update_tournament(
      '11111111-1111-1111-1111-111111111111', 'Copa Sin Actor', 'women', 'round_robin'
    )
  $$,
  'KR012',
  'not_authenticated',
  'authenticated sin sub en el JWT no tiene actor'
);

select * from finish();

rollback;
