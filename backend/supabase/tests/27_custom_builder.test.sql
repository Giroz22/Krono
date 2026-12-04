-- Armador de fixture personalizado: lados sin definir, orígenes y agrupadores.
--
-- Normativo:
--   * docs/SCOPE-V1.md §11 — «cada lado elige un equipo o un origen —Ganador de un partido o
--     1º/2º/… de un grupo— y puede quedar en «Por definir». El origen se conserva cuando después se
--     resuelve el equipo, así la línea del cuadro no desaparece. Crear una semifinal con los dos
--     lados vacíos es válido».
--   * docs/SCOPE-V1.md §11 — agrupadores con nombre y cruces que consumen una posición. El agrupador
--     es un nodo del canva; borrarlo no borra los cruces.
--   * docs/SCOPE-V1.md §11 — invariantes: equipo y agrupador de origen del torneo, sin ciclo de
--     ganadores, sin equipo contra sí mismo, sin cancha pisada, sin equipo en dos partidos a la
--     misma hora. Un lado vacío no reserva nada.
--   * docs/SCOPE-V1.md §11 — «Resolución manual, sin motor»: la base guarda la procedencia y la
--     dibuja; no propaga ganadores.
--
-- Se ejercita con los roles de la Data API: `set local role` + `request.jwt.claims`.

begin;

select plan(66);

-- ---------------------------------------------------------------------------
-- Fixtures: dueño y staff del torneo, una persona ajena y un anotador sin permiso de armado
-- ---------------------------------------------------------------------------

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'eeeeeeee-1111-4111-8111-111111111111',
   'authenticated', 'authenticated', 'duenio-armador@example.test', '', now(),
   '{"provider":"email","providers":["email"]}', '{"full_name":"Dueño"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'eeeeeeee-2222-4222-8222-222222222222',
   'authenticated', 'authenticated', 'ajeno-armador@example.test', '', now(),
   '{"provider":"email","providers":["email"]}', '{"full_name":"Ajeno"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'eeeeeeee-3333-4333-8333-333333333333',
   'authenticated', 'authenticated', 'staff-armador@example.test', '', now(),
   '{"provider":"email","providers":["email"]}', '{"full_name":"Staff admin"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'eeeeeeee-4444-4444-8444-444444444444',
   'authenticated', 'authenticated', 'anotador-armador@example.test', '', now(),
   '{"provider":"email","providers":["email"]}', '{"full_name":"Anotador"}', now(), now());

-- Cuatro torneos: el que se arma, uno en borrador y privado (para la RLS del agrupador), uno de
-- formato automático (para KR044) y uno de otra persona (para KR013 y para los orígenes ajenos).
insert into public.tournaments (id, slug, name, category, format, status, is_public, owner_id) values
  ('c0000001-0000-4000-8000-000000000001', 'armador', 'Armador',
   'mixed', 'custom', 'published', true, 'eeeeeeee-1111-4111-8111-111111111111'),
  ('c0000002-0000-4000-8000-000000000002', 'armador-borrador', 'Armador en borrador',
   'mixed', 'custom', 'draft', false, 'eeeeeeee-1111-4111-8111-111111111111'),
  ('c0000003-0000-4000-8000-000000000003', 'armador-automatico', 'Armador automático',
   'mixed', 'round_robin', 'published', true, 'eeeeeeee-1111-4111-8111-111111111111'),
  ('c0000004-0000-4000-8000-000000000004', 'armador-ajeno', 'Armador ajeno',
   'mixed', 'custom', 'published', true, 'eeeeeeee-2222-4222-8222-222222222222');

-- El staff `admin` arma el cuadro; el `scorer` opera la mesa y no lo arma.
insert into public.tournament_staff (tournament_id, profile_id, role) values
  ('c0000001-0000-4000-8000-000000000001', 'eeeeeeee-3333-4333-8333-333333333333', 'admin'),
  ('c0000001-0000-4000-8000-000000000001', 'eeeeeeee-4444-4444-8444-444444444444', 'scorer');

