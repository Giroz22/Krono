-- El cuadro se resuelve solo cuando el resultado existe.
--
-- Normativo:
--   * docs/SCOPE-V1.md §11 — el origen se conserva cuando se resuelve el equipo: el sistema completa
--     los lados vacíos del cuadro, sin motor de cuadro para lo que no se sabe.
--   * docs/SCOPE-V1.md §3 — la tabla se ordena con los criterios del torneo y el sorteo no lo hace el
--     sistema: cuando los criterios no alcanzan, el puesto queda sin decidir.
--
-- Lo que se prueba acá es el contrato: el orden igual al de la pantalla, el llenado de los orígenes
-- por partido, el de las posiciones de un agrupador terminado, el disparador al terminar y las dos
-- reglas que no se rompen —no sobreescribir y no inventar un empate—.

begin;

select plan(20);

-- ---------------------------------------------------------------------------
-- Fixtures
-- ---------------------------------------------------------------------------

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'eeeeeeee-6666-4666-8666-666666666666',
   'authenticated', 'authenticated', 'duenio-cuadro@example.test', '', now(),
   '{"provider":"email","providers":["email"]}', '{"full_name":"Dueño cuadro"}', now(), now());

insert into public.tournaments (id, slug, name, category, format, status, is_public, owner_id) values
  ('c0000006-0000-4000-8000-000000000006', 'cuadro-auto', 'Cuadro automático',
   'mixed', 'custom', 'published', true, 'eeeeeeee-6666-4666-8666-666666666666');

insert into public.teams (id, tournament_id, name) values
  ('b6000001-0000-4000-8000-000000000001', 'c0000006-0000-4000-8000-000000000006', 'Alfa'),
  ('b6000001-0000-4000-8000-000000000002', 'c0000006-0000-4000-8000-000000000006', 'Bravo'),
  ('b6000001-0000-4000-8000-000000000003', 'c0000006-0000-4000-8000-000000000006', 'Charlie'),
  ('b6000001-0000-4000-8000-000000000004', 'c0000006-0000-4000-8000-000000000006', 'Delta');

insert into public.custom_groups (id, tournament_id, title) values
  ('c6000001-0000-4000-8000-000000000001', 'c0000006-0000-4000-8000-000000000006', 'Grupo A');

-- Cuatro partidos de grupo, todavía sin jugar: se van cerrando uno por uno más abajo.
-- #1 Alfa 3-0 Bravo · #2 Charlie 1-0 Delta · #3 Alfa 1-1 Charlie · #4 Bravo 2-0 Delta
insert into public.matches (id, tournament_id, phase, round, slot, custom_number, custom_group_id,
                            home_team_id, away_team_id) values
  ('a6000001-0000-4000-8000-000000000001', 'c0000006-0000-4000-8000-000000000006', 'custom', 1, 1, 1,
   'c6000001-0000-4000-8000-000000000001',
   'b6000001-0000-4000-8000-000000000001', 'b6000001-0000-4000-8000-000000000002'),
  ('a6000001-0000-4000-8000-000000000002', 'c0000006-0000-4000-8000-000000000006', 'custom', 1, 2, 2,
   'c6000001-0000-4000-8000-000000000001',
   'b6000001-0000-4000-8000-000000000003', 'b6000001-0000-4000-8000-000000000004'),
  ('a6000001-0000-4000-8000-000000000003', 'c0000006-0000-4000-8000-000000000006', 'custom', 2, 1, 3,
   'c6000001-0000-4000-8000-000000000001',
   'b6000001-0000-4000-8000-000000000001', 'b6000001-0000-4000-8000-000000000003'),
  ('a6000001-0000-4000-8000-000000000004', 'c0000006-0000-4000-8000-000000000006', 'custom', 2, 2, 4,
   'c6000001-0000-4000-8000-000000000001',
   'b6000001-0000-4000-8000-000000000002', 'b6000001-0000-4000-8000-000000000004');

