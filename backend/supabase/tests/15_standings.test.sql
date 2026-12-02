-- Tabla de posiciones: public.standings y las reglas de la tabla.
--
-- Normativo: `docs/SCOPE-V1.md` §3 — tabla por grupo, criterios configurables por torneo.
-- Lo que se prueba acá es el **cálculo**: puntos según la configuración, goles, y que solo cuente lo
-- jugado. El orden de desempate se resuelve en el cliente (`rankStandings`), no en la base.

begin;

select plan(17);

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'ffffffff-6666-6666-6666-666666666666',
   'authenticated', 'authenticated', 'tabla@example.test', '', now(),
   '{"provider":"email","providers":["email"]}', '{"full_name":"Dueña"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', '99999999-7777-7777-7777-777777777777',
   'authenticated', 'authenticated', 'ajena-tabla@example.test', '', now(),
   '{"provider":"email","providers":["email"]}', '{"full_name":"Ajena"}', now(), now());

-- Todos contra todos con tres equipos: tres cruces.
insert into public.tournaments (id, slug, name, category, format, status, is_public, owner_id)
values ('a1111111-1111-1111-1111-111111111111', 'tabla-rr', 'Tabla round robin',
        'mixed', 'round_robin', 'published', true,
        'ffffffff-6666-6666-6666-666666666666');

-- Eliminación directa: no tiene tabla.
insert into public.tournaments (id, slug, name, category, format, status, is_public, owner_id)
values ('a2222222-2222-2222-2222-222222222222', 'tabla-elim', 'Tabla eliminación',
        'mixed', 'single_elimination', 'published', true,
        'ffffffff-6666-6666-6666-666666666666');

insert into public.teams (id, tournament_id, name) values
  ('b1111111-1111-1111-1111-111111111111', 'a1111111-1111-1111-1111-111111111111', 'Alfa'),
  ('b1111111-1111-1111-1111-111111111112', 'a1111111-1111-1111-1111-111111111111', 'Bravo'),
  ('b1111111-1111-1111-1111-111111111113', 'a1111111-1111-1111-1111-111111111111', 'Charlie'),
  ('b2222222-2222-2222-2222-222222222221', 'a2222222-2222-2222-2222-222222222222', 'Delta'),
  ('b2222222-2222-2222-2222-222222222222', 'a2222222-2222-2222-2222-222222222222', 'Echo');

-- ---------------------------------------------------------------------------
-- Modelo y configuración
-- ---------------------------------------------------------------------------

select has_view('public', 'standings', 'existe la vista public.standings');

select has_function(
  'public', 'update_standings_rules', array['uuid', 'smallint', 'smallint', 'smallint', 'text[]'],
  'existe update_standings_rules'
);

select is(
  (select prosecdef from pg_proc
   where oid = 'public.update_standings_rules(uuid, smallint, smallint, smallint, text[])'::regprocedure),
  true,
  'update_standings_rules es security definer'
);

select is(
  (select standings_order from public.tournaments
   where id = 'a1111111-1111-1111-1111-111111111111'),
  array['points', 'goal_difference', 'goals_for', 'goals_against', 'head_to_head', 'draw'],
  'un torneo nuevo arranca con los seis criterios en orden'
);

select is(
  (select points_win || '-' || points_draw || '-' || points_loss from public.tournaments
   where id = 'a1111111-1111-1111-1111-111111111111'),
  '3-1-0',
  'el puntaje por defecto es 3–1–0'
);

-- ---------------------------------------------------------------------------
-- Cálculo desde lo jugado
-- ---------------------------------------------------------------------------

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"ffffffff-6666-6666-6666-666666666666","role":"authenticated"}',
  true
);

select is(
  (select public.generate_fixture('a1111111-1111-1111-1111-111111111111')),
  3,
  'tres equipos generan tres cruces'
);

select is(
  (select public.generate_fixture('a2222222-2222-2222-2222-222222222222')),
  1,
  'la eliminación directa tiene su cruce'
);

reset role;