insert into public.teams (id, tournament_id, name) values
  ('b1000001-0000-4000-8000-000000000001', 'c0000001-0000-4000-8000-000000000001', 'Alfa'),
  ('b1000001-0000-4000-8000-000000000002', 'c0000001-0000-4000-8000-000000000001', 'Bravo'),
  ('b1000001-0000-4000-8000-000000000003', 'c0000001-0000-4000-8000-000000000001', 'Charlie'),
  ('b1000001-0000-4000-8000-000000000004', 'c0000001-0000-4000-8000-000000000001', 'Delta'),
  ('b4000001-0000-4000-8000-000000000001', 'c0000004-0000-4000-8000-000000000004', 'India'),
  ('b4000001-0000-4000-8000-000000000002', 'c0000004-0000-4000-8000-000000000004', 'Juliet');

insert into public.tournament_courts (id, tournament_id, name, position, is_active) values
  ('c1000001-0000-4000-8000-000000000001', 'c0000001-0000-4000-8000-000000000001', 'Piscina 1', 1, true),
  ('c1000001-0000-4000-8000-000000000002', 'c0000001-0000-4000-8000-000000000001', 'Piscina 2', 2, true),
  ('c1000001-0000-4000-8000-000000000003', 'c0000001-0000-4000-8000-000000000001', 'Piscina 3', 3, false),
  ('c4000001-0000-4000-8000-000000000001', 'c0000004-0000-4000-8000-000000000004', 'Piscina 9', 1, true);

-- Un cruce del torneo ajeno: es el partido que un cruce de este torneo no puede usar como origen.
insert into public.matches (tournament_id, phase, round, slot, home_team_id, away_team_id) values
  ('c0000004-0000-4000-8000-000000000004', 'custom', 1, 1,
   'b4000001-0000-4000-8000-000000000001', 'b4000001-0000-4000-8000-000000000002');

-- ---------------------------------------------------------------------------
-- Modelo: tabla, RLS, columnas, índice y firmas
-- ---------------------------------------------------------------------------

select has_table('public', 'custom_groups', 'existe la tabla de agrupadores');

select is(
  (select relrowsecurity from pg_class where oid = 'public.custom_groups'::regclass),
  true,
  'custom_groups nace con RLS activo'
);

select is(
  (select count(*)::int from pg_policies where schemaname = 'public' and tablename = 'custom_groups'),
  1,
  'custom_groups tiene una sola política: la de lectura'
);

select is(
  (select cmd from pg_policies where schemaname = 'public' and tablename = 'custom_groups'),
  'SELECT',
  'la política del agrupador es de lectura: se escribe por RPC'
);

select is(
  (select array_agg(column_name::text order by column_name)
   from information_schema.columns
   where table_schema = 'public' and table_name = 'matches'
     and column_name in (
       'custom_number', 'custom_group_id',
       'home_source_group_id', 'home_source_group_position',
       'away_source_group_id', 'away_source_group_position'
     )),
  array[
    'away_source_group_id', 'away_source_group_position',
    'custom_group_id', 'custom_number',
    'home_source_group_id', 'home_source_group_position'
  ],
  'matches guarda el número estable, el agrupador y el origen por grupo de cada lado'
);

select is(
  (select count(*)::int
   from pg_constraint
   where conrelid = 'public.matches'::regclass and conname = 'matches_sides_present'),
  0,
  'el constraint que exigía un lado presente ya no existe: un cruce puede nacer por definir'
);

select ok(
  exists (
    select 1 from pg_indexes
    where schemaname = 'public' and tablename = 'matches'
      and indexname = 'matches_custom_number_unique'
      and indexdef like 'CREATE UNIQUE INDEX%'
  ),
  'hay un índice único parcial por número estable'
);

select is(
  (select count(*)::int
   from information_schema.columns
   where table_schema = 'public' and table_name = 'match_overview'
     and column_name in (
       'title', 'custom_number', 'custom_group_id',
       'home_source_group_id', 'home_source_group_position',
       'away_source_group_id', 'away_source_group_position',
       'home_source_group_title', 'away_source_group_title', 'custom_group_title'
     )),
  10,
  'match_overview expone el nodo, sus orígenes y los títulos de los grupos'
);

