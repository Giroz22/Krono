-- El administrador de plataforma escribe la foto y el banner de cualquier cuenta.
--
-- Defecto que cierra: las políticas de los buckets `avatars` y `profile-banners` sólo dejaban
-- escribir en la carpeta propia, así que subir la foto de otra cuenta desde el panel del
-- administrador fallaba con el mensaje de conexión mientras la foto de un deportista se subía sin
-- problema (esa carpeta la habilita `app.can_edit_player`, que ya incluye al administrador).
--
-- Se prueba sobre `storage.objects`, que es donde vive la RLS de los buckets: la política se
-- ejercita de verdad, no se lee el catálogo.

begin;

select plan(8);

-- Dos cuentas: la administradora de plataforma y una persona común.
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'd7000001-0000-4000-8000-000000000001',
   'authenticated', 'authenticated', 'admin-media@example.test', '', now(), '{}',
   '{"full_name":"Admin media"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'd7000001-0000-4000-8000-000000000002',
   'authenticated', 'authenticated', 'persona-media@example.test', '', now(), '{}',
   '{"full_name":"Persona media"}', now(), now());

insert into public.platform_admins (profile_id) values ('d7000001-0000-4000-8000-000000000001');

-- ---------------------------------------------------------------------------
-- La administradora escribe en la carpeta de otra cuenta
-- ---------------------------------------------------------------------------

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"d7000001-0000-4000-8000-000000000001","role":"authenticated"}',
  true
);

select lives_ok(
  $$ insert into storage.objects (bucket_id, name)
     values ('avatars', 'd7000001-0000-4000-8000-000000000002/foto-nueva.jpg') $$,
  'la administradora de plataforma sube la foto de una cuenta ajena'
);

select lives_ok(
  $$ insert into storage.objects (bucket_id, name)
     values ('profile-banners', 'd7000001-0000-4000-8000-000000000002/banner.jpg') $$,
  'y también el banner de esa cuenta'
);

select lives_ok(
  $$ update storage.objects set name = 'd7000001-0000-4000-8000-000000000002/foto-reemplazada.jpg'
      where bucket_id = 'avatars'
        and name = 'd7000001-0000-4000-8000-000000000002/foto-nueva.jpg' $$,
  'el reemplazo de la foto (update) también pasa'
);

-- El borrado no se puede ejercitar por SQL: Storage lo bloquea con un disparador propio
-- (`protect_delete`) y pide la API. Se verifica sobre el catálogo, más abajo.

-- ---------------------------------------------------------------------------
-- Una persona común sigue sin poder escribir en la carpeta ajena
-- ---------------------------------------------------------------------------

select set_config(
  'request.jwt.claims',
  '{"sub":"d7000001-0000-4000-8000-000000000002","role":"authenticated"}',
  true
);

select throws_ok(
  $$ insert into storage.objects (bucket_id, name)
     values ('avatars', 'd7000001-0000-4000-8000-000000000001/intruso.jpg') $$,
  '42501',
  null,
  'una cuenta común no escribe en la carpeta de otra'
);

select lives_ok(
  $$ insert into storage.objects (bucket_id, name)
     values ('avatars', 'd7000001-0000-4000-8000-000000000002/mia.jpg') $$,
  'pero sí en la propia'
);

-- El anónimo no escribe nada.
reset role;
select set_config('request.jwt.claims', '', true);
set local role anon;

select throws_ok(
  $$ insert into storage.objects (bucket_id, name)
     values ('avatars', 'd7000001-0000-4000-8000-000000000002/anon.jpg') $$,
  '42501',
  null,
  'el anónimo no sube fotos'
);

reset role;
select set_config('request.jwt.claims', '', true);

select is(
  (select count(*)::int
   from pg_policies
   where schemaname = 'storage'
     and tablename = 'objects'
     and policyname in (
       'avatars_insert_own', 'avatars_update_own', 'avatars_delete_own',
       'profile_banner_write', 'profile_banner_update', 'profile_banner_delete'
     )
     and coalesce(qual, with_check) like '%is_platform_admin%'),
  6,
  'las seis políticas de los dos buckets contemplan al administrador de plataforma'
);

select is(
  (select array_agg(policyname::text order by policyname)
   from pg_policies
   where schemaname = 'storage'
     and tablename = 'objects'
     and cmd = 'DELETE'
     and policyname in ('avatars_delete_own', 'profile_banner_delete')
     and qual like '%is_platform_admin%'),
  array['avatars_delete_own', 'profile_banner_delete'],
  'también las de borrado: reemplazar la foto incluye limpiar la anterior'
);

select * from finish();

rollback;
