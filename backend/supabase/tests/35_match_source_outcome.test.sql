-- Origen de un lado: ganador o perdedor de otro cruce.
--
-- Normativo:
--   * docs/SCOPE-V1.md §11 — un lado elige equipo u origen. El tercer puesto necesita el complemento
--     del origen de siempre: el **perdedor** de la semifinal. Hasta esta entrega el organizador lo
--     escribía como etiqueta y la línea del mapa colgaba de un origen que decía «Ganador».
--   * docs/SCOPE-V1.md §11 — invariantes: el origen es un cruce del mismo torneo, sin ciclos; un
--     equipo y una cancha de origen pertenecen al torneo.
--
-- Se ejercita con los roles de la Data API: `set local role` + `request.jwt.claims`.

begin;

select plan(15);

-- ---------------------------------------------------------------------------
-- Fixtures
-- ---------------------------------------------------------------------------

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'eeeeeeee-5555-4555-8555-555555555555',
   'authenticated', 'authenticated', 'duenio-origen@example.test', '', now(),
   '{"provider":"email","providers":["email"]}', '{"full_name":"Dueño origen"}', now(), now());

insert into public.tournaments (id, slug, name, category, format, status, is_public, owner_id) values
  ('c0000005-0000-4000-8000-000000000005', 'origen-perdedor', 'Origen perdedor',
   'mixed', 'custom', 'published', true,
   'eeeeeeee-5555-4555-8555-555555555555');

insert into public.teams (id, tournament_id, name) values
  ('b5000001-0000-4000-8000-000000000001', 'c0000005-0000-4000-8000-000000000005', 'Alfa'),
  ('b5000001-0000-4000-8000-000000000002', 'c0000005-0000-4000-8000-000000000005', 'Bravo');

insert into public.custom_groups (id, tournament_id, title) values
  ('c5000001-0000-4000-8000-000000000001', 'c0000005-0000-4000-8000-000000000005', 'Grupo A');

-- ---------------------------------------------------------------------------
-- Modelo: el enum, las dos columnas y sus guardas
-- ---------------------------------------------------------------------------

select is(
  (select array_agg(e.enumlabel::text order by e.enumsortorder)
   from pg_enum e
   join pg_type t on t.oid = e.enumtypid
   join pg_namespace n on n.oid = t.typnamespace
   where n.nspname = 'public' and t.typname = 'match_source_outcome'),
  array['winner', 'loser'],
  'el desempate del origen es un enum de dos valores: ganador y perdedor'
);

select is(
  (select array_agg(column_name::text order by column_name)
   from information_schema.columns
   where table_schema = 'public' and table_name = 'matches'
     and column_name in ('home_source_outcome', 'away_source_outcome')),
  array['away_source_outcome', 'home_source_outcome'],
  'matches guarda el desempate de los dos lados'
);

select is(
  (select array_agg(column_default::text order by column_name)
   from information_schema.columns
   where table_schema = 'public' and table_name = 'matches'
     and column_name in ('home_source_outcome', 'away_source_outcome')),
  array['''winner''::match_source_outcome', '''winner''::match_source_outcome'],
  'los dos lados nacen en «ganador»: lo que ya existía no cambia de significado'
);

select is(
  (select count(*)::int
   from pg_constraint
   where conrelid = 'public.matches'::regclass
     and conname in ('matches_home_source_outcome', 'matches_away_source_outcome')),
  2,
  'cada lado tiene su CHECK: un perdedor sin partido de origen no existe'
);

select throws_ok(
  $$ insert into public.matches (
       tournament_id, phase, round, slot, home_source_outcome
     ) values (
       'c0000005-0000-4000-8000-000000000005', 'custom', 1, 1, 'loser'
     ) $$,
  '23514',
  null,
  'la tabla rechaza un «perdedor» sin partido del que salir'
);

-- ---------------------------------------------------------------------------
-- Semifinales y tercer puesto armados por el dueño
-- ---------------------------------------------------------------------------

reset role;
select set_config('request.jwt.claims', '', true);
set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"eeeeeeee-5555-4555-8555-555555555555","role":"authenticated"}',
  true
);

-- #1 y #2: las semifinales, con los lados por definir.
select public.create_custom_match('c0000005-0000-4000-8000-000000000005', 1::smallint);
select public.create_custom_match('c0000005-0000-4000-8000-000000000005', 1::smallint);

select is(
  (select m.home_source_outcome::text || ',' || m.away_source_outcome::text
   from public.matches m
   where m.tournament_id = 'c0000005-0000-4000-8000-000000000005'
     and m.custom_number = 1),
  'winner,winner',
  'una llamada sin el desempate sigue significando «ganador», como el frontend ya publicado'
);