select has_function(
  'public', 'create_custom_group', array['uuid', 'text', 'integer', 'integer'],
  'existe create_custom_group'
);

select has_function(
  'public', 'update_custom_group', array['uuid', 'text', 'integer', 'integer'],
  'existe update_custom_group'
);

select has_function('public', 'delete_custom_group', array['uuid'], 'existe delete_custom_group');

select ok(
  (select bool_and(prosecdef)
   from pg_proc
   where pronamespace = 'public'::regnamespace
     and proname in ('create_custom_group', 'update_custom_group', 'delete_custom_group')),
  'las RPCs del agrupador son security definer'
);

select is(
  has_function_privilege('anon', 'public.create_custom_group(uuid, text, integer, integer)', 'execute'),
  false,
  'anon no puede crear agrupadores: la RPC no está abierta'
);

select is(
  has_function_privilege('authenticated', 'public.create_custom_group(uuid, text, integer, integer)', 'execute'),
  true,
  'authenticated sí puede llamar la RPC del agrupador'
);

select is(
  has_table_privilege('anon', 'public.custom_groups', 'select'),
  true,
  'el agrupador se lee sin sesión: la RLS decide qué fila'
);

-- ---------------------------------------------------------------------------
-- Agrupadores: alta, nombre y posición
-- ---------------------------------------------------------------------------

reset role;
select set_config('request.jwt.claims', '', true);
set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"eeeeeeee-1111-4111-8111-111111111111","role":"authenticated"}',
  true
);

select is(
  public.create_custom_group(
    'c0000001-0000-4000-8000-000000000001', '  Grupo A  '
  ) is not null,
  true,
  'crear un agrupador devuelve su id'
);

select is(
  (select g.title || ' · ' || g.position_x::text || ',' || g.position_y::text
   from public.custom_groups g
   where g.tournament_id = 'c0000001-0000-4000-8000-000000000001'),
  'Grupo A · 40,40',
  'el nombre se guarda recortado y la posición por defecto es la esquina del canva'
);

select public.create_custom_group(
  'c0000001-0000-4000-8000-000000000001', 'Copa de plata', 300, 520
);

select is(
  (select g.position_x::text || ',' || g.position_y::text
   from public.custom_groups g
   where g.tournament_id = 'c0000001-0000-4000-8000-000000000001'
     and g.title = 'Copa de plata'),
  '300,520',
  'la posición del agrupador se guarda tal como la manda el canva'
);

select throws_ok(
  $$ select public.create_custom_group(
       'c0000001-0000-4000-8000-000000000001', 'Grupo A') $$,
  'KR026',
  null,
  'dos agrupadores del mismo torneo no pueden llamarse igual'
);

select throws_ok(
  $$ select public.create_custom_group(
       'c0000003-0000-4000-8000-000000000003', 'Grupo A') $$,
  'KR044',
  null,
  'un torneo de formato automático no tiene agrupadores'
);

select throws_ok(
  $$ select public.create_custom_group(
       'c0000004-0000-4000-8000-000000000004', 'Grupo A') $$,
  'KR013',
  null,
  'quien no administra el torneo no le agrega agrupadores'
);

select throws_ok(
  $$ select public.create_custom_group(
       'c0000001-0000-4000-8000-000000000001', repeat('g', 61)) $$,
  'KR047',
  null,
  'un nombre de agrupador de más de 60 caracteres se rechaza'
);

-- El agrupador de un torneo en borrador existe para probar que el anónimo no lo ve.
select public.create_custom_group(
  'c0000002-0000-4000-8000-000000000002', 'Grupo Borrador'
);

-- ---------------------------------------------------------------------------
-- Quién arma: el staff admin sí, el anotador no
-- ---------------------------------------------------------------------------

reset role;
select set_config('request.jwt.claims', '', true);
set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"eeeeeeee-3333-4333-8333-333333333333","role":"authenticated"}',
  true
);

select public.create_custom_group(
  'c0000001-0000-4000-8000-000000000001', 'Copa de oro', 660, 40
);

select is(
  (select count(*)::int from public.custom_groups
   where tournament_id = 'c0000001-0000-4000-8000-000000000001'
     and title = 'Copa de oro'),
  1,
  'el staff admin del torneo arma el cuadro'
);

