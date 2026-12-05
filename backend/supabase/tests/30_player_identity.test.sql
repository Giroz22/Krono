-- Identidad del deportista: documento y correo en una tabla privada.
--
-- Normativo:
--   * docs/SCOPE-V1.md §6 — la consulta pública no expone datos personales.
--   * docs/rules-cmas.md §2 — el plantel es del torneo; la identidad de la persona no.
--
-- Lo que se verifica: que la tabla exista, que impida el mismo documento dos veces en el torneo y
-- que **nadie fuera de la organización o la propia persona** pueda leerla.

begin;

select plan(10);

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'aaaaaaaa-8888-8888-8888-888888888888',
   'authenticated', 'authenticated', 'duenia-identidad@example.test', '', now(),
   '{"provider":"email","providers":["email"]}', '{"full_name":"Dueña"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'bbbbbbbb-8888-8888-8888-888888888888',
   'authenticated', 'authenticated', 'ajena-identidad@example.test', '', now(),
   '{"provider":"email","providers":["email"]}', '{"full_name":"Ajena"}', now(), now());

insert into public.tournaments (id, slug, name, category, format, status, is_public, owner_id)
values ('55555555-8888-8888-8888-888888888888', 'identidad', 'Torneo con identidad',
        'mixed', 'round_robin', 'published', true,
        'aaaaaaaa-8888-8888-8888-888888888888');

insert into public.teams (id, tournament_id, name)
values ('66666666-8888-8888-8888-888888888888', '55555555-8888-8888-8888-888888888888', 'Alfa');

insert into public.players (id, tournament_id, team_id, first_name, category, user_id) values
  ('77777777-8888-8888-8888-888888888881', '55555555-8888-8888-8888-888888888888',
   '66666666-8888-8888-8888-888888888888', 'Ana', 'Sub 19 Femenina',
   'bbbbbbbb-8888-8888-8888-888888888888'),
  ('77777777-8888-8888-8888-888888888882', '55555555-8888-8888-8888-888888888888',
   '66666666-8888-8888-8888-888888888888', 'Bruno', 'Sub 24 Masculina', null);

insert into public.player_identity (player_id, tournament_id, document_id, email) values
  ('77777777-8888-8888-8888-888888888881', '55555555-8888-8888-8888-888888888888',
   '1025895211', 'ana@example.test'),
  ('77777777-8888-8888-8888-888888888882', '55555555-8888-8888-8888-888888888888',
   '1038262395', 'bruno@example.test');

-- ---------------------------------------------------------------------------
-- Modelo
-- ---------------------------------------------------------------------------

select has_table('public', 'player_identity', 'existe la tabla de identidad del deportista');

select is(
  (select relrowsecurity from pg_class where oid = 'public.player_identity'::regclass),
  true,
  'player_identity nace con RLS'
);

select throws_ok(
  $$
    insert into public.player_identity (player_id, tournament_id, document_id, email)
    values ('77777777-8888-8888-8888-888888888882', '55555555-8888-8888-8888-888888888888',
            '1025895211', 'otro@example.test')
  $$,
  '23505',
  null,
  'el mismo documento no entra dos veces en el torneo'
);

select is(
  (select count(*)::int from public.player_identity),
  2,
  'las dos identidades quedaron guardadas'
);

-- ---------------------------------------------------------------------------
-- Quién la lee
-- ---------------------------------------------------------------------------

select ok(
  has_table_privilege('authenticated', 'public.player_identity', 'select'),
  'la sesión iniciada puede leerla (la RLS decide las filas)'
);

select ok(
  not has_table_privilege('anon', 'public.player_identity', 'select'),
  'el anónimo no tiene ni el privilegio de tabla'
);

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"aaaaaaaa-8888-8888-8888-888888888888","role":"authenticated"}',
  true
);

select is(
  (select count(*)::int from public.player_identity),
  2,
  'la dueña del torneo ve todas las identidades de su torneo'
);

select set_config(
  'request.jwt.claims',
  '{"sub":"bbbbbbbb-8888-8888-8888-888888888888","role":"authenticated"}',
  true
);

select is(
  (select count(*)::int from public.player_identity),
  1,
  'la deportista vinculada ve solo su propia identidad'
);

-- La tabla del plantel sigue siendo pública: el documento no viaja con ella.
select is(
  (select count(*) from information_schema.columns
   where table_schema = 'public' and table_name = 'players' and column_name = 'document_id'),
  0::bigint,
  'players no expone el documento'
);

select is(
  (select count(*) from information_schema.columns
   where table_schema = 'public' and table_name = 'profiles' and column_name in ('document_id', 'email')),
  0::bigint,
  'profiles tampoco expone documento ni correo'
);

select * from finish();

rollback;
