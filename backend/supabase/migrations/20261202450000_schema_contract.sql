-- Contrato de esquema: la base dice qué objetos expone.
--
-- Por qué existe. El deploy de Pages **no toca la base**: publicar el frontend nuevo contra un
-- Supabase atrasado deja el sitio cargando y fallando al leer perfil, torneos y equipos
-- (`404 PGRST205`). El paso previo al deploy (`scripts/check-schema-contract.mjs`) compara lo que
-- el frontend usa contra esta respuesta y frena la publicación antes de romper producción.
--
-- Por qué una función y no el catálogo a secas: PostgREST filtra el esquema por rol, así que con
-- la clave `anon` una RPC que solo tiene `execute` para `authenticated` responde `404 PGRST202`,
-- idéntico a no existir. Desde acá la base contesta su propio inventario.
--
-- Qué devuelve y qué no: nombres de tablas, vistas y funciones del esquema `public`. Nunca datos,
-- nunca el contenido de las políticas y nunca objetos de otros esquemas. `security definer` es
-- necesario porque el anónimo no ve el catálogo completo; lo que se expone es el nombre, que ya
-- viaja en el bundle del cliente.

create or replace function public.schema_contract()
returns table (kind text, name text)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select
    case c.relkind
      when 'r' then 'table'
      when 'p' then 'table'
      when 'v' then 'view'
      when 'm' then 'view'
    end::text as kind,
    c.relname::text as name
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public'
    and c.relkind in ('r', 'p', 'v', 'm')
  union
  select 'function'::text, p.proname::text
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.prokind = 'f'
  order by 1, 2;
$$;

comment on function public.schema_contract() is
  'Inventario de tablas, vistas y funciones del esquema public. Lo consume el guardia de CI antes de publicar.';

revoke all on function public.schema_contract() from public;
grant execute on function public.schema_contract() to anon, authenticated;