select is(
  (select count(*)::int from public.custom_groups
   where tournament_id = 'c0000001-0000-4000-8000-000000000001'),
  3,
  'el staff admin lee el mapa completo del torneo'
);

reset role;
select set_config('request.jwt.claims', '', true);
set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"eeeeeeee-4444-4444-8444-444444444444","role":"authenticated"}',
  true
);

select throws_ok(
  $$ select public.create_custom_group(
       'c0000001-0000-4000-8000-000000000001', 'Copa del anotador') $$,
  'KR013',
  null,
  'el staff que solo opera la mesa no arma el cuadro'
);

-- ---------------------------------------------------------------------------
-- RLS del agrupador: se lee como el fixture
-- ---------------------------------------------------------------------------

reset role;
select set_config('request.jwt.claims', '', true);
set local role anon;

select is(
  (select count(*)::int from public.custom_groups
   where tournament_id = 'c0000001-0000-4000-8000-000000000001'),
  3,
  'sin sesión se leen los agrupadores de un torneo publicado y público'
);

select is(
  (select count(*)::int from public.custom_groups
   where tournament_id = 'c0000002-0000-4000-8000-000000000002'),
  0,
  'los agrupadores de un torneo en borrador no se ven sin sesión'
);

select throws_ok(
  $$ select public.create_custom_group(
       'c0000001-0000-4000-8000-000000000001', 'Grupo desde el anonimato') $$,
  '42501',
  null,
  'anon no puede crear agrupadores'
);

-- La tabla es de solo lectura para todos: los agrupadores se escriben por RPC, no desde el cliente.
select throws_ok(
  $$ insert into public.custom_groups (tournament_id, title, position_x, position_y)
     values ('c0000001-0000-4000-8000-000000000001', 'Grupo a mano', 10, 10) $$,
  '42501',
  null,
  'sin sesión no se inserta un agrupador directo en la tabla'
);

-- ---------------------------------------------------------------------------
-- Cruces: lados por definir, un equipo, dos equipos
-- ---------------------------------------------------------------------------

reset role;
select set_config('request.jwt.claims', '', true);
set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"eeeeeeee-1111-4111-8111-111111111111","role":"authenticated"}',
  true
);

-- Ni el dueño escribe el agrupador desde el cliente: la puerta es la RPC.
select throws_ok(
  $$ insert into public.custom_groups (tournament_id, title, position_x, position_y)
     values ('c0000001-0000-4000-8000-000000000001', 'Grupo por la puerta de atrás', 10, 10) $$,
  '42501',
  null,
  'el dueño tampoco inserta en la tabla: la escritura va por RPC'
);

-- #1: la semifinal con los dos lados por definir.
select public.create_custom_match(
  'c0000001-0000-4000-8000-000000000001', 1::smallint
);

select ok(
  (select m.home_team_id is null
      and m.away_team_id is null
      and m.home_source_match_id is null
      and m.away_source_match_id is null
      and m.home_source_group_id is null
      and m.away_source_group_id is null
   from public.matches m
   where m.tournament_id = 'c0000001-0000-4000-8000-000000000001'
     and m.custom_number = 1),
  'un cruce puede nacer con los dos lados en «Por definir»'
);

select is(
  (select m.position_x::text || ',' || m.position_y::text
   from public.matches m
   where m.tournament_id = 'c0000001-0000-4000-8000-000000000001'
     and m.custom_number = 1),
  '360,40',
  'con agrupadores en el torneo, el primer cruce nace una columna a la derecha'
);

-- #2: un solo equipo, el otro lado por definir.
select public.create_custom_match(
  'c0000001-0000-4000-8000-000000000001', 1::smallint,
  'b1000001-0000-4000-8000-000000000001'
);

select ok(
  (select m.home_team_id = 'b1000001-0000-4000-8000-000000000001'
      and m.away_team_id is null
   from public.matches m
   where m.tournament_id = 'c0000001-0000-4000-8000-000000000001'
     and m.custom_number = 2),
  'un cruce puede tener un solo equipo'
);

