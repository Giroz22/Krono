-- El cuadro personalizado resuelve con el reloj efectivo, no con la fila que quedó vieja.
--
-- Normativo:
--   * docs/SCOPE-V1.md §11 — el cuadro se completa solo cuando el resultado existe; un puesto que los
--     criterios no separan no se inventa.
--   * docs/SCOPE-V1.md §4.0 — el estado del partido se deduce del reloj; la fila guarda la última
--     materialización, pero el reloj efectivo manda.
--
-- Regresión de producción (Copa Galápagos, 5/12): un partido de grupo había pasado el tiempo
-- reglamentario y la ficha ya lo mostraba Finalizado, pero la fila seguía en `running` porque nadie
-- de la mesa lo volvió a tocar. El cuadro no resolvía los clasificados de ese grupo; el otro grupo sí
-- porque su último partido se había cerrado a mano.
--
-- Lo que se prueba acá: los totales, el ranking y la resolución de un lado usan
-- `app.match_effective`; el cuadro se completa sin materializar la fila; y `public.resolve_bracket`
-- materializa el cierre para que la fila, el trigger y el cuadro queden de acuerdo.

begin;

select plan(14);

-- ---------------------------------------------------------------------------
-- Fixtures
-- ---------------------------------------------------------------------------

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'e7000000-0000-4000-8000-000000000001',
   'authenticated', 'authenticated', 'duenio-reloj@example.test', '', now(),
   '{"provider":"email","providers":["email"]}', '{"full_name":"Dueño reloj"}', now(), now());

insert into public.tournaments (
  id, slug, name, category, format, status, is_public, owner_id,
  period_minutes, standings_order
) values (
  'c7000000-0000-4000-8000-000000000001', 'cuadro-reloj', 'Cuadro reloj',
  'mixed', 'custom', 'published', true, 'e7000000-0000-4000-8000-000000000001',
  7, array['points', 'goal_difference', 'goals_for', 'goals_against', 'head_to_head', 'draw']
);

insert into public.teams (id, tournament_id, name) values
  ('b7000001-0000-4000-8000-000000000001', 'c7000000-0000-4000-8000-000000000001', 'Alfa'),
  ('b7000001-0000-4000-8000-000000000002', 'c7000000-0000-4000-8000-000000000001', 'Bravo'),
  ('b7000001-0000-4000-8000-000000000003', 'c7000000-0000-4000-8000-000000000001', 'Charlie'),
  ('b7000001-0000-4000-8000-000000000004', 'c7000000-0000-4000-8000-000000000001', 'Delta');

insert into public.custom_groups (id, tournament_id, title) values
  ('c7000001-0000-4000-8000-000000000001', 'c7000000-0000-4000-8000-000000000001', 'Grupo A');

-- Tres partidos del grupo: dos cerrados a mano y uno que el reloj ya cerró pero la fila no.
insert into public.matches (
  id, tournament_id, phase, round, slot, custom_number, custom_group_id,
  home_team_id, away_team_id, clock_state, period, elapsed_ms, running_since, started_at
) values
  ('a7000001-0000-4000-8000-000000000001', 'c7000000-0000-4000-8000-000000000001',
   'custom', 1, 1, 1, 'c7000001-0000-4000-8000-000000000001',
   'b7000001-0000-4000-8000-000000000001', 'b7000001-0000-4000-8000-000000000002',
   'finished', 1, 840000, null, now() - interval '2 hours'),
  ('a7000001-0000-4000-8000-000000000002', 'c7000000-0000-4000-8000-000000000001',
   'custom', 1, 2, 2, 'c7000001-0000-4000-8000-000000000001',
   'b7000001-0000-4000-8000-000000000003', 'b7000001-0000-4000-8000-000000000004',
   'finished', 1, 840000, null, now() - interval '2 hours'),
  ('a7000001-0000-4000-8000-000000000003', 'c7000000-0000-4000-8000-000000000001',
   'custom', 2, 1, 3, 'c7000001-0000-4000-8000-000000000001',
   'b7000001-0000-4000-8000-000000000001', 'b7000001-0000-4000-8000-000000000003',
   'running', 1, 0, now() - interval '1 hour', now() - interval '1 hour');

-- La semifinal que consume 1.º y 2.º del grupo.
insert into public.matches (
  id, tournament_id, phase, round, slot, custom_number, title,
  home_source_group_id, home_source_group_position,
  away_source_group_id, away_source_group_position
) values
  ('a7000001-0000-4000-8000-000000000004', 'c7000000-0000-4000-8000-000000000001',
   'custom', 3, 1, 4, 'Semifinal',
   'c7000001-0000-4000-8000-000000000001', 1,
   'c7000001-0000-4000-8000-000000000001', 2);

