-- Un cruce jugado se puede borrar, pero solo por quien administra el torneo.
--
-- Normativo:
--   * docs/SCOPE-V1.md §11 — el cuadro personalizado lo arma y lo mantiene quien administra el
--     torneo; borrar un cruce no es editar un resultado.
--
-- Pedido del usuario (5/12): «la idea es que se permita también eliminarlo pero solo por los
-- admins». Antes, cualquier cruce con marcador o con el reloj fuera de `idle` se rechazaba con
-- `KR051`, así que los partidos de prueba de una cancha quedaban en el mapa para siempre.
--
-- Lo que se prueba acá:
--   * un partido terminado sin dependientes se borra y se lleva sus jugadas;
--   * un partido en juego sigue rechazándose (`KR051`);
--   * un partido que ya alimentó a un cruce que arrancó se rechaza (`KR089`);
--   * quien no administra el torneo no borra nada (`KR013`);
--   * los lados que salían del borrado vuelven a «Por definir» y el cuadro se resuelve otra vez con
--     lo que queda.

begin;

select plan(20);

-- ---------------------------------------------------------------------------
-- Fixtures
-- ---------------------------------------------------------------------------

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'e8000000-0000-4000-8000-000000000001',
   'authenticated', 'authenticated', 'duenio-borrado@example.test', '', now(),
   '{"provider":"email","providers":["email"]}', '{"full_name":"Dueño borrado"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'e8000000-0000-4000-8000-000000000002',
   'authenticated', 'authenticated', 'ajena-borrado@example.test', '', now(),
   '{"provider":"email","providers":["email"]}', '{"full_name":"Ajena borrado"}', now(), now());

insert into public.tournaments (
  id, slug, name, category, format, status, is_public, owner_id, period_minutes, standings_order
) values (
  'c8000000-0000-4000-8000-000000000001', 'borrado-jugado', 'Borrado jugado',
  'mixed', 'custom', 'published', true, 'e8000000-0000-4000-8000-000000000001',
  7, array['points', 'goal_difference', 'goals_for', 'goals_against', 'head_to_head', 'draw']
);

insert into public.teams (id, tournament_id, name) values
  ('b8000001-0000-4000-8000-000000000001', 'c8000000-0000-4000-8000-000000000001', 'Alfa'),
  ('b8000001-0000-4000-8000-000000000002', 'c8000000-0000-4000-8000-000000000001', 'Bravo'),
  ('b8000001-0000-4000-8000-000000000003', 'c8000000-0000-4000-8000-000000000001', 'Charlie'),
  ('b8000001-0000-4000-8000-000000000004', 'c8000000-0000-4000-8000-000000000001', 'Delta');

insert into public.custom_groups (id, tournament_id, title) values
  ('c8000001-0000-4000-8000-000000000001', 'c8000000-0000-4000-8000-000000000001', 'Grupo A');

-- Grupo A completo: Charlie golea y gana el grupo; Alfa entra segundo por diferencia de gol.
insert into public.matches (
  id, tournament_id, phase, round, slot, custom_number, custom_group_id,
  home_team_id, away_team_id, home_score, away_score, clock_state, period, elapsed_ms,
  started_at, finished_at
) values
  ('a8000001-0000-4000-8000-000000000001', 'c8000000-0000-4000-8000-000000000001',
   'custom', 1, 1, 1, 'c8000001-0000-4000-8000-000000000001',
   'b8000001-0000-4000-8000-000000000001', 'b8000001-0000-4000-8000-000000000002',
   2, 0, 'finished', 2, 840000, now() - interval '4 hours', now() - interval '3 hours'),
  ('a8000001-0000-4000-8000-000000000002', 'c8000000-0000-4000-8000-000000000001',
   'custom', 1, 2, 2, 'c8000001-0000-4000-8000-000000000001',
   'b8000001-0000-4000-8000-000000000003', 'b8000001-0000-4000-8000-000000000004',
   3, 0, 'finished', 2, 840000, now() - interval '4 hours', now() - interval '3 hours');

