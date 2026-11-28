-- Foto de perfil: la columna, su constraint y el bucket `avatars` con sus políticas de Storage.
--
-- Normativo: docs/ARCHITECTURE.md § Autorización (RLS es el único límite real; toda tabla con
-- datos nuevos nace con políticas) y § Contrato entre backend y frontend (el esquema es el
-- contrato: el perfil guarda la ruta del objeto, no una URL).
--
-- Los roles se ejercitan como los ve la Data API: `set local role` + `request.jwt.claims`.
--
-- Nota sobre Storage en pgTAP: `storage.objects` tiene un trigger BEFORE DELETE por sentencia
-- (`storage.protect_delete`) que aborta cualquier DELETE que no venga de la Storage API. Por eso la
-- política de `delete` se verifica por definición (pg_policies) y no ejecutándola; las de `select`,
-- `insert` y `update` se verifican con comportamiento real.

begin;

select plan(26);

-- ---------------------------------------------------------------------------
-- Fixtures: dos cuentas con perfil (el trigger de auth.users lo crea)
-- ---------------------------------------------------------------------------
--   E  e1e1e1e1  e@example.test   dueña de su carpeta
--   F  f1f1f1f1  f@example.test   otra persona, para probar la escritura cruzada

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'e1e1e1e1-1111-1111-1111-111111111111',
   'authenticated', 'authenticated', 'e@example.test', '', now(),
   '{"provider":"email","providers":["email"]}', '{"full_name":"Dueña E"}',
   '2026-02-01T00:00:00Z', '2026-02-01T00:00:00Z'),
  ('00000000-0000-0000-0000-000000000000', 'f1f1f1f1-2222-2222-2222-222222222222',
   'authenticated', 'authenticated', 'f@example.test', '', now(),
   '{"provider":"email","providers":["email"]}', '{"full_name":"Otra F"}',
   '2026-02-02T00:00:00Z', '2026-02-02T00:00:00Z');

-- Bucket señuelo: sirve para probar que las políticas de `avatars` no abren otros buckets.
-- (Se descarta con el rollback del final del archivo.)
insert into storage.buckets (id, name, public)
values ('avatar-test-decoy', 'avatar-test-decoy', false);

insert into storage.objects (bucket_id, name)
values ('avatar-test-decoy', 'e1e1e1e1-1111-1111-1111-111111111111/ajena.png');

-- ---------------------------------------------------------------------------
-- Estructura: columna, constraint y bucket
-- ---------------------------------------------------------------------------

select has_column('public', 'profiles', 'avatar_path', 'existe public.profiles.avatar_path');
select col_type_is('public', 'profiles', 'avatar_path', 'text', 'avatar_path es text');
select col_is_null('public', 'profiles', 'avatar_path', 'avatar_path es nullable');

select is(
  (select count(*)::int
   from pg_constraint
   where conrelid = 'public.profiles'::regclass
     and conname = 'profiles_avatar_path_valid'
     and contype = 'c'
     and convalidated),
  1,
  'existe el constraint profiles_avatar_path_valid, validado'
);

select is(
  (select file_size_limit from storage.buckets where id = 'avatars'),
  2097152::bigint,
  'el bucket avatars limita el archivo a 2 MiB'
);
select is(
  (select public from storage.buckets where id = 'avatars'),
  true,
  'el bucket avatars es público: la foto se ve sin sesión'
);
select is(
  (select array_to_string(array_agg(mime order by mime), ',')
   from storage.buckets b, unnest(b.allowed_mime_types) as mime
   where b.id = 'avatars'),
  'image/jpeg,image/png,image/webp',
  'el bucket avatars acepta solo PNG, JPEG y WebP'
);

-- ---------------------------------------------------------------------------
-- Constraint: la ruta tiene que ser de la carpeta propia, sin `..` y acotada
-- ---------------------------------------------------------------------------

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"e1e1e1e1-1111-1111-1111-111111111111","role":"authenticated"}',
  true
);

-- Ruta válida: `profiles_update_self` (política existente, no se duplica) la deja guardar.
select lives_ok(
  $$ update public.profiles
     set avatar_path = 'e1e1e1e1-1111-1111-1111-111111111111/foto.png'
     where id = 'e1e1e1e1-1111-1111-1111-111111111111' $$,
  'profiles_update_self permite guardar una ruta válida en el perfil propio'
);
select is(
  (select avatar_path from public.profiles where id = 'e1e1e1e1-1111-1111-1111-111111111111'),
  'e1e1e1e1-1111-1111-1111-111111111111/foto.png',
  'la ruta válida queda guardada'
);

select throws_ok(
  $$ update public.profiles
     set avatar_path = 'f1f1f1f1-2222-2222-2222-222222222222/foto.png'
     where id = 'e1e1e1e1-1111-1111-1111-111111111111' $$,
  '23514',
  null,
  'se rechaza una ruta en la carpeta de otra persona'
);
select throws_ok(
  $$ update public.profiles
     set avatar_path = 'e1e1e1e1-1111-1111-1111-111111111111/../f1f1f1f1-2222-2222-2222-222222222222/foto.png'
     where id = 'e1e1e1e1-1111-1111-1111-111111111111' $$,
  '23514',
  null,
  'se rechaza una ruta con ..'
);
select throws_ok(
  format(
    $$ update public.profiles
       set avatar_path = %L
       where id = 'e1e1e1e1-1111-1111-1111-111111111111' $$,
    'e1e1e1e1-1111-1111-1111-111111111111/' || repeat('a', 200)
  ),
  '23514',
  null,
  'se rechaza una ruta de más de 200 caracteres'
);

