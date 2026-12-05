-- Color de gorro del partido: un lado blanco y el otro negro.
--
-- Normativo:
--   * docs/SCOPE-V1.md §3 (Fixture) — el color del gorro es parte de la grilla del torneo: lo
--     decide el partido, no el equipo, y el generador lo reparte de forma equilibrada.
--   * docs/SCOPE-V1.md §4.0 (Operación en vivo) — la mesa y la ficha del partido muestran lo que
--     dice la base: la vista del partido lleva el lado blanco.
--   * docs/SCOPE-V1.md §11 (Fixture personalizado) — un cruce personalizado es un partido real:
--     nace con su color, lo edita quien administra y el arrastre de equipos no lo mueve.
--
-- Lo que se prueba acá es el contrato: la columna y su enum, el reparto determinístico y equilibrado
-- al generar, el `home` de las siembras, el cambio por RPC con sus cierres (permiso, partido en juego),
-- la corrección después del cierre, la vista, y el alta/edición/arrastre del cuadro personalizado.

begin;

select plan(38);

-- ---------------------------------------------------------------------------
-- Fixtures
-- ---------------------------------------------------------------------------

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'd9000000-0000-4000-8000-000000000001',
   'authenticated', 'authenticated', 'duenio-gorros@example.test', '', now(),
   '{"provider":"email","providers":["email"]}', '{"full_name":"Dueño gorros"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'd9000000-0000-4000-8000-000000000002',
   'authenticated', 'authenticated', 'tercero-gorros@example.test', '', now(),
   '{"provider":"email","providers":["email"]}', '{"full_name":"Tercero"}', now(), now());

insert into public.tournaments (id, slug, name, category, format, status, is_public, owner_id) values
  ('e9000001-0000-4000-8000-000000000001', 'gorros-rr', 'Gorros round robin',
   'mixed', 'round_robin', 'published', true, 'd9000000-0000-4000-8000-000000000001'),
  ('e9000001-0000-4000-8000-000000000002', 'gorros-gp', 'Gorros grupos',
   'mixed', 'groups_playoff', 'published', true, 'd9000000-0000-4000-8000-000000000001'),
  ('e9000001-0000-4000-8000-000000000003', 'gorros-se', 'Gorros eliminación',
   'mixed', 'single_elimination', 'published', true, 'd9000000-0000-4000-8000-000000000001'),
  ('e9000001-0000-4000-8000-000000000004', 'gorros-custom', 'Gorros personalizado',
   'mixed', 'custom', 'published', true, 'd9000000-0000-4000-8000-000000000001');

insert into public.teams (id, tournament_id, name)
select ('f9000001-0000-4000-8000-00000000000' || n)::uuid,
       'e9000001-0000-4000-8000-000000000001', 'Equipo ' || n
from generate_series(1, 5) n;

insert into public.teams (id, tournament_id, name)
select ('f9000002-0000-4000-8000-00000000000' || n)::uuid,
       'e9000001-0000-4000-8000-000000000002', 'Equipo ' || n
from generate_series(1, 5) n;

insert into public.teams (id, tournament_id, name)
select ('f9000003-0000-4000-8000-00000000000' || n)::uuid,
       'e9000001-0000-4000-8000-000000000003', 'Equipo ' || n
from generate_series(1, 5) n;

insert into public.teams (id, tournament_id, name)
select ('f9000004-0000-4000-8000-00000000000' || n)::uuid,
       'e9000001-0000-4000-8000-000000000004', 'Equipo ' || n
from generate_series(1, 4) n;

-- Cuatro cruces del cuadro personalizado, creados a mano para llegar con estado a cada caso:
-- #1 y #2 sanos (se editan y se intercambian), #3 con el reloj andando y #4 terminado con marcador.
insert into public.matches (
  id, tournament_id, phase, round, slot, custom_number, home_team_id, away_team_id
) values
  ('a9000010-0000-4000-8000-000000000001', 'e9000001-0000-4000-8000-000000000004', 'custom', 1, 1, 1,
   'f9000004-0000-4000-8000-000000000001', 'f9000004-0000-4000-8000-000000000002'),
  ('a9000010-0000-4000-8000-000000000002', 'e9000001-0000-4000-8000-000000000004', 'custom', 1, 2, 2,
   'f9000004-0000-4000-8000-000000000003', 'f9000004-0000-4000-8000-000000000004'),
  ('a9000010-0000-4000-8000-000000000003', 'e9000001-0000-4000-8000-000000000004', 'custom', 1, 3, 3,
   'f9000004-0000-4000-8000-000000000001', 'f9000004-0000-4000-8000-000000000002'),
  ('a9000010-0000-4000-8000-000000000004', 'e9000001-0000-4000-8000-000000000004', 'custom', 1, 4, 4,
   'f9000004-0000-4000-8000-000000000003', 'f9000004-0000-4000-8000-000000000004');

