-- Alta de un torneo en borrador desde el servidor: public.create_tournament.
--
-- Normativo:
--   * docs/SCOPE-V1.md §1 (Torneo) — cualquier persona registrada puede crear un torneo; el dueño
--     es el actor y el estado inicial es `draft`.
--   * docs/SCOPE-V1.md § Preguntas abiertas (3) — la visibilidad por defecto no está decidida: el
--     alta deja `is_public` en el default del esquema y así se verifica, sin fijar la decisión acá.
--   * docs/rules-cmas.md 3.1.1 — plantel de torneo hasta 12 y convocados hasta 10: el alta llega con
--     `squad_max = 12` y `lineup_max = 10` sin recibirlos por parámetro.
--   * docs/ARCHITECTURE.md § Autorización — RLS decide qué ve el resto: el borrador recién creado no
--     lo ve nadie más que su dueño.
--
-- Los roles se ejercitan como los ve la Data API: `set local role` + `request.jwt.claims`.
--
-- Nota: las aserciones leen la tabla, no expanden el compuesto que devuelve la RPC
-- (`select (f()).*` evalúa la función una vez por columna e insertaría varias filas).

begin;

select plan(52);

-- ---------------------------------------------------------------------------
-- Fixtures: dos cuentas con perfil (el trigger de auth.users lo crea)
-- ---------------------------------------------------------------------------
--   G  a1a1a1a1  g@example.test   organizadora: crea los torneos de este archivo
--   H  b2b2b2b2  h@example.test   otra persona: no ve el borrador ajeno y compite por el slug

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'a1a1a1a1-1111-1111-1111-111111111111',
   'authenticated', 'authenticated', 'g@example.test', '', now(),
   '{"provider":"email","providers":["email"]}', '{"full_name":"Organizadora G"}',
   '2026-03-01T00:00:00Z', '2026-03-01T00:00:00Z'),
  ('00000000-0000-0000-0000-000000000000', 'b2b2b2b2-2222-2222-2222-222222222222',
   'authenticated', 'authenticated', 'h@example.test', '', now(),
   '{"provider":"email","providers":["email"]}', '{"full_name":"Otra H"}',
   '2026-03-02T00:00:00Z', '2026-03-02T00:00:00Z');

-- ---------------------------------------------------------------------------
-- Estructura y privilegios de la función
-- ---------------------------------------------------------------------------

select has_function(
  'public',
  'create_tournament',
  array['text', 'public.tournament_category', 'public.tournament_format', 'date', 'date', 'text', 'text'],
  'existe public.create_tournament con la firma acordada'
);

select is(
  (select prosecdef from pg_proc
   where oid = 'public.create_tournament(text, public.tournament_category, public.tournament_format, date, date, text, text)'::regprocedure),
  true,
  'create_tournament es security definer'
);

select is(
  (select array_to_string(proconfig, ',') from pg_proc
   where oid = 'public.create_tournament(text, public.tournament_category, public.tournament_format, date, date, text, text)'::regprocedure),
  'search_path=public, pg_temp',
  'create_tournament fija search_path = public, pg_temp'
);

select is(
  (select prorettype = 'public.tournaments'::regtype from pg_proc
   where oid = 'public.create_tournament(text, public.tournament_category, public.tournament_format, date, date, text, text)'::regprocedure),
  true,
  'create_tournament devuelve la fila de public.tournaments'
);

-- ---------------------------------------------------------------------------
-- Alta feliz (G): dueño, estado, slug, fechas, sede y defaults del esquema
-- ---------------------------------------------------------------------------

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"a1a1a1a1-1111-1111-1111-111111111111","role":"authenticated"}',
  true
);

select lives_ok(
  $$
    select public.create_tournament(
      'Copa Subacuática de Otoño 2026',
      'mixed',
      'round_robin',
      '2026-10-01',
      '2026-10-03',
      '  Pileta Central  '
    )
  $$,
  'un usuario autenticado crea su torneo'
);