-- #3: dos equipos, cancha y horario.
select public.create_custom_match(
  'c0000001-0000-4000-8000-000000000001', 1::smallint,
  'b1000001-0000-4000-8000-000000000002', 'b1000001-0000-4000-8000-000000000003',
  null, 'c1000001-0000-4000-8000-000000000001', '2027-05-01 09:00'
);

select ok(
  (select m.home_team_id = 'b1000001-0000-4000-8000-000000000002'
      and m.away_team_id = 'b1000001-0000-4000-8000-000000000003'
      and m.custom_number = 3
   from public.matches m
   where m.tournament_id = 'c0000001-0000-4000-8000-000000000001'
     and m.custom_number = 3),
  'un cruce con dos equipos se guarda como siempre'
);

-- #4: origen por partido (el ganador del #1), con nombre de nodo.
select public.create_custom_match(
  'c0000001-0000-4000-8000-000000000001', 2::smallint,
  null, null, '  Semifinal  ', null, null, null,
  (select m.id from public.matches m
   where m.tournament_id = 'c0000001-0000-4000-8000-000000000001' and m.custom_number = 1)
);

select is(
  (select m.custom_number::text || '|' || m.title || '|' ||
          (select s.custom_number::text from public.matches s where s.id = m.home_source_match_id)
   from public.matches m
   where m.tournament_id = 'c0000001-0000-4000-8000-000000000001'
     and m.custom_number = 4),
  '4|Semifinal|1',
  'un lado puede salir del ganador de otro cruce y el nombre se guarda recortado'
);

-- #5: origen por grupo y posición (2º del Grupo A), sin equipo todavía.
select public.create_custom_match(
  'c0000001-0000-4000-8000-000000000001', 2::smallint,
  null, null, null, null, null, null, null, null,
  null, null,
  (select g.id from public.custom_groups g
   where g.tournament_id = 'c0000001-0000-4000-8000-000000000001' and g.title = 'Grupo A'),
  2::smallint
);

select is(
  (select g.title || ' · ' || m.away_source_group_position::text
   from public.matches m
   join public.custom_groups g on g.id = m.away_source_group_id
   where m.tournament_id = 'c0000001-0000-4000-8000-000000000001'
     and m.custom_number = 5),
  'Grupo A · 2',
  'un lado puede salir de una posición de un agrupador'
);

-- #6: equipo y origen a la vez: el equipo es la resolución, el origen la procedencia.
select public.create_custom_match(
  'c0000001-0000-4000-8000-000000000001', 2::smallint,
  'b1000001-0000-4000-8000-000000000004', null, null, null, null, null,
  (select m.id from public.matches m
   where m.tournament_id = 'c0000001-0000-4000-8000-000000000001' and m.custom_number = 2)
);

select ok(
  (select m.home_team_id = 'b1000001-0000-4000-8000-000000000004'
      and m.home_source_match_id = (
        select s.id from public.matches s
        where s.tournament_id = 'c0000001-0000-4000-8000-000000000001' and s.custom_number = 2
      )
   from public.matches m
   where m.tournament_id = 'c0000001-0000-4000-8000-000000000001'
     and m.custom_number = 6),
  'el equipo y el origen conviven en el mismo lado'
);

-- ---------------------------------------------------------------------------
-- Número estable: incremental, único y quieto al editar
-- ---------------------------------------------------------------------------

select is(
  (select array_agg(m.custom_number order by m.custom_number)
   from public.matches m
   where m.tournament_id = 'c0000001-0000-4000-8000-000000000001'),
  array[1, 2, 3, 4, 5, 6],
  'el número estable se asigna en orden de creación dentro del torneo'
);

select is(
  (select count(*)::int
   from (
     select m.tournament_id, m.custom_number
     from public.matches m
     where m.custom_number is not null
     group by 1, 2
     having count(*) > 1
   ) repeated),
  0,
  'el número estable no se repite dentro del torneo'
);

-- El torneo en borrador numera aparte: el número es por torneo, no global.
select public.create_custom_match('c0000002-0000-4000-8000-000000000002', 1::smallint);

