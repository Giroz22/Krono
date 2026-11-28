# Backend de Krono

Postgres + RLS + RPC sobre Supabase. No hay servidor de aplicación: la lógica de dominio vive en
migraciones SQL (`supabase/migrations/`) y el cliente solo consume tablas, vistas y funciones
tipadas.

## Instalación

pnpm install

## Base de datos local (Docker)

pnpm db:start
pnpm db:reset

## Tipos para el frontend

pnpm db:types

## Tests del dominio (pgTAP)

pnpm db:test

## Migraciones

Cada cambio de esquema es un archivo nuevo en `supabase/migrations/` con timestamp posterior al
último. `pnpm db:reset` aplica migraciones + `seed.sql` desde cero, así que si una migración
necesita un paso manual previo, no está terminada. Toda tabla nace en la misma migración con RLS
habilitado y sus políticas: una tabla sin política es una tabla abierta a internet.

Las migraciones se aplican a cloud con `supabase db push`, nunca automáticamente desde un push a
`main`.

Igual que en cualquier proyecto Supabase, los privilegios por defecto dan `EXECUTE` a `anon` y
`authenticated` sobre las funciones nuevas del esquema `public`, y `SELECT/INSERT/UPDATE/DELETE`
sobre las tablas nuevas. Cuando una función o tabla no debe ser alcanzable por el cliente, la
migración lo recorta explícitamente con `revoke` (§ Administrador de plataforma).

## Administrador de plataforma

Rol global, separado de los permisos por torneo. Vive en `public.platform_admins` y sus únicas
facultades son las de [SCOPE-V1 §9](../docs/SCOPE-V1.md): ver todos los torneos (incluidos
borradores y privados), despublicar un torneo, listar cuentas, otorgar y quitar el rol, borrar una
cuenta y leer la auditoría. No impersona usuarios, no lee más dato personal que el email, no borra
torneos ni edita resultados.

- `public.platform_admins` y `public.admin_audit_log` tienen RLS activo con `SELECT` únicamente
  para administradores y **sin políticas de escritura**: el cliente no puede leerlas ni escribirlas
  sin el rol, y ni con el rol puede modificarlas.
- Toda acción pasa por una RPC `security definer` que verifica `app.is_platform_admin()` y deja su
  fila en `admin_audit_log` con el actor real (`auth.uid()`).
- El panel del usuario lee `public.my_tournaments` (`security_invoker = true`): los torneos que
  organiza o donde opera como staff, con `my_role` = `owner` o el `staff_role` correspondiente.

### Sembrar el primer administrador

No se hace desde la interfaz. Se corre a mano, como owner, el snippet
[`supabase/snippets/bootstrap-first-admin.sql`](supabase/snippets/bootstrap-first-admin.sql), que
promueve por email un perfil ya existente:

```bash
psql postgresql://postgres:postgres@127.0.0.1:54322/postgres \
  -f backend/supabase/snippets/bootstrap-first-admin.sql
```

En cloud se ejecuta el mismo SQL desde el SQL Editor de Studio o con `psql` contra el proyecto. Es
idempotente. La persona tiene que haberse registrado antes (el trigger `on_auth_user_created` crea
su `profiles`). Ese alta inicial no deja fila de auditoría porque no tiene actor humano; las altas
posteriores pasan por `grant_platform_admin()` y sí la dejan.

### RPC del administrador

| Función | Qué hace |
| --- | --- |
| `unpublish_tournament(target_tournament_id uuid)` | Pasa el torneo a `status = 'draft'` y `is_public = false`. No borra. |
| `list_platform_accounts()` | Cuentas con nombre visible, email, confirmación, alta, si son administradoras y cuántos torneos organizan. |
| `grant_platform_admin(target_profile_id uuid)` | Otorga el rol (idempotente) y registra quién lo otorgó. |
| `revoke_platform_admin(target_profile_id uuid)` | Quita el rol. Rechaza el auto-revoke. |
| `delete_platform_account(target_profile_id uuid)` | Borra la cuenta de `auth.users` (el perfil cae por cascada). Rechaza el actor, a otro administrador y a una cuenta que organiza torneos. La fila de auditoría sobrevive. |

Códigos de error estables (el frontend traduce códigos, no mensajes):

| SQLSTATE | Código | Cuándo |
| --- | --- | --- |
| `KR001` | `platform_admin_required` | Quien llama no es administrador de plataforma. |
| `KR002` | `self_revoke_not_allowed` | Intentó quitarse el rol a sí mismo. |
| `KR003` | `self_delete_not_allowed` | Intentó borrar su propia cuenta. |
| `KR004` | `platform_admin_delete_not_allowed` | Intentó borrar a otro administrador. |
| `KR005` | `account_not_found` | El perfil objetivo no existe. |
| `KR006` | `account_owns_tournaments` | La cuenta organiza torneos: no se borra. |
| `KR007` | `tournament_not_found` | El torneo objetivo no existe. |
| `KR008` | `not_a_platform_admin` | Intentó quitar un rol que la cuenta no tiene. |
| `42501` | — | Sin sesión (`anon`) o sin privilegio sobre la función/tabla. |

## Foto de perfil

La foto de perfil son dos piezas: una columna con la **ruta** del objeto y un bucket de Storage con
sus políticas.

- `public.profiles.avatar_path text` (nullable) guarda la ruta dentro del bucket, por ejemplo
  `<uid>/foto.png`. **Nunca una URL**: el cliente arma la URL pública con el bucket y el cambio de
dominio o de proyecto no invalida la fila.
- Constraint `profiles_avatar_path_valid`: si no es nula, la ruta empieza con `id::text || '/'`,
  no contiene `..` y no pasa de 200 caracteres. Cada persona escribe solo en su carpeta.
- Escribir `avatar_path` no necesita política nueva ni RPC: la política existente
  `profiles_update_self` (`id = auth.uid()`) ya cubre la columna.
- Bucket `avatars`: público (la foto se ve en la página pública del torneo, sin sesión), límite de
  **2 MiB** por archivo y solo `image/png`, `image/jpeg`, `image/webp`.

Políticas sobre `storage.objects`, todas acotadas a `bucket_id = 'avatars'`:

| Operación | Roles | Regla |
| --- | --- | --- |
| `select` (`avatars_select_public`) | `anon`, `authenticated` | lectura total del bucket: es público |
| `insert` (`avatars_insert_own`) | `authenticated` | `(storage.foldername(name))[1] = auth.uid()::text` |
| `update` (`avatars_update_own`) | `authenticated` | misma regla en `using` y en `with check` |
| `delete` (`avatars_delete_own`) | `authenticated` | misma regla |

Lectura pública no implica escritura pública: nadie puede pisar ni borrar la carpeta de otra
persona, y `anon` no escribe. Storage aplica el límite de tamaño y de mime antes de llegar a la
tabla.

## Validación antes de cerrar

- `pnpm db:reset` reproducible desde cero, sin error.
- `pnpm db:test` en verde (todo test nuevo con su cita a la regla del reglamento o del documento
  de alcance).
- `pnpm db:types` regenera `frontend/src/lib/database.types.ts`, que se commitea: es la forma
  visible del contrato.