-- La semifinal del grupo, todavía sin arrancar.
insert into public.matches (
  id, tournament_id, phase, round, slot, custom_number, title,
  home_source_group_id, home_source_group_position,
  away_source_group_id, away_source_group_position
) values
  ('a8000001-0000-4000-8000-000000000003', 'c8000000-0000-4000-8000-000000000001',
   'custom', 2, 1, 3, 'Semifinal del grupo',
   'c8000001-0000-4000-8000-000000000001', 1,
   'c8000001-0000-4000-8000-000000000001', 2);

-- Cruce terminado que nadie consume: el caso de los partidos de prueba de una cancha.
insert into public.matches (
  id, tournament_id, phase, round, slot, custom_number,
  home_team_id, away_team_id, home_score, away_score, clock_state, period, elapsed_ms,
  started_at, finished_at
) values
  ('a8000001-0000-4000-8000-000000000004', 'c8000000-0000-4000-8000-000000000001',
   'custom', 3, 1, 4,
   'b8000001-0000-4000-8000-000000000001', 'b8000001-0000-4000-8000-000000000003',
   1, 0, 'finished', 2, 600000, now() - interval '2 hours', now() - interval '90 minutes'),
  -- El cruce del que sale el ganador que consume la semifinal de la llave.
  ('a8000001-0000-4000-8000-000000000005', 'c8000000-0000-4000-8000-000000000001',
   'custom', 4, 1, 5,
   'b8000001-0000-4000-8000-000000000001', 'b8000001-0000-4000-8000-000000000002',
   2, 0, 'finished', 2, 600000, now() - interval '2 hours', now() - interval '90 minutes');

insert into public.matches (
  id, tournament_id, phase, round, slot, custom_number, title,
  home_source_match_id, home_source_outcome
) values
  ('a8000001-0000-4000-8000-000000000006', 'c8000000-0000-4000-8000-000000000001',
   'custom', 5, 1, 6, 'Semifinal de la llave',
   'a8000001-0000-4000-8000-000000000005', 'winner');

-- El partido en juego y uno sin arrancar.
insert into public.matches (
  id, tournament_id, phase, round, slot, custom_number,
  home_team_id, away_team_id, clock_state, period, elapsed_ms, running_since, started_at
) values
  ('a8000001-0000-4000-8000-000000000007', 'c8000000-0000-4000-8000-000000000001',
   'custom', 6, 1, 7,
   'b8000001-0000-4000-8000-000000000002', 'b8000001-0000-4000-8000-000000000004',
   'running', 1, 0, now() - interval '10 minutes', now() - interval '10 minutes'),
  ('a8000001-0000-4000-8000-000000000008', 'c8000000-0000-4000-8000-000000000001',
   'custom', 6, 2, 8,
   'b8000001-0000-4000-8000-000000000002', 'b8000001-0000-4000-8000-000000000003',
   'idle', 1, 0, null, null);

-- La llave que ya se jugó con lo que decidió el cruce #9: borrar la fuente dejaría un resultado sin
-- origen, así que la puerta tiene que negarse.
insert into public.matches (
  id, tournament_id, phase, round, slot, custom_number,
  home_team_id, away_team_id, home_score, away_score, clock_state, period, elapsed_ms,
  started_at, finished_at
) values
  ('a8000001-0000-4000-8000-000000000009', 'c8000000-0000-4000-8000-000000000001',
   'custom', 7, 1, 9,
   'b8000001-0000-4000-8000-000000000003', 'b8000001-0000-4000-8000-000000000004',
   1, 0, 'finished', 2, 600000, now() - interval '1 hour', now() - interval '30 minutes');