-- Dos cruces jugados: Alfa 2–0 Bravo y Bravo 1–1 Charlie. El tercero queda sin jugar.
insert into public.match_events (match_id, tournament_id, kind, team_id, period, clock_ms)
select m.id, m.tournament_id, 'goal',
       case when g <= 2 then m.home_team_id else m.away_team_id end, 1, g * 60000
from public.matches m
cross join generate_series(1, 2) as g
where m.tournament_id = 'a1111111-1111-1111-1111-111111111111'
  and m.home_team_id = 'b1111111-1111-1111-1111-111111111111'
  and m.away_team_id = 'b1111111-1111-1111-1111-111111111112';

insert into public.match_events (match_id, tournament_id, kind, team_id, period, clock_ms)
select m.id, m.tournament_id, 'goal', side.team_id, 1, side.rn * 60000
from public.matches m
cross join lateral (
  values (m.home_team_id, 1), (m.away_team_id, 2)
) as side(team_id, rn)
where m.tournament_id = 'a1111111-1111-1111-1111-111111111111'
  and m.home_team_id = 'b1111111-1111-1111-1111-111111111112'
  and m.away_team_id = 'b1111111-1111-1111-1111-111111111113';

update public.matches m
   set clock_state = 'finished', finished_at = now()
 where m.tournament_id = 'a1111111-1111-1111-1111-111111111111'
   and m.home_team_id in ('b1111111-1111-1111-1111-111111111111', 'b1111111-1111-1111-1111-111111111112');

select is(
  (select points from public.standings
   where tournament_id = 'a1111111-1111-1111-1111-111111111111'
     and team_id = 'b1111111-1111-1111-1111-111111111111'),
  3,
  'una victoria vale los puntos de victoria'
);

select is(
  (select goal_difference from public.standings
   where tournament_id = 'a1111111-1111-1111-1111-111111111111'
     and team_id = 'b1111111-1111-1111-1111-111111111111'),
  2,
  'la diferencia de goles resta lo recibido'
);

select is(
  (select points from public.standings
   where tournament_id = 'a1111111-1111-1111-1111-111111111111'
     and team_id = 'b1111111-1111-1111-1111-111111111113'),
  1,
  'el empate vale los puntos de empate'
);

select is(
  (select played from public.standings
   where tournament_id = 'a1111111-1111-1111-1111-111111111111'
     and team_id = 'b1111111-1111-1111-1111-111111111113'),
  1,
  'solo cuenta lo terminado'
);

select is(
  (select count(*)::int from public.standings
   where tournament_id = 'a2222222-2222-2222-2222-222222222222'),
  0,
  'la eliminación directa no tiene tabla'
);

-- Cambiar el puntaje mueve la tabla sin volver a cargar resultados.
select is(
  (select public.update_standings_rules(
     'a1111111-1111-1111-1111-111111111111', 2::smallint, 1::smallint, 0::smallint,
     array['points', 'head_to_head', 'goal_difference'])).points_win::int,
  2,
  'el organizador cambia los puntos y el orden de desempate'
);

select is(
  (select points from public.standings
   where tournament_id = 'a1111111-1111-1111-1111-111111111111'
     and team_id = 'b1111111-1111-1111-1111-111111111111'),
  2,
  'la tabla respeta el puntaje configurado'
);

select throws_ok(
  $$ select public.update_standings_rules(
       'a1111111-1111-1111-1111-111111111111', 3::smallint, 1::smallint, 0::smallint,
       array['points', 'points']) $$,
  'KR086',
  'standings_rules_invalid',
  'un criterio repetido se rechaza'
);

select throws_ok(
  $$ select public.update_standings_rules(
       'a1111111-1111-1111-1111-111111111111', 3::smallint, 1::smallint, 0::smallint,
       array['points', 'sorteo_manual']) $$,
  'KR086',
  'standings_rules_invalid',
  'un criterio desconocido se rechaza'
);

select throws_ok(
  $$ select public.update_standings_rules(
       'a1111111-1111-1111-1111-111111111111', 3::smallint, 1::smallint, 0::smallint,
       array['goal_difference']) $$,
  'KR086',
  'standings_rules_invalid',
  'un orden sin puntos se rechaza'
);

select * from finish();
rollback;