select is(
  (select m.custom_number from public.matches m
   where m.tournament_id = 'c0000002-0000-4000-8000-000000000002'),
  1,
  'cada torneo arranca su propia numeración'
);

-- Editar el #2 para resolver el equipo visitante.
select public.update_custom_match(
  (select m.id from public.matches m
   where m.tournament_id = 'c0000001-0000-4000-8000-000000000001' and m.custom_number = 2),
  1::smallint, 'b1000001-0000-4000-8000-000000000001', 'b1000001-0000-4000-8000-000000000004'
);

select is(
  (select m.custom_number::text || '|' || m.away_team_id::text
   from public.matches m
   where m.tournament_id = 'c0000001-0000-4000-8000-000000000001'
     and m.custom_number = 2),
  '2|b1000001-0000-4000-8000-000000000004',
  'editar no cambia el número estable del cruce'
);

-- El #4 resuelve su equipo local sin perder la procedencia.
select public.update_custom_match(
  (select m.id from public.matches m
   where m.tournament_id = 'c0000001-0000-4000-8000-000000000001' and m.custom_number = 4),
  2::smallint, 'b1000001-0000-4000-8000-000000000002', null, 'Semifinal',
  null, null, null,
  (select m.id from public.matches m
   where m.tournament_id = 'c0000001-0000-4000-8000-000000000001' and m.custom_number = 1)
);

select ok(
  (select m.home_team_id = 'b1000001-0000-4000-8000-000000000002'
      and m.home_source_match_id is not null
   from public.matches m
   where m.tournament_id = 'c0000001-0000-4000-8000-000000000001'
     and m.custom_number = 4),
  'resolver el equipo conserva el origen: la línea del cuadro no desaparece'
);

-- ---------------------------------------------------------------------------
-- Rechazos
-- ---------------------------------------------------------------------------

select throws_ok(
  $$ select public.create_custom_match(
       'c0000001-0000-4000-8000-000000000001', 1::smallint,
       'b1000001-0000-4000-8000-000000000001', 'b1000001-0000-4000-8000-000000000001') $$,
  'KR053',
  null,
  'un equipo no se enfrenta a sí mismo'
);

select throws_ok(
  $$ select public.create_custom_match(
       'c0000001-0000-4000-8000-000000000001', 1::smallint,
       'b4000001-0000-4000-8000-000000000001') $$,
  'KR057',
  null,
  'un equipo de otro torneo no entra al cuadro'
);

select throws_ok(
  $$ select public.create_custom_match(
       'c0000001-0000-4000-8000-000000000001', 1::smallint,
       null, null, null, null, null, null,
       (select m.id from public.matches m
        where m.tournament_id = 'c0000004-0000-4000-8000-000000000004' limit 1)) $$,
  'KR050',
  null,
  'el partido de origen tiene que ser del torneo'
);

-- El agrupador ajeno se crea como su dueña, porque el de este torneo no puede usarlo.
reset role;
select set_config('request.jwt.claims', '', true);
set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"eeeeeeee-2222-4222-8222-222222222222","role":"authenticated"}',
  true
);

select public.create_custom_group('c0000004-0000-4000-8000-000000000004', 'Grupo Ajeno');

reset role;
select set_config('request.jwt.claims', '', true);
set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"eeeeeeee-1111-4111-8111-111111111111","role":"authenticated"}',
  true
);

select throws_ok(
  $$ select public.create_custom_match(
       'c0000001-0000-4000-8000-000000000001', 1::smallint,
       null, null, null, null, null, null, null, null,
       (select g.id from public.custom_groups g
        where g.tournament_id = 'c0000004-0000-4000-8000-000000000004' and g.title = 'Grupo Ajeno'),
       1::smallint) $$,
  'KR069',
  null,
  'el agrupador de origen tiene que ser del torneo'
);

select throws_ok(
  $$ select public.create_custom_match(
       'c0000001-0000-4000-8000-000000000001', 1::smallint,
       null, null, null, null, null,
       (select g.id from public.custom_groups g
        where g.tournament_id = 'c0000004-0000-4000-8000-000000000004' and g.title = 'Grupo Ajeno')) $$,
  'KR069',
  null,
  'un cruce no se cuelga del agrupador de otro torneo'
);