-- La semifinal que consume 1.º y 2.º del grupo.
insert into public.matches (id, tournament_id, phase, round, slot, custom_number, title,
                            home_source_group_id, home_source_group_position,
                            away_source_group_id, away_source_group_position) values
  ('a6000001-0000-4000-8000-000000000005', 'c0000006-0000-4000-8000-000000000006', 'custom', 3, 1, 5,
   'Semifinal',
   'c6000001-0000-4000-8000-000000000001', 1,
   'c6000001-0000-4000-8000-000000000001', 2);

-- La final, que consume el ganador y el tercero, que consume el perdedor.
insert into public.matches (id, tournament_id, phase, round, slot, custom_number, title,
                            home_source_match_id, home_source_outcome,
                            away_source_match_id, away_source_outcome) values
  ('a6000001-0000-4000-8000-000000000006', 'c0000006-0000-4000-8000-000000000006', 'custom', 4, 1, 6,
   'Final',
   'a6000001-0000-4000-8000-000000000005', 'winner',
   'a6000001-0000-4000-8000-000000000005', 'winner');

-- Goles de un partido, como los deja la mesa.
create or replace function pg_temp.goals(p_match uuid, p_team uuid, p_count int)
returns void
language sql
as $$
  insert into public.match_events (match_id, tournament_id, kind, team_id, period, clock_ms)
  select p_match, 'c0000006-0000-4000-8000-000000000006', 'goal', p_team, 1, 60000
  from generate_series(1, p_count);
$$;

-- ---------------------------------------------------------------------------
-- Criterios y orden de la tabla
-- ---------------------------------------------------------------------------

select is(
  app.ranking_criteria(array['points', 'inventado', 'goal_difference']),
  array['points', 'goal_difference'],
  'los criterios desconocidos se descartan, como en la pantalla'
);

select is(
  app.ranking_criteria(array[]::text[]),
  array['points', 'goal_difference', 'goals_for', 'goals_against', 'head_to_head', 'draw'],
  'sin criterios se cae al orden por defecto'
);

select is(
  app.ranking_criteria(array['goal_difference', 'points']),
  array['goal_difference', 'points'],
  'el orden configurado se respeta tal cual'
);

-- ---------------------------------------------------------------------------
-- El disparador: el grupo se resuelve recién cuando terminó entero
-- ---------------------------------------------------------------------------

-- Los goles van primero: la mesa los carga mientras se juega y el final los sella.
select pg_temp.goals('a6000001-0000-4000-8000-000000000001', 'b6000001-0000-4000-8000-000000000001', 3);
update public.matches m set clock_state = 'finished'
 where m.id = 'a6000001-0000-4000-8000-000000000001';

select is(
  (select m.home_team_id from public.matches m where m.id = 'a6000001-0000-4000-8000-000000000005'),
  null,
  'con un solo partido jugado la semifinal sigue por definir'
);

select pg_temp.goals('a6000001-0000-4000-8000-000000000002', 'b6000001-0000-4000-8000-000000000003', 1);
update public.matches m set clock_state = 'finished'
 where m.id = 'a6000001-0000-4000-8000-000000000002';

select pg_temp.goals('a6000001-0000-4000-8000-000000000003', 'b6000001-0000-4000-8000-000000000001', 1);
select pg_temp.goals('a6000001-0000-4000-8000-000000000003', 'b6000001-0000-4000-8000-000000000003', 1);
update public.matches m set clock_state = 'finished'
 where m.id = 'a6000001-0000-4000-8000-000000000003';

select is(
  (select count(*)::int from public.matches m
   where m.id = 'a6000001-0000-4000-8000-000000000005'
     and m.home_team_id is null and m.away_team_id is null),
  1,
  'con el grupo a mitad de camino no se publica ningún clasificado'
);

select pg_temp.goals('a6000001-0000-4000-8000-000000000004', 'b6000001-0000-4000-8000-000000000002', 2);
update public.matches m set clock_state = 'finished'
 where m.id = 'a6000001-0000-4000-8000-000000000004';

select is(
  (select m.home_team_id from public.matches m where m.id = 'a6000001-0000-4000-8000-000000000005'),
  'b6000001-0000-4000-8000-000000000001'::uuid,
  'cuando el grupo termina, el 1.º entra solo en la semifinal'
);