create function pg_temp.goals(p_match uuid, p_team uuid, p_count int)
returns void
language sql
as $$
  insert into public.match_events (match_id, tournament_id, kind, team_id, period, clock_ms)
  select p_match, 'c7000000-0000-4000-8000-000000000001', 'goal', p_team, 1, 60000
  from generate_series(1, p_count);
$$;

select pg_temp.goals('a7000001-0000-4000-8000-000000000001', 'b7000001-0000-4000-8000-000000000001', 3);
select pg_temp.goals('a7000001-0000-4000-8000-000000000002', 'b7000001-0000-4000-8000-000000000003', 1);
select pg_temp.goals('a7000001-0000-4000-8000-000000000003', 'b7000001-0000-4000-8000-000000000001', 2);

-- ---------------------------------------------------------------------------
-- El reloj efectivo cuenta el partido que la fila todavía no materializó
-- ---------------------------------------------------------------------------

select is(
  (select (eff.clock_state)::text from public.matches m
   cross join lateral app.match_effective(m) eff
   where m.id = 'a7000001-0000-4000-8000-000000000003'),
  'finished',
  'el reloj efectivo ya cerró el partido aunque la fila diga running'
);

select is(
  (select m.clock_state::text from public.matches m
   where m.id = 'a7000001-0000-4000-8000-000000000003'),
  'running',
  'la fila sigue en running antes de materializar: es el estado que confundía al cuadro'
);

select is(
  ((app.custom_group_totals(
     'c7000000-0000-4000-8000-000000000001',
     'c7000001-0000-4000-8000-000000000001'
   ) -> 'b7000001-0000-4000-8000-000000000001' ->> 'played')::int),
  2,
  'los totales del grupo cuentan el partido que el reloj cerró'
);

select is(
  (select r.team_id from app.custom_group_ranking(
     'c7000000-0000-4000-8000-000000000001',
     'c7000001-0000-4000-8000-000000000001'
   ) r where r.pos = 1),
  'b7000001-0000-4000-8000-000000000001'::uuid,
  'el primer puesto es Alfa, contando el partido cerrado por el reloj'
);

select is(
  (select r.team_id from app.custom_group_ranking(
     'c7000000-0000-4000-8000-000000000001',
     'c7000001-0000-4000-8000-000000000001'
   ) r where r.pos = 2),
  'b7000001-0000-4000-8000-000000000003'::uuid,
  'el segundo puesto es Charlie, contando el partido cerrado por el reloj'
);

-- ---------------------------------------------------------------------------
-- El cuadro se resuelve sin materializar la fila
-- ---------------------------------------------------------------------------

select is(
  app.resolve_bracket_core('c7000000-0000-4000-8000-000000000001'),
  2,
  'el cuadro completa los dos lados del grupo con el reloj efectivo'
);

select is(
  (select m.home_team_id from public.matches m
   where m.id = 'a7000001-0000-4000-8000-000000000004'),
  'b7000001-0000-4000-8000-000000000001'::uuid,
  'el 1.º del grupo entra en la semifinal sin esperar a que la fila se materialice'
);

select is(
  (select m.away_team_id from public.matches m
   where m.id = 'a7000001-0000-4000-8000-000000000004'),
  'b7000001-0000-4000-8000-000000000003'::uuid,
  'el 2.º del grupo entra en la semifinal sin esperar a que la fila se materialice'
);

select is(
  (select m.clock_state::text from public.matches m
   where m.id = 'a7000001-0000-4000-8000-000000000003'),
  'running',
  'resolver el cuadro no materializa el cierre por sí solo'
);

-- ---------------------------------------------------------------------------
-- La puerta del organizador materializa antes de resolver
-- ---------------------------------------------------------------------------

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"e7000000-0000-4000-8000-000000000001","role":"authenticated"}',
  true
);

select is(
  public.resolve_bracket('c7000000-0000-4000-8000-000000000001'),
  0,
  'la puerta no vuelve a completar lo que ya estaba resuelto'
);

reset role;

select is(
  (select m.clock_state::text from public.matches m
   where m.id = 'a7000001-0000-4000-8000-000000000003'),
  'finished',
  'la puerta materializa el cierre que el reloj ya había determinado'
);

select isnt(
  (select m.finished_at from public.matches m
   where m.id = 'a7000001-0000-4000-8000-000000000003'),
  null,
  'el cierre materializado deja la hora de fin'
);

select is(
  (select m.elapsed_ms from public.matches m
   where m.id = 'a7000001-0000-4000-8000-000000000003'),
  840000::bigint,
  'el cierre materializado sella el tiempo de juego en la capacidad de dos períodos'
);

select is(
  app.settle_tournament_matches('c7000000-0000-4000-8000-000000000001'),
  0,
  'materializar de nuevo no tiene nada que hacer: es idempotente'
);

select * from finish();