select throws_ok(
  $$ select public.create_custom_match(
       'c0000001-0000-4000-8000-000000000001', 1::smallint,
       null, null, null, null, null, null, null, null,
       (select g.id from public.custom_groups g
        where g.tournament_id = 'c0000001-0000-4000-8000-000000000001' and g.title = 'Grupo A'),
       9::smallint) $$,
  'KR024',
  null,
  'la posición del agrupador de origen va de 1 a 8'
);

select throws_ok(
  $$ select public.create_custom_match(
       'c0000001-0000-4000-8000-000000000001', 1::smallint,
       null, null, null, null, null, null, null, null,
       (select g.id from public.custom_groups g
        where g.tournament_id = 'c0000001-0000-4000-8000-000000000001' and g.title = 'Grupo A')) $$,
  'KR024',
  null,
  'un origen por agrupador sin posición se rechaza'
);

select throws_ok(
  $$ select public.create_custom_match(
       'c0000001-0000-4000-8000-000000000001', 1::smallint,
       null, null, null, null, null, null, null, null,
       null, 1::smallint) $$,
  'KR024',
  null,
  'una posición sin agrupador no significa nada'
);

select throws_ok(
  $$ select public.update_custom_match(
       (select m.id from public.matches m
        where m.tournament_id = 'c0000001-0000-4000-8000-000000000001' and m.custom_number = 1),
       1::smallint, null, null, null, null, null, null,
       (select m.id from public.matches m
        where m.tournament_id = 'c0000001-0000-4000-8000-000000000001' and m.custom_number = 1)) $$,
  'KR099',
  null,
  'un cruce no puede salir de sí mismo'
);

-- El #4 ya sale del #1: cerrar la vuelta desde el #1 hacia el #4 es un ciclo de ganadores.
select throws_ok(
  $$ select public.update_custom_match(
       (select m.id from public.matches m
        where m.tournament_id = 'c0000001-0000-4000-8000-000000000001' and m.custom_number = 1),
       1::smallint, null, null, null, null, null, null,
       (select m.id from public.matches m
        where m.tournament_id = 'c0000001-0000-4000-8000-000000000001' and m.custom_number = 4)) $$,
  'KR099',
  null,
  'un cruce no puede cerrar un ciclo de ganadores'
);

select is(
  (select m.home_source_match_id is null
   from public.matches m
   where m.tournament_id = 'c0000001-0000-4000-8000-000000000001'
     and m.custom_number = 1),
  true,
  'el rechazo del ciclo no deja el origen a medio guardar'
);

select is(
  (select count(*)::int from public.matches
   where tournament_id = 'c0000001-0000-4000-8000-000000000001'),
  6,
  'los rechazos no dejan cruces a medio crear'
);

-- ---------------------------------------------------------------------------
-- Programación: un cruce por definir ocupa cancha y hora, pero no reserva equipos
-- ---------------------------------------------------------------------------

select public.update_custom_match(
  (select m.id from public.matches m
   where m.tournament_id = 'c0000001-0000-4000-8000-000000000001' and m.custom_number = 1),
  1::smallint, null, null, null,
  'c1000001-0000-4000-8000-000000000002', '2027-06-01 10:00'
);

select is(
  (select c.name || ' · ' || m.scheduled_at::text
   from public.matches m
   join public.tournament_courts c on c.id = m.court_id
   where m.tournament_id = 'c0000001-0000-4000-8000-000000000001'
     and m.custom_number = 1),
  'Piscina 2 · 2027-06-01 10:00:00',
  'un cruce con los lados por definir igual se programa'
);

select throws_ok(
  $$ select public.create_custom_match(
       'c0000001-0000-4000-8000-000000000001', 1::smallint,
       null, null, null, 'c1000001-0000-4000-8000-000000000002', '2027-06-01 10:00') $$,
  'KR059',
  null,
  'una cancha no se pisa a la misma hora'
);