insert into public.matches (
  id, tournament_id, phase, round, slot, custom_number, title,
  home_source_match_id, home_source_outcome,
  away_team_id, home_team_id, home_score, away_score, clock_state, period, elapsed_ms,
  started_at, finished_at
) values
  ('a8000001-0000-4000-8000-00000000000a', 'c8000000-0000-4000-8000-000000000001',
   'custom', 8, 1, 10, 'Final de la llave',
   'a8000001-0000-4000-8000-000000000009', 'winner',
   'b8000001-0000-4000-8000-000000000002', 'b8000001-0000-4000-8000-000000000003',
   1, 1, 'finished', 2, 600000, now() - interval '20 minutes', now());

create function pg_temp.goals(p_match uuid, p_team uuid, p_count int)
returns void
language sql
as $$
  insert into public.match_events (match_id, tournament_id, kind, team_id, period, clock_ms)
  select p_match, 'c8000000-0000-4000-8000-000000000001', 'goal', p_team, 1, 60000
  from generate_series(1, p_count);
$$;

select pg_temp.goals('a8000001-0000-4000-8000-000000000001', 'b8000001-0000-4000-8000-000000000001', 2);
select pg_temp.goals('a8000001-0000-4000-8000-000000000002', 'b8000001-0000-4000-8000-000000000003', 3);
select pg_temp.goals('a8000001-0000-4000-8000-000000000004', 'b8000001-0000-4000-8000-000000000001', 1);
select pg_temp.goals('a8000001-0000-4000-8000-000000000005', 'b8000001-0000-4000-8000-000000000001', 2);
select pg_temp.goals('a8000001-0000-4000-8000-000000000009', 'b8000001-0000-4000-8000-000000000003', 1);
select pg_temp.goals('a8000001-0000-4000-8000-00000000000a', 'b8000001-0000-4000-8000-000000000003', 1);

-- ---------------------------------------------------------------------------
-- El grupo resuelve sus dos puestos y la llave también
-- ---------------------------------------------------------------------------

select is(
  app.resolve_bracket_core('c8000000-0000-4000-8000-000000000001'),
  3,
  'el cuadro completa los dos puestos del grupo y el ganador de la llave'
);

select is(
  (select m.home_team_id from public.matches m
   where m.id = 'a8000001-0000-4000-8000-000000000003'),
  'b8000001-0000-4000-8000-000000000003'::uuid,
  'el 1.º del grupo es Charlie'
);

select is(
  (select m.away_team_id from public.matches m
   where m.id = 'a8000001-0000-4000-8000-000000000003'),
  'b8000001-0000-4000-8000-000000000001'::uuid,
  'el 2.º del grupo es Alfa'
);

select is(
  (select m.home_team_id from public.matches m
   where m.id = 'a8000001-0000-4000-8000-000000000006'),
  'b8000001-0000-4000-8000-000000000001'::uuid,
  'el ganador del cruce #5 entra en la semifinal de la llave'
);

-- ---------------------------------------------------------------------------
-- Quien no administra el torneo no borra
-- ---------------------------------------------------------------------------

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"e8000000-0000-4000-8000-000000000002","role":"authenticated"}',
  true
);

select throws_ok(
  $$ select public.delete_custom_match('a8000001-0000-4000-8000-000000000004') $$,
  'KR013', null,
  'una cuenta ajena al torneo no borra ni un partido terminado'
);

-- ---------------------------------------------------------------------------
-- Un partido terminado sin dependientes se borra, con sus jugadas
-- ---------------------------------------------------------------------------

select set_config(
  'request.jwt.claims',
  '{"sub":"e8000000-0000-4000-8000-000000000001","role":"authenticated"}',
  true
);

select lives_ok(
  $$ select public.delete_custom_match('a8000001-0000-4000-8000-000000000004') $$,
  'el dueño borra un partido ya terminado'
);

reset role;

select is(
  (select count(*)::int from public.matches m
   where m.id = 'a8000001-0000-4000-8000-000000000004'),
  0,
  'el partido terminado sale del mapa'
);