-- ---------------------------------------------------------------------------
-- profiles: nadie escribe el avatar de otra persona (RLS, no solo el constraint)
-- ---------------------------------------------------------------------------

reset role;
select set_config('request.jwt.claims', '', true);
set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"f1f1f1f1-2222-2222-2222-222222222222","role":"authenticated"}',
  true
);

update public.profiles
set avatar_path = 'f1f1f1f1-2222-2222-2222-222222222222/intruso.png'
where id = 'e1e1e1e1-1111-1111-1111-111111111111';

reset role;
select set_config('request.jwt.claims', '', true);

select is(
  (select avatar_path from public.profiles where id = 'e1e1e1e1-1111-1111-1111-111111111111'),
  'e1e1e1e1-1111-1111-1111-111111111111/foto.png',
  'otra persona no puede sobrescribir el avatar ajeno'
);

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"f1f1f1f1-2222-2222-2222-222222222222","role":"authenticated"}',
  true
);

select lives_ok(
  $$ update public.profiles
     set avatar_path = 'f1f1f1f1-2222-2222-2222-222222222222/foto.webp'
     where id = 'f1f1f1f1-2222-2222-2222-222222222222' $$,
  'cada persona guarda su propio avatar'
);

-- ---------------------------------------------------------------------------
-- Políticas de storage.objects (definición)
-- ---------------------------------------------------------------------------

reset role;
select set_config('request.jwt.claims', '', true);

select is(
  (select count(*)::int
   from pg_policies
   where schemaname = 'storage'
     and tablename = 'objects'
     and policyname like 'avatars_%'),
  4,
  'el bucket avatars tiene cuatro políticas: select, insert, update y delete'
);

select is(
  (select array_to_string(roles, ',')
   from pg_policies
   where schemaname = 'storage' and tablename = 'objects' and policyname = 'avatars_select_public'),
  'anon,authenticated',
  'la lectura de avatars alcanza a anon y authenticated'
);

select is(
  (select array_to_string(roles, ',')
   from pg_policies
   where schemaname = 'storage' and tablename = 'objects' and policyname = 'avatars_insert_own'),
  'authenticated',
  'la escritura de avatars es solo para sesiones autenticadas'
);

select is(
  (select cmd
   from pg_policies
   where schemaname = 'storage' and tablename = 'objects' and policyname = 'avatars_update_own'),
  'UPDATE',
  'existe la política de update sobre avatars'
);

select is(
  (select cmd
   from pg_policies
   where schemaname = 'storage' and tablename = 'objects' and policyname = 'avatars_delete_own'),
  'DELETE',
  'existe la política de delete sobre avatars (verificada por definición: el trigger de Storage aborta el DELETE directo)'
);

-- ---------------------------------------------------------------------------
-- Storage: lectura pública, escritura solo en la carpeta propia
-- ---------------------------------------------------------------------------

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"e1e1e1e1-1111-1111-1111-111111111111","role":"authenticated"}',
  true
);

select lives_ok(
  $$ insert into storage.objects (bucket_id, name)
     values ('avatars', 'e1e1e1e1-1111-1111-1111-111111111111/foto.png') $$,
  'una sesión autenticada sube un objeto a su propia carpeta'
);
select throws_ok(
  $$ insert into storage.objects (bucket_id, name)
     values ('avatars', 'f1f1f1f1-2222-2222-2222-222222222222/robo.png') $$,
  '42501',
  null,
  'no se puede subir a la carpeta de otra persona'
);

-- Otra sesión autenticada: lee, pero no puede modificar el objeto ajeno.
reset role;
select set_config('request.jwt.claims', '', true);
set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"f1f1f1f1-2222-2222-2222-222222222222","role":"authenticated"}',
  true
);

select is(
  (select count(*)::int
   from storage.objects
   where bucket_id = 'avatars'
     and name = 'e1e1e1e1-1111-1111-1111-111111111111/foto.png'),
  1,
  'una sesión autenticada lee el objeto de otra persona (bucket público)'
);

update storage.objects
set metadata = '{"intruso":true}'::jsonb
where bucket_id = 'avatars'
  and name = 'e1e1e1e1-1111-1111-1111-111111111111/foto.png';

reset role;
select set_config('request.jwt.claims', '', true);

select is(
  (select metadata
   from storage.objects
   where bucket_id = 'avatars'
     and name = 'e1e1e1e1-1111-1111-1111-111111111111/foto.png'),
  null,
  'otra persona no puede modificar el objeto ajeno'
);

-- anon: lee las fotos públicas, no escribe, y no ve otros buckets.
set local role anon;

select is(
  (select count(*)::int
   from storage.objects
   where bucket_id = 'avatars'
     and name = 'e1e1e1e1-1111-1111-1111-111111111111/foto.png'),
  1,
  'anon lee la foto del bucket público sin sesión'
);
select is(
  (select count(*)::int from storage.objects where bucket_id = 'avatar-test-decoy'),
  0,
  'las políticas de avatars no abren otros buckets'
);
select throws_ok(
  $$ insert into storage.objects (bucket_id, name)
     values ('avatars', 'e1e1e1e1-1111-1111-1111-111111111111/anon.png') $$,
  '42501',
  null,
  'anon no puede subir a avatars'
);

reset role;
select set_config('request.jwt.claims', '', true);

select * from finish();
rollback;
