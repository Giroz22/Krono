-- Fixture: public.matches y public.generate_fixture.
--
-- Normativo:
--   * docs/SCOPE-V1.md §3 — generación automática según el formato del torneo.
--   * RLS: lo ve quien administra el torneo y, si el torneo es público y está publicado, cualquiera.
--   * Reproducible: los equipos se ordenan por nombre, así que el mismo conjunto da el mismo cuadro.

begin;

select plan(32);

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'aaaaaaaa-1111-1111-1111-111111111111',
   'authenticated', 'authenticated', 'owner@example.test', '', now(),
   '{"provider":"email","providers":["email"]}', '{"full_name":"Dueña"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'bbbbbbbb-2222-2222-2222-222222222222',
   'authenticated', 'authenticated', 'outsider@example.test', '', now(),
   '{"provider":"email","providers":["email"]}', '{"full_name":"Ajena"}', now(), now());

-- Tres torneos: round robin con cantidad impar, eliminación directa con pases libres y grupos.
insert into public.tournaments (
  id, slug, name, category, format, status, is_public, owner_id
) values
  ('11111111-1111-1111-1111-111111111111', 'rr-impar', 'Round Robin Impar',
   'mixed', 'round_robin', 'draft', false, 'aaaaaaaa-1111-1111-1111-111111111111'),
  ('22222222-2222-2222-2222-222222222222', 'eliminacion', 'Eliminación',
   'mixed', 'single_elimination', 'published', true, 'aaaaaaaa-1111-1111-1111-111111111111'),
  ('33333333-3333-3333-3333-333333333333', 'grupos', 'Grupos y playoff',
   'mixed', 'groups_playoff', 'published', true, 'aaaaaaaa-1111-1111-1111-111111111111');

-- Cinco equipos en el round robin.
insert into public.teams (tournament_id, name) values
  ('11111111-1111-1111-1111-111111111111', 'Alfa'),
  ('11111111-1111-1111-1111-111111111111', 'Bravo'),
  ('11111111-1111-1111-1111-111111111111', 'Charlie'),
  ('11111111-1111-1111-1111-111111111111', 'Delta'),
  ('11111111-1111-1111-1111-111111111111', 'Echo');

-- Seis equipos en eliminación directa (dos pases libres).
insert into public.teams (tournament_id, name) values
  ('22222222-2222-2222-2222-222222222222', 'Alfa'),
  ('22222222-2222-2222-2222-222222222222', 'Bravo'),
  ('22222222-2222-2222-2222-222222222222', 'Charlie'),
  ('22222222-2222-2222-2222-222222222222', 'Delta'),
  ('22222222-2222-2222-2222-222222222222', 'Echo'),
  ('22222222-2222-2222-2222-222222222222', 'Foxtrot');

-- Ocho equipos en grupos + playoff.
insert into public.teams (tournament_id, name) values
  ('33333333-3333-3333-3333-333333333333', 'Alfa'),
  ('33333333-3333-3333-3333-333333333333', 'Bravo'),
  ('33333333-3333-3333-3333-333333333333', 'Charlie'),
  ('33333333-3333-3333-3333-333333333333', 'Delta'),
  ('33333333-3333-3333-3333-333333333333', 'Echo'),
  ('33333333-3333-3333-3333-333333333333', 'Foxtrot'),
  ('33333333-3333-3333-3333-333333333333', 'Golf'),
  ('33333333-3333-3333-3333-333333333333', 'Hotel');

-- ---------------------------------------------------------------------------
-- Modelo
-- ---------------------------------------------------------------------------

select has_table('public', 'matches', 'existe la tabla public.matches');

select is(
  (select relrowsecurity from pg_class where oid = 'public.matches'::regclass),
  true,
  'matches nace con RLS'
);

select has_function('public', 'generate_fixture', array['uuid', 'boolean'], 'existe generate_fixture');

select is(
  (select prosecdef from pg_proc
   where oid = 'public.generate_fixture(uuid, boolean)'::regprocedure),
  true,
  'generate_fixture es security definer'
);

-- ---------------------------------------------------------------------------
-- Round robin con cinco equipos: 10 cruces en 5 fechas, cada par una vez
-- ---------------------------------------------------------------------------

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"aaaaaaaa-1111-1111-1111-111111111111","role":"authenticated"}',
  true
);

select is(
  (select public.generate_fixture('11111111-1111-1111-1111-111111111111')),
  10,
  'cinco equipos generan diez cruces'
);