-- #3: el tercer puesto, con el perdedor de cada semifinal.
select public.create_custom_match(
  'c0000005-0000-4000-8000-000000000005',
  2::smallint,
  p_home_source_match_id => (
    select id from public.matches
    where tournament_id = 'c0000005-0000-4000-8000-000000000005' and custom_number = 1
  ),
  p_home_source_outcome => 'loser',
  p_away_source_match_id => (
    select id from public.matches
    where tournament_id = 'c0000005-0000-4000-8000-000000000005' and custom_number = 2
  ),
  p_away_source_outcome => 'loser'
);

select is(
  (select m.home_source_outcome::text || ',' || m.away_source_outcome::text
   from public.matches m
   where m.tournament_id = 'c0000005-0000-4000-8000-000000000005'
     and m.custom_number = 3),
  'loser,loser',
  'un cruce puede salir del perdedor de otros dos'
);

select is(
  (select (m.home_source_match_id is not null and m.away_source_match_id is not null)
   from public.matches m
   where m.tournament_id = 'c0000005-0000-4000-8000-000000000005'
     and m.custom_number = 3),
  true,
  'el perdedor guarda de qué cruce sale: el mapa dibuja la misma línea que el ganador'
);

select is(
  (select v.home_source_outcome::text from public.match_overview v
   where v.tournament_id = 'c0000005-0000-4000-8000-000000000005'
     and v.custom_number = 3),
  'loser',
  'la vista del partido expone el desempate, así la lista y el mapa no consultan aparte'
);

-- Un «perdedor» sin partido de origen lo explica la RPC antes que el CHECK.
select throws_ok(
  $$ select public.create_custom_match(
       'c0000005-0000-4000-8000-000000000005', 3::smallint,
       p_home_source_outcome => 'loser') $$,
  'KR088',
  null,
  'un «perdedor» sin partido de origen se rechaza con KR088'
);

-- La posición de un agrupador ya es un puesto de la tabla: no tiene ganador ni perdedor.
select throws_ok(
  $$ select public.create_custom_match(
       'c0000005-0000-4000-8000-000000000005', 3::smallint,
       p_home_source_group_id => 'c5000001-0000-4000-8000-000000000001',
       p_home_source_group_position => 1::smallint,
       p_home_source_outcome => 'loser') $$,
  'KR088',
  null,
  'un origen por agrupador no admite «perdedor»'
);

-- El CHECK también muerde cuando la fila se escribe sin pasar por la RPC: quitar el cruce de
-- origen de un lado «perdedor» deja un perdedor de la nada.
reset role;
select set_config('request.jwt.claims', '', true);

select throws_ok(
  $$ update public.matches m
        set home_source_match_id = null
      where m.tournament_id = 'c0000005-0000-4000-8000-000000000005'
        and m.custom_number = 3 $$,
  '23514',
  null,
  'la tabla no deja un lado «perdedor» sin cruce de origen, venga de donde venga la escritura'
);

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"eeeeeeee-5555-4555-8555-555555555555","role":"authenticated"}',
  true
);

select public.update_custom_match(
  (select id from public.matches
   where tournament_id = 'c0000005-0000-4000-8000-000000000005' and custom_number = 3),
  2::smallint,
  p_home_source_match_id => (
    select id from public.matches
    where tournament_id = 'c0000005-0000-4000-8000-000000000005' and custom_number = 1
  ),
  p_home_source_outcome => 'loser'
);

select is(
  (select m.home_source_outcome::text
   from public.matches m
   where m.tournament_id = 'c0000005-0000-4000-8000-000000000005'
     and m.custom_number = 3),
  'loser',
  'la edición guarda el desempate y no lo pierde al resolver el lado'
);

select throws_ok(
  $$ select public.update_custom_match(
       (select id from public.matches
        where tournament_id = 'c0000005-0000-4000-8000-000000000005' and custom_number = 3),
       2::smallint,
       p_away_source_outcome => 'loser') $$,
  'KR088',
  null,
  'la edición rechaza un «perdedor» sin cruce de origen igual que el alta'
);

-- Resolver el equipo del lado no borra el origen ni el desempate: la línea se queda.
select public.update_custom_match(
  (select id from public.matches
   where tournament_id = 'c0000005-0000-4000-8000-000000000005' and custom_number = 3),
  2::smallint,
  p_home_team_id => 'b5000001-0000-4000-8000-000000000001',
  p_home_source_match_id => (
    select id from public.matches
    where tournament_id = 'c0000005-0000-4000-8000-000000000005' and custom_number = 1
  ),
  p_home_source_outcome => 'loser'
);

select is(
  (select m.home_team_id is not null
      and m.home_source_match_id is not null
      and m.home_source_outcome = 'loser'
   from public.matches m
   where m.tournament_id = 'c0000005-0000-4000-8000-000000000005'
     and m.custom_number = 3),
  true,
  'el equipo resuelto y el origen «perdedor» conviven: se guardan los dos'
);

reset role;
select set_config('request.jwt.claims', '', true);

select * from finish();

rollback;
