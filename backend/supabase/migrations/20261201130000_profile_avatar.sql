-- Krono · foto de perfil
-- Alcance de esta migración: la columna que apunta a la foto de perfil del usuario y el bucket
-- de Storage donde vive el archivo, con sus políticas de acceso.
--
-- Normativo y fundamento:
--   * docs/ARCHITECTURE.md § Autorización — RLS es el único límite real (la `anon` key viaja en el
--     bundle público); toda tabla nueva nace con políticas y las políticas se apoyan en una regla
--     que existe en un solo lugar.
--   * docs/ARCHITECTURE.md § Contrato entre backend y frontend — el esquema es el contrato; el
--     cliente guarda la *ruta* del objeto, no una URL, y la resuelve con la URL pública del bucket.
--   * docs/PRODUCT.md — el perfil no guarda datos personales: `avatar_path` es una ruta de objeto,
--     no un identificador ni un dato de contacto.
--   * docs/SCOPE-V1.md — v1 solo suma lo acordado; esta migración no agrega ningún otro campo de
--     perfil (ni bio, ni redes, ni portada).
--
-- Decisiones de esta migración:
--   * `public.profiles.avatar_path` es nullable y guarda la ruta dentro del bucket (`<uid>/foto.png`),
--     nunca una URL absoluta: una URL guardada en la fila queda obsoleta al cambiar el proyecto,
--     el dominio o la firma de la imagen.
--   * El constraint vive en la tabla, no en la política: la regla "cada persona escribe solo en su
--     carpeta" vale igual para la Data API, para Storage y para cualquier script con `service_role`.
--     La política de Storage la repite en la capa de objetos porque ahí el nombre del objeto es
--     `storage.objects.name`, no la columna del perfil.
--   * El bucket es público: la foto se muestra en la página pública del torneo, sin sesión. La
--     lectura no necesita autenticación; la escritura sí y solo dentro de la carpeta propia.

-- ---------------------------------------------------------------------------
-- profiles.avatar_path
-- ---------------------------------------------------------------------------

alter table public.profiles
  add column avatar_path text;

comment on column public.profiles.avatar_path is
  'Ruta del objeto dentro del bucket `avatars` (p. ej. `<uid>/foto.png`), nunca una URL. El cliente arma la URL pública con el bucket. Cada perfil escribe solo en su carpeta: lo garantiza el constraint y la política de storage.objects.';

-- Las tres condiciones del contrato en un solo constraint: prefijo con el id propio (una persona
-- no puede apuntar a la carpeta de otra), sin `..` (una ruta no puede escapar de su prefijo) y
-- acotada en longitud (200 caracteres alcanzan y sobran para `<uuid>/<archivo>`).
alter table public.profiles
  add constraint profiles_avatar_path_valid check (
    avatar_path is null
    or (
      char_length(avatar_path) <= 200
      and starts_with(avatar_path, id::text || '/')
      and position('..' in avatar_path) = 0
    )
  );

-- ---------------------------------------------------------------------------
-- Bucket `avatars`
-- ---------------------------------------------------------------------------
-- on conflict do nothing: la migración es idempotente si el bucket ya se creó a mano en otro
-- entorno; el estado reproducible sigue saliendo de acá.
-- file_size_limit = 2097152 (2 MiB) y los tres formatos que el navegador puede componer a partir
-- de una foto: PNG, JPEG y WebP. Cualquier otro tipo o un archivo mayor lo rechaza Storage antes
-- de llegar a la tabla.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'avatars',
  'avatars',
  true,
  2097152,
  array['image/png', 'image/jpeg', 'image/webp']
)
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- RLS sobre storage.objects, acotada a este bucket
-- ---------------------------------------------------------------------------
-- `storage.objects` ya tiene RLS habilitado por Supabase. Estas políticas son aditivas y todas
-- llevan `bucket_id = 'avatars'`: no abren ni cierran nada de otros buckets.
--
-- Lectura: bucket público (la foto se ve en la página pública del torneo, sin sesión), pero el
-- acceso por API necesita política igual — sin `select` para `anon`, Storage devuelve 400.
create policy avatars_select_public on storage.objects
  for select to anon, authenticated
  using (bucket_id = 'avatars');

-- Escritura: solo sesión autenticada y solo dentro de `(storage.foldername(name))[1] = auth.uid()`.
-- Lectura pública y escritura cruzada son cosas distintas: que cualquiera vea las fotos no habilita
-- a nadie a pisar la de otro.
create policy avatars_insert_own on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy avatars_update_own on storage.objects
  for update to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy avatars_delete_own on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