select is(
  (select count(*)::int from public.match_events e
   where e.match_id = 'a8000001-0000-4000-8000-000000000004'),
  0,
  'las jugadas del partido borrado se van con él'
);

-- ---------------------------------------------------------------------------
-- El reloj vivo sigue frenando
-- ---------------------------------------------------------------------------

set local role authenticated;

select throws_ok(
  $$ select public.delete_custom_match('a8000001-0000-4000-8000-000000000007') $$,
  'KR051', null,
  'un partido corriendo no se borra ni con permiso de administración'
);

reset role;

update public.matches m
   set clock_state = 'paused', running_since = null
 where m.id = 'a8000001-0000-4000-8000-000000000007';

set local role authenticated;

select throws_ok(
  $$ select public.delete_custom_match('a8000001-0000-4000-8000-000000000007') $$,
  'KR051', null,
  'un partido pausado tampoco se borra'
);

-- ---------------------------------------------------------------------------
-- Lo que otro cruce ya usa, no se borra
-- ---------------------------------------------------------------------------

select throws_ok(
  $$ select public.delete_custom_match('a8000001-0000-4000-8000-000000000009') $$,
  'KR089', null,
  'un partido que alimentó una final ya jugada no se borra'
);

reset role;

select is(
  (select count(*)::int from public.matches m
   where m.id = 'a8000001-0000-4000-8000-000000000009'),
  1,
  'el partido rechazado sigue en el mapa'
);

-- ---------------------------------------------------------------------------
-- Un lado que salía del partido borrado vuelve a «Por definir»
-- ---------------------------------------------------------------------------

set local role authenticated;

select lives_ok(
  $$ select public.delete_custom_match('a8000001-0000-4000-8000-000000000005') $$,
  'el ganador del cruce #5 ya no lo usa una final jugada: ahora sí se borra'
);

reset role;

select is(
  (select m.home_team_id from public.matches m
   where m.id = 'a8000001-0000-4000-8000-000000000006'),
  null::uuid,
  'la semifinal que esperaba a ese ganador queda sin equipo'
);

select is(
  (select m.home_source_match_id from public.matches m
   where m.id = 'a8000001-0000-4000-8000-000000000006'),
  null::uuid,
  'el origen desaparece con el partido: no hay línea que dibujar'
);

-- ---------------------------------------------------------------------------
-- Borrar un partido de un agrupador deja el grupo con lo que queda
-- ---------------------------------------------------------------------------

set local role authenticated;

select lives_ok(
  $$ select public.delete_custom_match('a8000001-0000-4000-8000-000000000001') $$,
  'un partido de grupo terminado y sin dependientes jugados también se borra'
);

reset role;

select is(
  (select m.home_team_id from public.matches m
   where m.id = 'a8000001-0000-4000-8000-000000000003'),
  'b8000001-0000-4000-8000-000000000003'::uuid,
  'el 1.º se vuelve a resolver con el partido que queda: sigue siendo Charlie'
);

select is(
  (select m.away_team_id from public.matches m
   where m.id = 'a8000001-0000-4000-8000-000000000003'),
  'b8000001-0000-4000-8000-000000000004'::uuid,
  'el 2.º se vuelve a resolver con el único partido que queda: Delta'
);

-- ---------------------------------------------------------------------------
-- Un partido sin arrancar se borra como siempre
-- ---------------------------------------------------------------------------

set local role authenticated;

select lives_ok(
  $$ select public.delete_custom_match('a8000001-0000-4000-8000-000000000008') $$,
  'un cruce sin arrancar se sigue borrando'
);

reset role;

select is(
  (select count(*)::int from public.matches m
   where m.id = 'a8000001-0000-4000-8000-000000000008'),
  0,
  'el cruce sin arrancar sale del mapa'
);

select * from finish();

rollback;
