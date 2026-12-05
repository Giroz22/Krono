-- Krono · el administrador de plataforma también escribe la foto y el banner de una cuenta
--
-- Defecto encontrado al usar el panel: como administrador de plataforma, subir la foto de una cuenta
-- falla con el mensaje genérico de conexión, mientras que la foto de un deportista se sube sin
-- problema. La causa es una sola: las políticas de escritura de los buckets `avatars` y
-- `profile-banners` sólo dejaban escribir en la carpeta propia (`(storage.foldername(name))[1] =
-- auth.uid()`), y el administrador escribe en la carpeta de otra persona. La fila de `profiles` sí
-- se lo permitía (`profiles_update_self` con `app.is_platform_admin()`, migración
-- `20261202510000_platform_admin_owns_all.sql`): el puntero se podía mover, el objeto no.
--
-- Normativo:
--   * docs/SCOPE-V1.md §9 — el administrador de plataforma edita las cuentas: nombre, foto y banner.
--   * docs/ARCHITECTURE.md § Autorización — la RLS es el límite real, y una capacidad que el panel
--     ofrece tiene que estar abierta en la base, no sólo en la pantalla.
--
-- Decisiones:
--   * **La regla de la carpeta no se afloja, se completa.** La escritura sigue siendo del dueño
--     *o* del administrador de plataforma: nadie más escribe en la carpeta de otro.
--   * **Los tres verbos, no sólo el alta.** El panel reemplaza la foto (update) y borra la anterior
--     (delete) después de subir: si sólo se abriera el `insert`, el cambio de foto fallaría en el
--     segundo paso.
--   * **`profile-banners` entra en la misma entrega** porque tiene el mismo defecto y la misma
--     pantalla: el administrador ya puede cambiar el banner de una cuenta, y el objeto también le
--     estaba vedado.
--   * Los buckets de equipo, torneo y deportista no se tocan: su permiso no es por carpeta sino por
--     `app.can_manage_*`, que ya incluye al administrador de plataforma.

-- ---------------------------------------------------------------------------
-- 1. Foto de la cuenta (`avatars`)
-- ---------------------------------------------------------------------------

drop policy if exists avatars_insert_own on storage.objects;
create policy avatars_insert_own on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'avatars'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or app.is_platform_admin()
    )
  );

drop policy if exists avatars_update_own on storage.objects;
create policy avatars_update_own on storage.objects
  for update to authenticated
  using (
    bucket_id = 'avatars'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or app.is_platform_admin()
    )
  )
  with check (
    bucket_id = 'avatars'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or app.is_platform_admin()
    )
  );

drop policy if exists avatars_delete_own on storage.objects;
create policy avatars_delete_own on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'avatars'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or app.is_platform_admin()
    )
  );

-- ---------------------------------------------------------------------------
-- 2. Banner de la cuenta (`profile-banners`)
-- ---------------------------------------------------------------------------

drop policy if exists profile_banner_write on storage.objects;
create policy profile_banner_write on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'profile-banners'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or app.is_platform_admin()
    )
  );

drop policy if exists profile_banner_update on storage.objects;
create policy profile_banner_update on storage.objects
  for update to authenticated
  using (
    bucket_id = 'profile-banners'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or app.is_platform_admin()
    )
  )
  with check (
    bucket_id = 'profile-banners'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or app.is_platform_admin()
    )
  );

drop policy if exists profile_banner_delete on storage.objects;
create policy profile_banner_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'profile-banners'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or app.is_platform_admin()
    )
  );