select is(
  (select m.away_team_id from public.matches m where m.id = 'a6000001-0000-4000-8000-000000000005'),
  'b6000001-0000-4000-8000-000000000003'::uuid,
  'y el 2.º también: Alfa y Charlie quedaron separados por diferencia de gol'
);

select is(
  (select count(*)::int from app.custom_group_ranking(
     'c0000006-0000-4000-8000-000000000006', 'c6000001-0000-4000-8000-000000000001')),
  4,
  'la tabla del agrupador tiene una fila por equipo que jugó'
);

select is(
  (select r.pos from app.custom_group_ranking(
     'c0000006-0000-4000-8000-000000000006', 'c6000001-0000-4000-8000-000000000001') r
   where r.team_id = 'b6000001-0000-4000-8000-000000000002'),
  3,
  'Bravo queda tercero: los puntos mandan antes que la diferencia'
);

-- ---------------------------------------------------------------------------
-- El origen por partido: ganador y perdedor
-- ---------------------------------------------------------------------------

select is(
  (select count(*)::int from public.matches m
   where m.id = 'a6000001-0000-4000-8000-000000000006'
     and m.home_team_id is null and m.away_team_id is null),
  1,
  'la final espera: su semifinal todavía no se jugó'
);

select pg_temp.goals('a6000001-0000-4000-8000-000000000005', 'b6000001-0000-4000-8000-000000000001', 2);
select pg_temp.goals('a6000001-0000-4000-8000-000000000005', 'b6000001-0000-4000-8000-000000000003', 1);
update public.matches m set clock_state = 'finished'
 where m.id = 'a6000001-0000-4000-8000-000000000005';

select is(
  (select m.home_team_id from public.matches m where m.id = 'a6000001-0000-4000-8000-000000000006'),
  'b6000001-0000-4000-8000-000000000001'::uuid,
  'el ganador de la semifinal entra en la final sin que nadie lo cargue'
);

-- El tercer puesto: mismo origen, otro desempate.
insert into public.matches (id, tournament_id, phase, round, slot, custom_number, title,
                            home_source_match_id, home_source_outcome,
                            away_source_match_id, away_source_outcome) values
  ('a6000001-0000-4000-8000-000000000007', 'c0000006-0000-4000-8000-000000000006', 'custom', 4, 2, 7,
   'Tercer puesto',
   'a6000001-0000-4000-8000-000000000005', 'loser',
   'a6000001-0000-4000-8000-000000000005', 'loser');

select app.resolve_bracket_core('c0000006-0000-4000-8000-000000000006');

select is(
  (select m.home_team_id from public.matches m where m.id = 'a6000001-0000-4000-8000-000000000007'),
  'b6000001-0000-4000-8000-000000000003'::uuid,
  'el perdedor de la semifinal entra en el tercer puesto'
);

-- ---------------------------------------------------------------------------
-- Lo que no se toca y lo que no se inventa
-- ---------------------------------------------------------------------------

update public.matches m
   set away_team_id = 'b6000001-0000-4000-8000-000000000004'
 where m.id = 'a6000001-0000-4000-8000-000000000006';

select app.resolve_bracket_core('c0000006-0000-4000-8000-000000000006');

select is(
  (select m.away_team_id from public.matches m where m.id = 'a6000001-0000-4000-8000-000000000006'),
  'b6000001-0000-4000-8000-000000000004'::uuid,
  'un equipo elegido a mano no se sobreescribe al volver a resolver'
);

-- Empate en la semifinal: no hay ganador que propagar. El organizador vacía los lados ya resueltos
-- —el sistema nunca borra un equipo— y vuelve a pedir la resolución.
update public.matches m set away_team_id = null, home_team_id = null
 where m.id = 'a6000001-0000-4000-8000-000000000006';
delete from public.match_events e
 where e.match_id = 'a6000001-0000-4000-8000-000000000005'
   and e.team_id = 'b6000001-0000-4000-8000-000000000003';