select throws_ok(
  $$ select public.create_custom_match(
       'c0000001-0000-4000-8000-000000000001', 1::smallint,
       'b1000001-0000-4000-8000-000000000002', null, null,
       'c1000001-0000-4000-8000-000000000002', '2027-05-01 09:00') $$,
  'KR052',
  null,
  'un equipo presente no juega dos partidos a la misma hora'
);

select throws_ok(
  $$ select public.create_custom_match(
       'c0000001-0000-4000-8000-000000000001', 1::smallint,
       null, null, null, 'c1000001-0000-4000-8000-000000000003') $$,
  'KR058',
  null,
  'una cancha inactiva no recibe cruces'
);

-- ---------------------------------------------------------------------------
-- match_overview: el mapa lee el nodo y sus agrupadores
-- ---------------------------------------------------------------------------

select is(
  (select v.custom_number::text || '|' || v.title || '|' || coalesce(v.home_source_group_title, '—')
   from public.match_overview v
   where v.tournament_id = 'c0000001-0000-4000-8000-000000000001'
     and v.custom_number = 4),
  '4|Semifinal|—',
  'el mapa expone el número y el nombre del nodo'
);

select is(
  (select v.away_source_group_title || ' · ' || v.away_source_group_position::text
   from public.match_overview v
   where v.tournament_id = 'c0000001-0000-4000-8000-000000000001'
     and v.custom_number = 5),
  'Grupo A · 2',
  'el mapa resuelve el título del agrupador de origen'
);

-- El #3 pertenece al Grupo A: el mapa lo muestra con su agrupador.
select public.update_custom_match(
  (select m.id from public.matches m
   where m.tournament_id = 'c0000001-0000-4000-8000-000000000001' and m.custom_number = 3),
  1::smallint,
  'b1000001-0000-4000-8000-000000000002', 'b1000001-0000-4000-8000-000000000003',
  null, 'c1000001-0000-4000-8000-000000000001', '2027-05-01 09:00',
  (select g.id from public.custom_groups g
   where g.tournament_id = 'c0000001-0000-4000-8000-000000000001' and g.title = 'Grupo A')
);

select is(
  (select v.custom_group_title
   from public.match_overview v
   where v.tournament_id = 'c0000001-0000-4000-8000-000000000001'
     and v.custom_number = 3),
  'Grupo A',
  'el mapa muestra el agrupador al que pertenece el cruce'
);

-- ---------------------------------------------------------------------------
-- Borrar el agrupador: se van las referencias, no los cruces
-- ---------------------------------------------------------------------------

select public.delete_custom_group(
  (select g.id from public.custom_groups g
   where g.tournament_id = 'c0000001-0000-4000-8000-000000000001' and g.title = 'Grupo A')
);

select is(
  (select count(*)::int from public.custom_groups
   where tournament_id = 'c0000001-0000-4000-8000-000000000001'),
  2,
  'borrar el agrupador lo quita del torneo'
);

select ok(
  (select m.custom_group_id is null
      and m.away_source_group_id is null
      and m.away_source_group_position is null
   from public.matches m
   where m.tournament_id = 'c0000001-0000-4000-8000-000000000001'
     and m.custom_number = 5),
  'el cruce que salía del agrupador pierde el origen completo, posición incluida'
);

select is(
  (select count(*)::int from public.matches
   where tournament_id = 'c0000001-0000-4000-8000-000000000001'),
  6,
  'los cruces siguen existiendo sin su agrupador'
);

select is(
  (select v.custom_group_title
   from public.match_overview v
   where v.tournament_id = 'c0000001-0000-4000-8000-000000000001'
     and v.custom_number = 3),
  null::text,
  'el mapa deja de mostrar el agrupador borrado'
);

reset role;
select set_config('request.jwt.claims', '', true);
set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"eeeeeeee-2222-4222-8222-222222222222","role":"authenticated"}',
  true
);

select throws_ok(
  $$ select public.delete_custom_group(
       (select g.id from public.custom_groups g
        where g.tournament_id = 'c0000001-0000-4000-8000-000000000001' limit 1)) $$,
  'KR013',
  null,
  'quien no administra el torneo no borra sus agrupadores'
);

reset role;
select set_config('request.jwt.claims', '', true);

select * from finish();

rollback;
