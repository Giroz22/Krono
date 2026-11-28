-- Esquema base y RLS de Krono.
-- Verifica estructura, el alta automática de perfil y el comportamiento de las políticas
-- con los roles reales de la Data API (anon, authenticated).

begin;

select plan(16);

-- ---------------------------------------------------------------------------
-- Estructura
-- ---------------------------------------------------------------------------

select has_table('public', 'profiles', 'existe public.profiles');
select has_table('public', 'tournaments', 'existe public.tournaments');
select has_table('public', 'tournament_staff', 'existe public.tournament_staff');

select is(
  (select relrowsecurity from pg_class where oid = 'public.profiles'::regclass),
  true,
  'RLS activo en profiles'
);
select is(
  (select relrowsecurity from pg_class where oid = 'public.tournaments'::regclass),
  true,
  'RLS activo en tournaments'
);
select is(
  (select relrowsecurity from pg_class where oid = 'public.tournament_staff'::regclass),
  true,
  'RLS activo en tournament_staff'
);

select has_function('app', 'can_manage_tournament', array['uuid'], 'existe app.can_manage_tournament');
select has_function(
  'app',
  'has_tournament_role',
  array['uuid', 'public.staff_role[]'],
  'existe app.has_tournament_role'
);

-- ---------------------------------------------------------------------------
-- Alta de usuario: cualquier vía de auth crea el perfil
-- ---------------------------------------------------------------------------

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values (
  '00000000-0000-0000-0000-000000000000',
  '11111111-1111-1111-1111-111111111111',
  'authenticated', 'authenticated', 'organizador@example.test', '',
  now(),
  '{"provider":"email","providers":["email"]}',
  '{"full_name":"Organizadora de Prueba"}',
  now(), now()
);

select is(
  (select display_name from public.profiles where id = '11111111-1111-1111-1111-111111111111'),
  'Organizadora de Prueba',
  'el alta en auth.users crea el perfil con el nombre provisto'
);

-- ---------------------------------------------------------------------------
-- RLS: anon no escribe, el dueño sí, el borrador no se ve
-- ---------------------------------------------------------------------------

set local role anon;

select throws_ok(
  $$
    insert into public.tournaments (slug, name, category, format, owner_id)
    values ('torneo-anon', 'Torneo anónimo', 'mixed', 'round_robin',
            '11111111-1111-1111-1111-111111111111')
  $$,
  '42501',
  null,
  'anon no puede crear torneos'
);

reset role;
set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}',
  true
);

select lives_ok(
  $$
    insert into public.tournaments (slug, name, category, format, owner_id)
    values ('copa-test', 'Copa de Prueba', 'mixed', 'round_robin',
            '11111111-1111-1111-1111-111111111111')
  $$,
  'un usuario autenticado crea un torneo propio'
);

select is(
  app.is_tournament_owner(
    (select id from public.tournaments where slug = 'copa-test')
  ),
  true,
  'el creador es reconocido como dueño del torneo'
);

select lives_ok(
  $$
    update public.tournaments
    set status = 'published'
    where slug = 'copa-test'
  $$,
  'el dueño publica su torneo'
);

reset role;
select set_config('request.jwt.claims', '', true);
set local role anon;

select is(
  (select count(*)::int from public.tournaments),
  1,
  'anon ve el torneo publicado y público'
);

reset role;

update public.tournaments
set status = 'draft'
where slug = 'copa-test';

set local role anon;
select is(
  (select count(*)::int from public.tournaments),
  0,
  'anon no ve un torneo en borrador'
);

reset role;

-- ---------------------------------------------------------------------------
-- Reglas de integridad del torneo
-- ---------------------------------------------------------------------------

select throws_ok(
  $$
    insert into public.tournaments (slug, name, category, format, owner_id, squad_max, lineup_max)
    values ('copa-invalida', 'Copa Inválida', 'mixed', 'round_robin',
            '11111111-1111-1111-1111-111111111111', 10, 12)
  $$,
  '23514',
  null,
  'no se permite más convocados que plantel'
);

select * from finish();
rollback;