insert into public.match_events (match_id, tournament_id, kind, team_id, period, clock_ms)
values ('a6000001-0000-4000-8000-000000000005', 'c0000006-0000-4000-8000-000000000006',
        'goal', 'b6000001-0000-4000-8000-000000000003', 1, 60000),
       ('a6000001-0000-4000-8000-000000000005', 'c0000006-0000-4000-8000-000000000006',
        'goal', 'b6000001-0000-4000-8000-000000000003', 1, 120000);
update public.matches m set home_team_id = null
 where m.id = 'a6000001-0000-4000-8000-000000000007';

select app.resolve_bracket_core('c0000006-0000-4000-8000-000000000006');

select is(
  (select m.home_team_id from public.matches m where m.id = 'a6000001-0000-4000-8000-000000000006'),
  null,
  'un cruce empatado no resuelve la final: el sistema no elige ganador'
);

select is(
  (select m.home_team_id from public.matches m where m.id = 'a6000001-0000-4000-8000-000000000007'),
  null,
  'ni el tercer puesto: tampoco hay perdedor'
);

-- ---------------------------------------------------------------------------
-- Ambiguo: dos equipos que ningún criterio separa
-- ---------------------------------------------------------------------------

insert into public.teams (id, tournament_id, name) values
  ('b6000001-0000-4000-8000-000000000005', 'c0000006-0000-4000-8000-000000000006', 'Eco'),
  ('b6000001-0000-4000-8000-000000000006', 'c0000006-0000-4000-8000-000000000006', 'Foxtrot');

insert into public.custom_groups (id, tournament_id, title) values
  ('c6000001-0000-4000-8000-000000000002', 'c0000006-0000-4000-8000-000000000006', 'Grupo B');

insert into public.matches (id, tournament_id, phase, round, slot, custom_number, custom_group_id,
                            home_team_id, away_team_id, clock_state) values
  ('a6000001-0000-4000-8000-000000000008', 'c0000006-0000-4000-8000-000000000006', 'custom', 1, 3, 8,
   'c6000001-0000-4000-8000-000000000002',
   'b6000001-0000-4000-8000-000000000005', 'b6000001-0000-4000-8000-000000000006', 'finished');

insert into public.matches (id, tournament_id, phase, round, slot, custom_number, title,
                            home_source_group_id, home_source_group_position) values
  ('a6000001-0000-4000-8000-000000000009', 'c0000006-0000-4000-8000-000000000006', 'custom', 5, 1, 9,
   'Cruce del empate',
   'c6000001-0000-4000-8000-000000000002', 1);

select is(
  (select r.decided from app.custom_group_ranking(
     'c0000006-0000-4000-8000-000000000006', 'c6000001-0000-4000-8000-000000000002') r
   where r.pos = 1),
  false,
  'dos equipos empatados en todo quedan sin decidir'
);

select app.resolve_bracket_core('c0000006-0000-4000-8000-000000000006');

select is(
  (select m.home_team_id from public.matches m where m.id = 'a6000001-0000-4000-8000-000000000009'),
  null,
  'un puesto sin decidir no se llena: el sistema no sortea'
);

-- ---------------------------------------------------------------------------
-- Permisos
-- ---------------------------------------------------------------------------

select is(
  has_function_privilege('anon', 'public.resolve_bracket(uuid)', 'execute'),
  false,
  'el anónimo no resuelve el cuadro'
);

reset role;
select set_config('request.jwt.claims', '', true);
set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"eeeeeeee-6666-4666-8666-666666666666","role":"authenticated"}',
  true
);

select is(
  public.resolve_bracket('c0000006-0000-4000-8000-000000000006') >= 0,
  true,
  'el dueño puede pedir la resolución a mano'
);

reset role;
select set_config('request.jwt.claims', '', true);

select is(
  (select count(*)::int from pg_trigger t
   where t.tgrelid = 'public.matches'::regclass and t.tgname = 'matches_resolve_bracket'),
  1,
  'el disparador del cuadro está instalado en matches'
);

select * from finish();

rollback;