update public.matches
   set clock_state = 'running', period = 1, period_started_ms = 0, elapsed_ms = 0,
       running_since = now()
 where id = 'a9000010-0000-4000-8000-000000000003';

update public.matches
   set home_score = 3, away_score = 1, clock_state = 'finished', period = 2,
       elapsed_ms = 1800000, finished_at = now()
 where id = 'a9000010-0000-4000-8000-000000000004';

-- ---------------------------------------------------------------------------
-- Modelo: el enum y la columna
-- ---------------------------------------------------------------------------

select is(
  (select array_agg(e.enumlabel::text order by e.enumsortorder)
   from pg_enum e
   join pg_type t on t.oid = e.enumtypid
   join pg_namespace n on n.oid = t.typnamespace
   where n.nspname = 'public' and t.typname = 'match_side'),
  array['home', 'away'],
  'el lado del gorro es un enum de dos valores: home y away'
);

select has_column('public', 'matches', 'white_side', 'matches tiene el lado con gorros blancos');

select is(
  (select udt_name from information_schema.columns
   where table_schema = 'public' and table_name = 'matches' and column_name = 'white_side'),
  'match_side',
  'white_side usa el enum del lado del partido'
);

select is(
  (select is_nullable from information_schema.columns
   where table_schema = 'public' and table_name = 'matches' and column_name = 'white_side'),
  'NO',
  'todo partido tiene un lado blanco: no hay partido sin color'
);

