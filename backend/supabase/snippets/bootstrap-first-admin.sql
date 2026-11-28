-- Krono · bootstrap del primer administrador de plataforma
--
-- NO se ejecuta solo: `supabase db reset` no corre snippets, y la interfaz nunca otorga el rol
-- inicial. Es el único camino de alta del primer administrador (docs/SCOPE-V1.md §9:
-- "El primer administrador se siembra por SQL (local y cloud), nunca desde la interfaz").
--
-- Cómo se corre:
--   local:  psql postgresql://postgres:postgres@127.0.0.1:54322/postgres -f \
--             backend/supabase/snippets/bootstrap-first-admin.sql
--   cloud:  SQL Editor de Studio o `psql` con la cadena de conexión del proyecto, como owner
--           (un `service_role`/`anon` de la Data API no sirve: el snippet escribe una tabla sin
--           política de escritura).
--
-- Requisito previo: la persona ya se registró al menos una vez (email/contraseña o Google), así
-- que existen tanto la fila de `auth.users` como su `profiles`. El alta del perfil la hace el
-- trigger `on_auth_user_created`; este snippet solo promueve un perfil que ya existe.
--
-- Idempotente: correrlo dos veces no duplica ni cambia quién otorgó el rol la primera vez.

-- 1. Reemplazar el email por el de la persona que será el primer administrador.
-- 2. Ejecutar el bloque completo.

with target as (
  select p.id
  from public.profiles p
  join auth.users u on u.id = p.id
  where lower(u.email) = lower('admin@example.com')
)
insert into public.platform_admins (profile_id, granted_by)
select target.id, null
from target
on conflict (profile_id) do nothing;

-- `granted_by = null` es correcto acá: el bootstrap no tiene actor humano que auditar. Las altas
-- posteriores pasan por public.grant_platform_admin() y sí dejan fila en admin_audit_log.

-- Verificación: tiene que devolver una fila con el display_name de la persona.
-- select p.id, p.display_name, pa.granted_at
-- from public.platform_admins pa
-- join public.profiles p on p.id = pa.profile_id;

-- Para revocar el rol sin pasar por la API (por ejemplo, si el administrador perdió el acceso):
-- delete from public.platform_admins
-- where profile_id = (
--   select p.id from public.profiles p
--   join auth.users u on u.id = p.id
--   where lower(u.email) = lower('admin@example.com')
-- );