select is(
  (select count(distinct m.round)::int from public.matches m
   where m.tournament_id = '11111111-1111-1111-1111-111111111111'),
  5,
  'el round robin impar tiene cinco fechas'
);

select is(
  (select count(*)::int from (
     select least(m.home_team_id, m.away_team_id) a, greatest(m.home_team_id, m.away_team_id) b
     from public.matches m
     where m.tournament_id = '11111111-1111-1111-1111-111111111111'
   ) p),
  (select count(distinct (p.a, p.b))::int from (
     select least(m.home_team_id, m.away_team_id) a, greatest(m.home_team_id, m.away_team_id) b
     from public.matches m
     where m.tournament_id = '11111111-1111-1111-1111-111111111111'
   ) p),
  'ningún par se repite'
);

select ok(
  not exists (
    select 1 from public.matches m
    where m.tournament_id = '11111111-1111-1111-1111-111111111111'
      and (m.home_team_id = m.away_team_id or m.home_team_id is null or m.away_team_id is null)
  ),
  'ningún equipo juega contra sí mismo ni hay cruces vacíos'
);

select throws_ok(
  $$ select public.generate_fixture('11111111-1111-1111-1111-111111111111') $$,
  'KR041',
  'fixture_exists: 11111111-1111-1111-1111-111111111111',
  'generar dos veces sin reemplazo se rechaza'
);

select is(
  (select public.generate_fixture('11111111-1111-1111-1111-111111111111', true)),
  10,
  'con reemplazo el fixture se vuelve a armar'
);

-- ---------------------------------------------------------------------------
-- Eliminación directa con seis equipos: dos pases libres
-- ---------------------------------------------------------------------------

select is(
  (select public.generate_fixture('22222222-2222-2222-2222-222222222222')),
  5,
  'seis equipos en eliminación directa generan cinco cruces (n - 1)'
);

select is(
  (select count(*)::int from public.matches m
   where m.tournament_id = '22222222-2222-2222-2222-222222222222'
     and m.phase = 'playoff' and m.round = 1),
  2,
  'la primera ronda solo tiene los cruces reales: los otros dos son pases libres'
);

select is(
  (select count(*)::int from public.matches m
   where m.tournament_id = '22222222-2222-2222-2222-222222222222' and m.round = 3),
  1,
  'la final es un solo cruce'
);

select ok(
  (select count(*) from public.matches m
   where m.tournament_id = '22222222-2222-2222-2222-222222222222'
     and m.round = 3 and m.home_source_match_id is not null
     and m.away_source_match_id is not null) = 1,
  'la final se alimenta de los dos cruces anteriores'
);

select ok(
  (select count(*) from public.matches m
   where m.tournament_id = '22222222-2222-2222-2222-222222222222'
     and m.round = 2 and m.home_team_id is not null
     and m.away_source_match_id is not null) >= 1,
  'la segunda ronda mezcla un pase libre con el ganador del cruce previo'
);

select ok(
  exists (
    select 1 from public.matches m
    where m.tournament_id = '22222222-2222-2222-2222-222222222222'
      and m.round = 2 and m.home_team_id is not null and m.home_source_match_id is null
  ),
  'quien tuvo pase libre aparece sembrado en la ronda siguiente'
);

-- ---------------------------------------------------------------------------
-- Grupos + playoff con ocho equipos: dos grupos de cuatro y un cuadro
-- ---------------------------------------------------------------------------

select is(
  (select public.generate_fixture('33333333-3333-3333-3333-333333333333')),
  15,
  'ocho equipos: doce cruces de grupos y tres de playoff'
);

select is(
  (select count(*)::int from public.matches m
   where m.tournament_id = '33333333-3333-3333-3333-333333333333' and m.phase = 'group'),
  12,
  'dos grupos de cuatro juegan seis cruces cada uno'
);

select is(
  (select count(distinct m.group_name)::int from public.matches m
   where m.tournament_id = '33333333-3333-3333-3333-333333333333' and m.phase = 'group'),
  2,
  'los grupos se nombran A y B'
);

select is(
  (select count(*)::int from public.matches m
   where m.tournament_id = '33333333-3333-3333-3333-333333333333'
     and m.phase = 'playoff' and m.round = 1),
  2,
  'el cuadro arranca con dos semifinales'
);