select is(
  (select owner_id from public.tournaments where slug = 'copa-subacuatica-de-otono-2026'),
  'a1a1a1a1-1111-1111-1111-111111111111'::uuid,
  'el dueño es el usuario autenticado'
);

select is(
  (select status from public.tournaments where slug = 'copa-subacuatica-de-otono-2026'),
  'draft'::public.tournament_status,
  'el torneo nace en borrador'
);

select is(
  (select slug from public.tournaments where name = 'Copa Subacuática de Otoño 2026' and starts_on = '2026-10-01'),
  'copa-subacuatica-de-otono-2026',
  'el slug se deriva del nombre en el servidor'
);

select is(
  (select name from public.tournaments where slug = 'copa-subacuatica-de-otono-2026'),
  'Copa Subacuática de Otoño 2026',
  'el nombre se guarda tal cual, sin recortar de más'
);

select is(
  (select venue from public.tournaments where slug = 'copa-subacuatica-de-otono-2026'),
  'Pileta Central',
  'la sede se guarda recortada'
);

select is(
  (select starts_on::text || '..' || ends_on::text from public.tournaments
   where slug = 'copa-subacuatica-de-otono-2026'),
  '2026-10-01..2026-10-03',
  'las fechas se guardan como llegaron'
);

select is(
  (select squad_max from public.tournaments where slug = 'copa-subacuatica-de-otono-2026'),
  12::smallint,
  'squad_max queda en el default del esquema (regla 3.1.1)'
);

select is(
  (select lineup_max from public.tournaments where slug = 'copa-subacuatica-de-otono-2026'),
  10::smallint,
  'lineup_max queda en el default del esquema (regla 3.1.1)'
);

select is(
  (select self_registration from public.tournaments where slug = 'copa-subacuatica-de-otono-2026'),
  true,
  'self_registration queda en su default'
);

select is(
  (select is_public from public.tournaments where slug = 'copa-subacuatica-de-otono-2026'),
  true,
  'is_public queda en el default del esquema: la visibilidad por defecto es pregunta abierta (SCOPE-V1 §3) y el alta no la decide'
);

select is(
  (select (public.create_tournament('Retorno Tipado', 'men', 'round_robin')).slug),
  'retorno-tipado',
  'la RPC devuelve la fila creada, con su slug'
);

-- ---------------------------------------------------------------------------
-- Slug repetido: sufijo -2, -3, …
-- ---------------------------------------------------------------------------

select lives_ok(
  $$ select public.create_tournament('Copa Subacuática de Otoño 2026', 'mixed', 'round_robin') $$,
  'el mismo nombre con otro torneo no rompe el unique'
);

select lives_ok(
  $$ select public.create_tournament('Copa Subacuática de Otoño 2026', 'women', 'single_elimination') $$,
  'un tercer torneo con el mismo nombre tampoco'
);

select is(
  (select array_to_string(array_agg(slug order by slug), ',') from public.tournaments
   where name = 'Copa Subacuática de Otoño 2026'),
  'copa-subacuatica-de-otono-2026,copa-subacuatica-de-otono-2026-2,copa-subacuatica-de-otono-2026-3',
  'los slugs repetidos se resuelven con sufijo -2 y -3'
);

select is(
  (select count(*)::int from public.tournaments
   where name = 'Copa Subacuática de Otoño 2026'
     and starts_on is null and ends_on is null and venue is null),
  2,
  'un borrador puede nacer sin fechas ni sede'
);

-- ---------------------------------------------------------------------------
-- Slug reservado: `/panel/torneos/nuevo` es la ruta del alta, no la de un torneo
-- ---------------------------------------------------------------------------

select lives_ok(
  $$ select public.create_tournament('Nuevo', 'men', 'round_robin') $$,
  'un torneo llamado Nuevo se crea igual'
);