select is(
  (select column_default from information_schema.columns
   where table_schema = 'public' and table_name = 'matches' and column_name = 'white_side'),
  '''home''::match_side',
  'el partido nace con el blanco en el lado local'
);

select is(
  has_function_privilege('anon', 'public.set_match_white_side(uuid, public.match_side)', 'execute'),
  false,
  'sin sesión no se cambia el color de un partido'
);

select is(
  has_function_privilege('authenticated', 'app.assign_match_white_sides(uuid)', 'execute'),
  false,
  'el reparto del color lo hace la base al generar, no el cliente'
);

-- ---------------------------------------------------------------------------
-- Round robin: el reparto es equilibrado, usa los dos lados y es determinístico
-- ---------------------------------------------------------------------------

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"d9000000-0000-4000-8000-000000000001","role":"authenticated"}',
  true
);

select is(
  public.generate_fixture('e9000001-0000-4000-8000-000000000001'),
  10,
  'round robin de 5 equipos: todos contra todos'
);

select is(
  (select count(*)::int from public.matches
   where tournament_id = 'e9000001-0000-4000-8000-000000000001'
     and white_side is null),
  0,
  'cada partido generado salió con su lado blanco'
);

select cmp_ok(
  (select (max(blancos) - min(blancos))::int
   from (
     select t.id,
            count(*) filter (
              where (m.white_side = 'home' and m.home_team_id = t.id)
                 or (m.white_side = 'away' and m.away_team_id = t.id)
            ) as blancos
     from public.teams t
     join public.matches m
       on m.tournament_id = t.tournament_id
      and (m.home_team_id = t.id or m.away_team_id = t.id)
     where t.tournament_id = 'e9000001-0000-4000-8000-000000000001'
     group by t.id
   ) x),
  '<=',
  1,
  'ningún equipo viste blanco más de una vez de diferencia contra otro'
);

select ok(
  exists (
    select 1 from public.matches
    where tournament_id = 'e9000001-0000-4000-8000-000000000001'
      and white_side = 'away'
  ),
  'el reparto usa los dos lados: hay partidos con el blanco en el visitante'
);

-- El mismo conjunto de equipos tiene que producir el mismo reparto: se compara casilla por casilla.
select set_config(
  'krono.rr_snapshot',
  (select string_agg(m.round::text || '/' || m.slot::text || ':' || m.white_side::text, ','
                     order by m.round, m.slot)
   from public.matches m
   where m.tournament_id = 'e9000001-0000-4000-8000-000000000001'),
  true
);

select is(
  public.generate_fixture('e9000001-0000-4000-8000-000000000001', true),
  10,
  'reemplazar el fixture lo vuelve a armar'
);

select is(
  (select string_agg(m.round::text || '/' || m.slot::text || ':' || m.white_side::text, ','
                     order by m.round, m.slot)
   from public.matches m
   where m.tournament_id = 'e9000001-0000-4000-8000-000000000001'),
  current_setting('krono.rr_snapshot'),
  'el reparto es determinístico: el mismo cuadro da el mismo color'
);

-- ---------------------------------------------------------------------------
-- Grupos + playoff: los grupos eligen color, las siembras quedan en home
-- ---------------------------------------------------------------------------

select is(
  public.generate_fixture('e9000001-0000-4000-8000-000000000002'),
  7,
  'grupos + playoff de 5 equipos: cuatro cruces de grupo y tres de cuadro'
);

select cmp_ok(
  (select count(*)::int from public.matches
   where tournament_id = 'e9000001-0000-4000-8000-000000000002'
     and phase = 'group'
     and home_team_id is not null and away_team_id is not null),
  '>',
  0,
  'hay cruces de grupo con los dos equipos'
);

select is(
  (select count(*)::int from public.matches
   where tournament_id = 'e9000001-0000-4000-8000-000000000002'
     and phase = 'group'
     and home_team_id is not null and away_team_id is not null
     and white_side is null),
  0,
  'los cruces de grupo con los dos equipos tienen color'
);

select is(
  (select count(*)::int from public.matches
   where tournament_id = 'e9000001-0000-4000-8000-000000000002'
     and phase = 'playoff'
     and white_side <> 'home'),
  0,
  'las siembras del cuadro quedan con el blanco en home'
);

-- ---------------------------------------------------------------------------
-- Eliminación directa: los pases libres no eligen color
-- ---------------------------------------------------------------------------

select is(
  public.generate_fixture('e9000001-0000-4000-8000-000000000003'),
  4,
  'eliminación directa de 5 equipos: cuatro cruces con sus pases libres'
);

select cmp_ok(
  (select count(*)::int from public.matches
   where tournament_id = 'e9000001-0000-4000-8000-000000000003'
     and home_team_id is not null and away_team_id is not null),
  '>',
  0,
  'hay cruces con los dos equipos'
);

select is(
  (select count(*)::int from public.matches
   where tournament_id = 'e9000001-0000-4000-8000-000000000003'
     and home_team_id is not null and away_team_id is not null
     and white_side is null),
  0,
  'los cruces con los dos equipos tienen color asignado'
);

select is(
  (select count(*)::int from public.matches
   where tournament_id = 'e9000001-0000-4000-8000-000000000003'
     and (home_team_id is null or away_team_id is null)
     and white_side <> 'home'),
  0,
  'un lado sin resolver queda con el blanco en home'
);

-- ---------------------------------------------------------------------------
-- Cambiar el color: el dueño puede, el resto no, y el partido en juego se cierra
-- ---------------------------------------------------------------------------

select is(
  (select (public.set_match_white_side('a9000010-0000-4000-8000-000000000002', 'away')).white_side::text),
  'away',
  'el dueño cambia el lado con gorros blancos y recibe la fila'
);

select is(
  (select m.white_side::text from public.matches m
   where m.id = 'a9000010-0000-4000-8000-000000000002'),
  'away',
  'el color nuevo queda guardado en el partido'
);

select set_config(
  'request.jwt.claims',
  '{"sub":"d9000000-0000-4000-8000-000000000002","role":"authenticated"}',
  true
);

select throws_ok(
  $$ select public.set_match_white_side('a9000010-0000-4000-8000-000000000001', 'away') $$,
  'KR013',
  'tournament_not_editable: e9000001-0000-4000-8000-000000000004',
  'quien no administra el torneo no cambia el color'
);

select set_config(
  'request.jwt.claims',
  '{"sub":"d9000000-0000-4000-8000-000000000001","role":"authenticated"}',
  true
);

select throws_ok(
  $$ select public.set_match_white_side('a9000010-0000-4000-8000-000000000003', 'away') $$,
  'KR051',
  'match_locked',
  'un partido con el reloj andando no cambia de color'
);

-- Pausar es seguir jugando: el color tampoco se toca con el partido detenido a mitad de juego.
update public.matches
   set clock_state = 'paused', running_since = null
 where id = 'a9000010-0000-4000-8000-000000000003';

select throws_ok(
  $$ select public.set_match_white_side('a9000010-0000-4000-8000-000000000003', 'away') $$,
  'KR051',
  'match_locked',
  'un partido pausado no cambia de color'
);

-- El partido terminado sí se corrige: el cierre no es un candado para el gorro.
select is(
  (select (public.set_match_white_side('a9000010-0000-4000-8000-000000000004', 'away')).white_side::text),
  'away',
  'un partido terminado se puede corregir de color'
);

-- Sin reclamos no hay sesión: el rol `authenticated` puede llamar, pero `auth.uid()` es nulo. El
-- `anon` ni siquiera llega a la función: no tiene `execute` (se comprueba arriba, en el modelo).
select set_config('request.jwt.claims', '', true);

select throws_ok(
  $$ select public.set_match_white_side('a9000010-0000-4000-8000-000000000001', 'away') $$,
  'KR012',
  'not_authenticated',
  'sin sesión no hay color que cambiar'
);

reset role;

-- ---------------------------------------------------------------------------
-- Las vistas que muestran el partido llevan el lado blanco
-- ---------------------------------------------------------------------------

select is(
  (select v.white_side::text from public.match_overview v
   where v.id = 'a9000010-0000-4000-8000-000000000002'),
  'away',
  'la vista del partido expone el lado con gorros blancos'
);

select has_column(
  'public', 'player_match_history', 'white_side',
  'el historial del deportista lleva el color del partido'
);

-- ---------------------------------------------------------------------------
-- Cuadro personalizado: el cruce nace con su color, lo edita y el arrastre no lo mueve
-- ---------------------------------------------------------------------------

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"d9000000-0000-4000-8000-000000000001","role":"authenticated"}',
  true
);

select ok(
  (select public.create_custom_match(
     'e9000001-0000-4000-8000-000000000004', 2::smallint,
     'f9000004-0000-4000-8000-000000000001', 'f9000004-0000-4000-8000-000000000003'
   )) is not null,
  'una llamada de siempre, sin lado de gorro, sigue creando el cruce'
);

select is(
  (select m.white_side::text from public.matches m
   where m.tournament_id = 'e9000001-0000-4000-8000-000000000004'
     and m.round = 2
     and m.slot = 1),
  'home',
  'sin pedir otro lado, el cruce nuevo nace con el blanco en home'
);

select ok(
  (select public.create_custom_match(
     'e9000001-0000-4000-8000-000000000004', 3::smallint,
     'f9000004-0000-4000-8000-000000000002', 'f9000004-0000-4000-8000-000000000004',
     p_white_side => 'away'
   )) is not null,
  'el alta acepta el lado con gorros blancos'
);

select is(
  (select m.white_side::text from public.matches m
   where m.tournament_id = 'e9000001-0000-4000-8000-000000000004'
     and m.round = 3
     and m.slot = 1),
  'away',
  'el cruce nace con el lado pedido'
);

select lives_ok(
  $$ select public.update_custom_match(
       p_match_id => 'a9000010-0000-4000-8000-000000000001',
       p_round => 1::smallint,
       p_home_team_id => 'f9000004-0000-4000-8000-000000000001',
       p_away_team_id => 'f9000004-0000-4000-8000-000000000002',
       p_white_side => 'away'
     ) $$,
  'la edición del cruce cambia el lado blanco'
);

select is(
  (select m.white_side::text from public.matches m
   where m.id = 'a9000010-0000-4000-8000-000000000001'),
  'away',
  'el color editado del cruce queda guardado'
);

-- Preparación del arrastre: el segundo cruce vuelve al blanco en home, así los dos colores son
-- distintos y el intercambio se puede juzgar de verdad.
select public.update_custom_match(
  p_match_id => 'a9000010-0000-4000-8000-000000000002',
  p_round => 1::smallint,
  p_home_team_id => 'f9000004-0000-4000-8000-000000000003',
  p_away_team_id => 'f9000004-0000-4000-8000-000000000004',
  p_white_side => 'home'
);

select lives_ok(
  $$ select public.swap_match_teams(
       'a9000010-0000-4000-8000-000000000001', 'home',
       'a9000010-0000-4000-8000-000000000002', 'home'
     ) $$,
  'los equipos se intercambian entre los dos cruces'
);

select is(
  (select string_agg(m.id::text || ':' || m.white_side::text, ',' order by m.id)
   from public.matches m
   where m.id in ('a9000010-0000-4000-8000-000000000001', 'a9000010-0000-4000-8000-000000000002')),
  'a9000010-0000-4000-8000-000000000001:away,a9000010-0000-4000-8000-000000000002:home',
  'el color sigue a la casilla: arrastrar el equipo no lo mueve'
);

select * from finish();

rollback;