select ok(
  (select bool_and(m.home_label is not null and m.away_label is not null)
   from public.matches m
   where m.tournament_id = '33333333-3333-3333-3333-333333333333'
     and m.phase = 'playoff' and m.round = 1),
  'los cruces de playoff arrancan con siembras, no con equipos inventados'
);

select ok(
  exists (
    select 1 from public.matches m
    where m.tournament_id = '33333333-3333-3333-3333-333333333333'
      and m.phase = 'playoff' and m.round = 2
      and m.home_source_match_id is not null and m.away_source_match_id is not null
  ),
  'la final sale de las dos semifinales'
);

-- ---------------------------------------------------------------------------
-- Permisos y validaciones
-- ---------------------------------------------------------------------------

select throws_ok(
  $$
    insert into public.matches (tournament_id, phase, round, slot, home_team_id)
    values ('11111111-1111-1111-1111-111111111111', 'round_robin', 1, 99,
            (select id from public.teams where tournament_id = '11111111-1111-1111-1111-111111111111' limit 1))
  $$,
  '42501',
  null,
  'el cliente no puede insertar partidos: no hay política de escritura'
);

select set_config(
  'request.jwt.claims',
  '{"sub":"bbbbbbbb-2222-2222-2222-222222222222","role":"authenticated"}',
  true
);

select throws_ok(
  $$ select public.generate_fixture('11111111-1111-1111-1111-111111111111', true) $$,
  'KR013',
  'tournament_not_editable: 11111111-1111-1111-1111-111111111111',
  'quien no administra el torneo no genera el fixture'
);

select is(
  (select count(*)::int from public.matches where tournament_id = '11111111-1111-1111-1111-111111111111'),
  0,
  'un torneo en borrador ajeno no se ve: RLS oculta sus partidos'
);

reset role;
select set_config('request.jwt.claims', '', true);
set local role anon;

select ok(
  (select count(*) from public.matches where tournament_id = '22222222-2222-2222-2222-222222222222') > 0,
  'los partidos de un torneo publicado y público se ven sin sesión'
);

select is(
  (select count(*)::int from public.matches where tournament_id = '11111111-1111-1111-1111-111111111111'),
  0,
  'los partidos de un torneo en borrador no se ven sin sesión'
);

select throws_ok(
  $$ select public.generate_fixture('11111111-1111-1111-1111-111111111111', true) $$,
  '42501',
  null,
  'anon no puede generar el fixture'
);

-- ---------------------------------------------------------------------------
-- Un torneo sin equipos suficientes
-- ---------------------------------------------------------------------------

reset role;
select set_config('request.jwt.claims', '', true);
set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"aaaaaaaa-1111-1111-1111-111111111111","role":"authenticated"}',
  true
);

insert into public.tournaments (id, slug, name, category, format, owner_id) values
  ('44444444-4444-4444-4444-444444444444', 'vacio', 'Sin equipos',
   'mixed', 'round_robin', 'aaaaaaaa-1111-1111-1111-111111111111');

select throws_ok(
  $$ select public.generate_fixture('44444444-4444-4444-4444-444444444444') $$,
  'KR040',
  'fixture_needs_teams: 44444444-4444-4444-4444-444444444444',
  'sin dos equipos no hay fixture que generar'
);

select throws_ok(
  $$ select public.generate_fixture('99999999-9999-9999-9999-999999999999') $$,
  'KR007',
  'tournament_not_found: 99999999-9999-9999-9999-999999999999',
  'un torneo inexistente responde KR007'
);

-- Con resultados cargados, el reemplazo se niega.
-- La casilla 1 de la primera ronda es un pase libre: el primer cruce real está en la 2. El
-- resultado se carga como dueño de la base porque `matches` no tiene política de escritura: los
-- resultados entrarán por RPC en su propia migración.
reset role;
update public.matches set home_score = 3, away_score = 1
where tournament_id = '22222222-2222-2222-2222-222222222222'
  and round = 1 and slot = 2;

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"aaaaaaaa-1111-1111-1111-111111111111","role":"authenticated"}',
  true
);

select throws_ok(
  $$ select public.generate_fixture('22222222-2222-2222-2222-222222222222', true) $$,
  'KR042',
  'fixture_has_results: 22222222-2222-2222-2222-222222222222',
  'con resultados cargados el fixture no se reemplaza'
);

select is(
  (select count(*)::int from public.matches
   where tournament_id = '22222222-2222-2222-2222-222222222222'),
  5,
  'el rechazo deja el fixture intacto'
);

select * from finish();

rollback;