select is(
  (select slug from public.tournaments where name = 'Nuevo' and owner_id = auth.uid() limit 1),
  'nuevo-2',
  'el slug nuevo está reservado por la ruta del alta: el torneo recibe nuevo-2'
);

-- ---------------------------------------------------------------------------
-- Slug: acentos, símbolos y nombre sin ningún carácter utilizable
-- ---------------------------------------------------------------------------

select lives_ok(
  $$ select public.create_tournament('  Ñandú FC — Copa 2026!! ', 'youth', 'groups_playoff', null, null, '   ') $$,
  'un nombre con acentos y símbolos se acepta'
);

select is(
  (select slug from public.tournaments where name = 'Ñandú FC — Copa 2026!!'),
  'nandu-fc-copa-2026',
  'el slug pierde acentos, colapsa separadores y recorta los guiones de los extremos'
);

select is(
  (select name from public.tournaments where name = 'Ñandú FC — Copa 2026!!'),
  'Ñandú FC — Copa 2026!!',
  'el nombre se recorta (trim) antes de guardar y de validar'
);

select is(
  (select venue from public.tournaments where name = 'Ñandú FC — Copa 2026!!'),
  null,
  'una sede en blanco se guarda como NULL, no como cadena vacía'
);

select lives_ok(
  $$ select public.create_tournament('¿¿¿', 'master', 'round_robin') $$,
  'un nombre sin ningún carácter utilizable se acepta (mide 3)'
);

select is(
  (select count(*)::int from public.tournaments where slug = 'torneo'),
  1,
  'sin caracteres utilizables el slug cae en torneo'
);

select lives_ok(
  $$ select public.create_tournament('¿¿¿', 'master', 'single_elimination') $$,
  'el segundo nombre sin caracteres utilizables también se acepta'
);

select is(
  (select count(*)::int from public.tournaments where slug in ('torneo', 'torneo-2')),
  2,
  'sin caracteres utilizables el sufijo sigue la misma regla: torneo, torneo-2'
);

