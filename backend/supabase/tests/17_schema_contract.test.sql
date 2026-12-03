-- Contrato de esquema: el inventario que lee el guardia de CI.
--
-- Por qué se prueba: `scripts/check-schema-contract.mjs` corre antes de publicar y compara lo que
-- el frontend usa contra esta respuesta. Si la función no existe, no es ejecutable por el anónimo o
-- devuelve otra cosa que nombres, el guardia miente: o frena deploys sanos o deja pasar una base
-- atrasada (el `404 PGRST205` que rompió producción el 2/12).

begin;

select plan(8);

select has_function('public', 'schema_contract', array[]::text[], 'existe public.schema_contract');

-- ---------------------------------------------------------------------------
-- Inventario: tablas, vistas y funciones del esquema public
-- ---------------------------------------------------------------------------

select is(
  (select kind from public.schema_contract() where name = 'tournaments'),
  'table',
  'el contrato lista las tablas'
);

select is(
  (select kind from public.schema_contract() where name = 'my_tournaments'),
  'view',
  'el contrato lista las vistas'
);

select is(
  (select kind from public.schema_contract() where name = 'match_clock'),
  'function',
  'el contrato lista las funciones, incluidas las que sólo ve authenticated'
);

select is(
  (select count(*)::int from public.schema_contract() where name = 'users'),
  0,
  'el contrato no se escapa del esquema public'
);

-- ---------------------------------------------------------------------------
-- Ejecutable por el anónimo: es el rol con el que corre el guardia
-- ---------------------------------------------------------------------------

set local role anon;

select cmp_ok(
  (select count(*)::int from public.schema_contract() where name = 'teams'),
  '>',
  0,
  'anon ejecuta el contrato y ve los objetos del esquema'
);

select set_config('request.jwt.claims', '{"role":"anon"}', true);

-- La razón de ser del contrato: la RPC `create_team` no tiene `execute` para anon, así que la Data
-- API la esconde y la responde como inexistente. El inventario sí la nombra, y por eso el guardia
-- distingue "falta el objeto" de "el rol no lo alcanza".
select is(
  (select count(*)::int from public.schema_contract() where name = 'create_team'),
  1,
  'el contrato nombra funciones que el anónimo no puede ejecutar'
);

reset role;

-- ---------------------------------------------------------------------------
-- Lo que no expone: datos
-- ---------------------------------------------------------------------------

select is(
  pg_get_function_result('public.schema_contract()'::regprocedure),
  'TABLE(kind text, name text)',
  'el contrato devuelve sólo nombres de objetos, nunca datos'
);

select * from finish();
rollback;