select is(
  (select count(*)::int from public.tournaments where slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  0,
  'todos los slugs generados cumplen el check del esquema'
);

-- ---------------------------------------------------------------------------
-- Nombre: límites y recorte
-- ---------------------------------------------------------------------------

select lives_ok(
  format($$ select public.create_tournament(%L, 'mixed', 'round_robin') $$, '  ' || repeat('a', 120) || '  '),
  'un nombre de 120 caracteres, con espacios alrededor, se acepta'
);

select is(
  (select name from public.tournaments where name = repeat('a', 120)),
  repeat('a', 120),
  'el nombre de 120 se guarda recortado'
);

select is(
  (select char_length(slug) from public.tournaments where name = repeat('a', 120)),
  60,
  'el slug se acota a 60 caracteres'
);

select throws_ok(
  format($$ select public.create_tournament(%L, 'mixed', 'round_robin') $$, repeat('a', 121)),
  'KR009',
  'tournament_name_invalid',
  'un nombre de 121 caracteres se rechaza'
);

select throws_ok(
  $$ select public.create_tournament('  ab  ', 'mixed', 'round_robin') $$,
  'KR009',
  'tournament_name_invalid',
  'un nombre de 2 caracteres (ya recortado) se rechaza'
);

select throws_ok(
  $$ select public.create_tournament('', 'mixed', 'round_robin') $$,
  'KR009',
  'tournament_name_invalid',
  'un nombre vacío se rechaza'
);

select throws_ok(
  $$ select public.create_tournament(null, 'mixed', 'round_robin') $$,
  'KR009',
  'tournament_name_invalid',
  'un nombre nulo se rechaza'
);

-- ---------------------------------------------------------------------------
-- Fechas y sede
-- ---------------------------------------------------------------------------

select throws_ok(
  $$ select public.create_tournament('Copa al revés', 'mixed', 'round_robin', '2026-10-03', '2026-10-01') $$,
  'KR010',
  'tournament_dates_invalid',
  'ends_on anterior a starts_on se rechaza'
);

select lives_ok(
  $$ select public.create_tournament('Copa de un día', 'men', 'round_robin', '2026-11-05', '2026-11-05') $$,
  'un torneo de un solo día se acepta'
);

select is(
  (select starts_on::text || '..' || ends_on::text from public.tournaments where slug = 'copa-de-un-dia'),
  '2026-11-05..2026-11-05',
  'las dos fechas iguales quedan guardadas'
);

select throws_ok(
  format(
    $$ select public.create_tournament('Copa con sede larga', 'mixed', 'round_robin', null, null, %L) $$,
    repeat('v', 121)
  ),
  'KR011',
  'tournament_venue_too_long',
  'una sede de 121 caracteres se rechaza'
);

-- ---------------------------------------------------------------------------
-- Sin sesión: la función no está disponible para anon y exige actor
-- ---------------------------------------------------------------------------

reset role;
select set_config('request.jwt.claims', '', true);
set local role anon;

select throws_ok(
  $$ select public.create_tournament('Torneo anónimo', 'mixed', 'round_robin') $$,
  '42501',
  null,
  'anon no puede invocar el alta: el privilegio de ejecución se recortó'
);

reset role;
select set_config('request.jwt.claims', '', true);
set local role authenticated;
select set_config('request.jwt.claims', '{"role":"authenticated"}', true);

select throws_ok(
  $$ select public.create_tournament('Torneo sin actor', 'mixed', 'round_robin') $$,
  'KR012',
  'not_authenticated',
  'authenticated sin sub en el JWT no tiene dueño posible'
);

select set_config(
  'request.jwt.claims',
  '{"sub":"c3c3c3c3-3333-3333-3333-333333333333","role":"authenticated"}',
  true
);

select throws_ok(
  $$ select public.create_tournament('Torneo huérfano', 'mixed', 'round_robin') $$,
  'KR012',
  'not_authenticated',
  'una sesión cuyo perfil ya no existe tampoco crea torneos'
);

-- ---------------------------------------------------------------------------
-- El borrador es del dueño: panel propio sí, otras sesiones no (RLS)
-- ---------------------------------------------------------------------------

reset role;
select set_config('request.jwt.claims', '', true);
set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"a1a1a1a1-1111-1111-1111-111111111111","role":"authenticated"}',
  true
);

select is(
  (select count(*)::int from public.my_tournaments where slug = 'copa-subacuatica-de-otono-2026'),
  1,
  'el torneo recién creado aparece en my_tournaments de su dueño'
);

select is(
  (select my_role from public.my_tournaments where slug = 'copa-subacuatica-de-otono-2026'),
  'owner',
  'en my_tournaments el dueño se ve como owner'
);

reset role;
select set_config('request.jwt.claims', '', true);
set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"b2b2b2b2-2222-2222-2222-222222222222","role":"authenticated"}',
  true
);

select is(
  (select count(*)::int from public.tournaments where slug = 'copa-subacuatica-de-otono-2026'),
  0,
  'otra sesión no ve el borrador: RLS sigue siendo el límite'
);

select is(
  (select count(*)::int from public.my_tournaments),
  0,
  'my_tournaments no muestra torneos ajenos'
);

select lives_ok(
  $$ select public.create_tournament('Copa Subacuática de Otoño 2026', 'mixed', 'round_robin') $$,
  'otra persona crea un torneo con el mismo nombre'
);

select is(
  (select slug from public.tournaments where owner_id = 'b2b2b2b2-2222-2222-2222-222222222222'),
  'copa-subacuatica-de-otono-2026-4',
  'el sufijo se calcula sobre todos los slugs, incluidos los borradores ajenos'
);

select is(
  (select owner_id from public.tournaments where slug = 'copa-subacuatica-de-otono-2026-4'),
  'b2b2b2b2-2222-2222-2222-222222222222'::uuid,
  'el segundo torneo pertenece a quien lo creó'
);

select * from finish();
rollback;
