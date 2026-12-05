-- Fixture personalizado: el cuarto formato de torneo se arma a mano.
--
-- Normativo:
--   * docs/SCOPE-V1.md §11 — el cuadro personalizado lo dibuja quien organiza, con cruces que son
--     partidos reales (fase `custom`) y comparten mesa, reloj, programación y tabla. En ese formato
--     `generate_fixture` rechaza con KR043.
--   * docs/SCOPE-V1.md §11 — invariantes en la base: equipos y cancha del torneo, sin equipos contra
--     sí mismos, sin equipo en dos partidos a la misma hora, sin cancha pisada, y nada se edita ni
--     se borra si hay resultado o el reloj no está en `idle` (KR051).
--   * docs/ARCHITECTURE.md § Autorización — la RLS de `matches` no cambia: lee quien administra y,
--     si el torneo es público y está publicado, cualquiera. La escritura va solo por RPC.
--
-- Lo que se prueba acá, además del contrato: la tabla de posiciones cuenta un cruce personalizado en
-- una sola tabla, sin grupo (`group_name is null`), sin vista ni tabla nueva.

begin;

select plan(50);

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'dddddddd-1111-1111-1111-111111111111',
   'authenticated', 'authenticated', 'duenio-personalizado@example.test', '', now(),
   '{"provider":"email","providers":["email"]}', '{"full_name":"Dueño"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'dddddddd-2222-2222-2222-222222222222',
   'authenticated', 'authenticated', 'ajeno-personalizado@example.test', '', now(),
   '{"provider":"email","providers":["email"]}', '{"full_name":"Ajeno"}', now(), now());

-- Cuatro torneos: el personalizado público, uno personalizado en borrador y privado (para la RLS),
-- uno round robin (para KR044 y KR045) y uno personalizado de otra persona (para KR013).
insert into public.tournaments (id, slug, name, category, format, status, is_public, owner_id) values
  ('a1111111-1111-1111-1111-111111111111', 'personalizado', 'Personalizado',
   'mixed', 'custom', 'published', true, 'dddddddd-1111-1111-1111-111111111111'),
  ('a2222222-2222-2222-2222-222222222222', 'personalizado-borrador', 'Personalizado en borrador',
   'mixed', 'custom', 'draft', false, 'dddddddd-1111-1111-1111-111111111111'),
  ('a3333333-3333-3333-3333-333333333333', 'automatico', 'Automático',
   'mixed', 'round_robin', 'published', true, 'dddddddd-1111-1111-1111-111111111111'),
  ('a4444444-4444-4444-4444-444444444444', 'personalizado-ajeno', 'Personalizado ajeno',
   'mixed', 'custom', 'published', true, 'dddddddd-2222-2222-2222-222222222222');

insert into public.teams (id, tournament_id, name) values
  ('b1111111-1111-1111-1111-111111111111', 'a1111111-1111-1111-1111-111111111111', 'Alfa'),
  ('b1111111-1111-1111-1111-111111111112', 'a1111111-1111-1111-1111-111111111111', 'Bravo'),
  ('b1111111-1111-1111-1111-111111111113', 'a1111111-1111-1111-1111-111111111111', 'Charlie'),
  ('b1111111-1111-1111-1111-111111111114', 'a1111111-1111-1111-1111-111111111111', 'Delta'),
  ('b1111111-1111-1111-1111-111111111115', 'a1111111-1111-1111-1111-111111111111', 'Echo'),
  ('b1111111-1111-1111-1111-111111111116', 'a1111111-1111-1111-1111-111111111111', 'Foxtrot'),
  ('b2222222-2222-2222-2222-222222222221', 'a2222222-2222-2222-2222-222222222222', 'Kilo'),
  ('b2222222-2222-2222-2222-222222222222', 'a2222222-2222-2222-2222-222222222222', 'Lima'),
  ('b3333333-3333-3333-3333-333333333331', 'a3333333-3333-3333-3333-333333333333', 'Golf'),
  ('b3333333-3333-3333-3333-333333333332', 'a3333333-3333-3333-3333-333333333333', 'Hotel'),
  ('b4444444-4444-4444-4444-444444444441', 'a4444444-4444-4444-4444-444444444444', 'India'),
  ('b4444444-4444-4444-4444-444444444442', 'a4444444-4444-4444-4444-444444444444', 'Juliet');

-- Dos canchas activas y una inactiva en el torneo personalizado.
insert into public.tournament_courts (id, tournament_id, name, position, is_active) values
  ('c1111111-1111-1111-1111-111111111111', 'a1111111-1111-1111-1111-111111111111', 'Piscina 1', 1, true),
  ('c1111111-1111-1111-1111-111111111112', 'a1111111-1111-1111-1111-111111111111', 'Piscina 2', 2, true),
  ('c1111111-1111-1111-1111-111111111113', 'a1111111-1111-1111-1111-111111111111', 'Piscina 3', 3, false),
  ('c3333333-3333-3333-3333-333333333331', 'a3333333-3333-3333-3333-333333333333', 'Piscina 9', 1, true);

-- ---------------------------------------------------------------------------
-- Modelo
-- ---------------------------------------------------------------------------

select is(
  (select count(*)::int
   from pg_enum e
   join pg_type t on t.oid = e.enumtypid
   join pg_namespace n on n.oid = t.typnamespace
   where n.nspname = 'public' and t.typname = 'tournament_format' and e.enumlabel = 'custom'),
  1,
  'tournament_format acepta custom'
);

select is(
  (select count(*)::int
   from pg_enum e
   join pg_type t on t.oid = e.enumtypid
   join pg_namespace n on n.oid = t.typnamespace
   where n.nspname = 'public' and t.typname = 'match_phase' and e.enumlabel = 'custom'),
  1,
  'match_phase acepta custom'
);

select has_column('public', 'matches', 'title', 'matches tiene el nombre opcional del nodo');

select has_function(
  'public', 'create_custom_match',
  array['uuid', 'smallint', 'uuid', 'uuid', 'text', 'uuid', 'timestamp without time zone',
        'uuid', 'uuid', 'uuid', 'uuid', 'smallint', 'uuid', 'smallint',
        'match_source_outcome', 'match_source_outcome', 'match_side'],
  'existe create_custom_match'
);

select has_function(
  'public', 'update_custom_match',
  array['uuid', 'smallint', 'uuid', 'uuid', 'text', 'uuid', 'timestamp without time zone',
        'uuid', 'uuid', 'uuid', 'uuid', 'smallint', 'uuid', 'smallint',
        'match_source_outcome', 'match_source_outcome', 'match_side'],
  'existe update_custom_match'
);

select has_function('public', 'delete_custom_match', array['uuid'], 'existe delete_custom_match');

select is(
  (select prosecdef from pg_proc
   where oid = 'public.create_custom_match(uuid, smallint, uuid, uuid, text, uuid, timestamp, uuid, uuid, uuid, uuid, smallint, uuid, smallint, public.match_source_outcome, public.match_source_outcome, public.match_side)'::regprocedure),
  true,
  'create_custom_match es security definer'
);

select is(
  (select prosecdef from pg_proc
   where oid = 'public.update_custom_match(uuid, smallint, uuid, uuid, text, uuid, timestamp, uuid, uuid, uuid, uuid, smallint, uuid, smallint, public.match_source_outcome, public.match_source_outcome, public.match_side)'::regprocedure),
  true,
  'update_custom_match es security definer'
);

select is(
  (select prosecdef from pg_proc
   where oid = 'public.delete_custom_match(uuid)'::regprocedure),
  true,
  'delete_custom_match es security definer'
);

-- ---------------------------------------------------------------------------
-- El formato personalizado no se genera
-- ---------------------------------------------------------------------------

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"dddddddd-1111-1111-1111-111111111111","role":"authenticated"}',
  true
);

select throws_ok(
  $$ select public.generate_fixture('a1111111-1111-1111-1111-111111111111') $$,
  'KR043',
  'fixture_custom_manual: a1111111-1111-1111-1111-111111111111',
  'un torneo personalizado no genera fixture: el cuadro se arma a mano'
);

select is(
  (select count(*)::int from public.matches
   where tournament_id = 'a1111111-1111-1111-1111-111111111111'),
  0,
  'el rechazo no deja partidos a medio generar'
);

-- ---------------------------------------------------------------------------
-- Alta de cruces
-- ---------------------------------------------------------------------------

select ok(
  (select public.create_custom_match(
     'a1111111-1111-1111-1111-111111111111', 1::smallint,
     'b1111111-1111-1111-1111-111111111111', 'b1111111-1111-1111-1111-111111111112',
     '  Semifinal  ', 'c1111111-1111-1111-1111-111111111111', '2027-03-14 09:00'
   )) is not null,
  'crear un cruce personalizado devuelve el id'
);

select ok(
  (select m.home_team_id = 'b1111111-1111-1111-1111-111111111111'
      and m.away_team_id = 'b1111111-1111-1111-1111-111111111112'
   from public.matches m
   where m.tournament_id = 'a1111111-1111-1111-1111-111111111111'
     and m.phase = 'custom' and m.round = 1 and m.slot = 1),
  'guarda los dos equipos del cruce'
);

select is(
  (select m.title from public.matches m
   where m.tournament_id = 'a1111111-1111-1111-1111-111111111111'
     and m.phase = 'custom' and m.round = 1 and m.slot = 1),
  'Semifinal',
  'guarda el nombre del nodo recortado'
);

select is(
  (select c.name || ' · ' || m.scheduled_at::text
   from public.matches m
   join public.tournament_courts c on c.id = m.court_id
   where m.tournament_id = 'a1111111-1111-1111-1111-111111111111'
     and m.phase = 'custom' and m.round = 1 and m.slot = 1),
  'Piscina 1 · 2027-03-14 09:00:00',
  'guarda cancha y horario'
);

select is(
  (select m.position_x::text || ',' || m.position_y::text
   from public.matches m
   where m.tournament_id = 'a1111111-1111-1111-1111-111111111111'
     and m.phase = 'custom' and m.round = 1 and m.slot = 1),
  '40,40',
  'el nodo nace en la columna de su fecha y en la fila de su casilla'
);

-- Segundo cruce de la misma fecha, otra cancha y otros equipos.
select public.create_custom_match(
  'a1111111-1111-1111-1111-111111111111', 1::smallint,
  'b1111111-1111-1111-1111-111111111113', 'b1111111-1111-1111-1111-111111111114',
  null, 'c1111111-1111-1111-1111-111111111112', '2027-03-14 09:00'
);

select is(
  (select m.slot from public.matches m
   where m.tournament_id = 'a1111111-1111-1111-1111-111111111111'
     and m.phase = 'custom' and m.round = 1
     and m.home_team_id = 'b1111111-1111-1111-1111-111111111113'),
  2::smallint,
  'el slot se asigna solo: el segundo cruce de la fecha va a la casilla 2'
);

select is(
  (select m.position_x::text || ',' || m.position_y::text
   from public.matches m
   where m.tournament_id = 'a1111111-1111-1111-1111-111111111111'
     and m.phase = 'custom' and m.round = 1
     and m.home_team_id = 'b1111111-1111-1111-1111-111111111113'),
  '40,164',
  'el segundo nodo de la fecha baja una fila'
);

-- Tercer cruce, en la fecha 2: otra columna.
select public.create_custom_match(
  'a1111111-1111-1111-1111-111111111111', 2::smallint,
  'b1111111-1111-1111-1111-111111111111', 'b1111111-1111-1111-1111-111111111113',
  null, 'c1111111-1111-1111-1111-111111111111', '2027-03-14 10:00'
);

select is(
  (select m.slot from public.matches m
   where m.tournament_id = 'a1111111-1111-1111-1111-111111111111'
     and m.phase = 'custom' and m.round = 2),
  1::smallint,
  'cada fecha arranca su propia numeración de casillas'
);

select is(
  (select m.position_x::text || ',' || m.position_y::text
   from public.matches m
   where m.tournament_id = 'a1111111-1111-1111-1111-111111111111'
     and m.phase = 'custom' and m.round = 2),
  '320,40',
  'la fecha 2 dibuja su columna a la derecha'
);

-- Cuarto cruce, sin cancha ni horario: queda pendiente de programar. El nombre en blanco es nulo.
select public.create_custom_match(
  'a1111111-1111-1111-1111-111111111111', 1::smallint,
  'b1111111-1111-1111-1111-111111111115', 'b1111111-1111-1111-1111-111111111116',
  '   '
);

select is(
  (select m.title from public.matches m
   where m.tournament_id = 'a1111111-1111-1111-1111-111111111111'
     and m.phase = 'custom' and m.round = 1 and m.slot = 3),
  null::text,
  'un nombre en blanco se guarda como sin nombre'
);

-- ---------------------------------------------------------------------------
-- Rechazos del alta
-- ---------------------------------------------------------------------------

reset role;
select set_config('request.jwt.claims', '', true);
set local role authenticated;

select throws_ok(
  $$ select public.create_custom_match(
       'a1111111-1111-1111-1111-111111111111', 1::smallint,
       'b1111111-1111-1111-1111-111111111111', 'b1111111-1111-1111-1111-111111111112') $$,
  'KR012',
  'not_authenticated',
  'sin sesión no se arma el cuadro'
);

reset role;
select set_config('request.jwt.claims', '', true);
set local role anon;

select throws_ok(
  $$ select public.create_custom_match(
       'a1111111-1111-1111-1111-111111111111', 1::smallint,
       'b1111111-1111-1111-1111-111111111111', 'b1111111-1111-1111-1111-111111111112') $$,
  '42501',
  null,
  'anon no puede armar el cuadro: la RPC no está abierta'
);

reset role;
select set_config('request.jwt.claims', '', true);
set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"dddddddd-1111-1111-1111-111111111111","role":"authenticated"}',
  true
);

select throws_ok(
  $$ select public.create_custom_match(
       'a4444444-4444-4444-4444-444444444444', 1::smallint,
       'b4444444-4444-4444-4444-444444444441', 'b4444444-4444-4444-4444-444444444442') $$,
  'KR013',
  'tournament_not_editable: a4444444-4444-4444-4444-444444444444',
  'quien no administra el torneo no arma su cuadro'
);

select throws_ok(
  $$ select public.create_custom_match(
       'a3333333-3333-3333-3333-333333333333', 1::smallint,
       'b3333333-3333-3333-3333-333333333331', 'b3333333-3333-3333-3333-333333333332') $$,
  'KR044',
  'fixture_not_custom: a3333333-3333-3333-3333-333333333333',
  'un torneo de formato automático no admite cruces a mano'
);

select throws_ok(
  $$ select public.create_custom_match(
       'a1111111-1111-1111-1111-111111111111', 0::smallint,
       'b1111111-1111-1111-1111-111111111115', 'b1111111-1111-1111-1111-111111111116') $$,
  'KR046',
  'round_invalid',
  'la fecha 0 no existe'
);

select throws_ok(
  $$ select public.create_custom_match(
       'a1111111-1111-1111-1111-111111111111', 100::smallint,
       'b1111111-1111-1111-1111-111111111115', 'b1111111-1111-1111-1111-111111111116') $$,
  'KR046',
  'round_invalid',
  'la fecha 100 excede el máximo'
);

select throws_ok(
  $$ select public.create_custom_match(
       'a1111111-1111-1111-1111-111111111111', 1::smallint,
       'b1111111-1111-1111-1111-111111111111', 'b1111111-1111-1111-1111-111111111111') $$,
  'KR053',
  'same_team',
  'un equipo no se enfrenta a sí mismo'
);

select throws_ok(
  $$ select public.create_custom_match(
       'a1111111-1111-1111-1111-111111111111', 1::smallint,
       'b1111111-1111-1111-1111-111111111111', 'b3333333-3333-3333-3333-333333333331') $$,
  'KR057',
  'team_not_in_tournament',
  'los dos equipos tienen que ser del torneo'
);

select throws_ok(
  $$ select public.create_custom_match(
       'a1111111-1111-1111-1111-111111111111', 1::smallint,
       'b1111111-1111-1111-1111-111111111115', 'b1111111-1111-1111-1111-111111111116',
       null, 'c3333333-3333-3333-3333-333333333331') $$,
  'KR058',
  'court_not_in_tournament',
  'la cancha tiene que ser del torneo'
);

select throws_ok(
  $$ select public.create_custom_match(
       'a1111111-1111-1111-1111-111111111111', 1::smallint,
       'b1111111-1111-1111-1111-111111111115', 'b1111111-1111-1111-1111-111111111116',
       null, 'c1111111-1111-1111-1111-111111111113') $$,
  'KR058',
  'court_not_in_tournament',
  'una cancha inactiva no recibe cruces nuevos'
);

select throws_ok(
  $$ select public.create_custom_match(
       'a1111111-1111-1111-1111-111111111111', 1::smallint,
       'b1111111-1111-1111-1111-111111111115', 'b1111111-1111-1111-1111-111111111116',
       repeat('x', 61)) $$,
  'KR047',
  'match_title_invalid',
  'un nombre de más de 60 caracteres se rechaza'
);

select throws_ok(
  $$ select public.create_custom_match(
       'a1111111-1111-1111-1111-111111111111', 1::smallint,
       'b1111111-1111-1111-1111-111111111111', 'b1111111-1111-1111-1111-111111111115',
       null, null, '2027-03-14 09:00') $$,
  'KR052',
  'team_schedule_conflict',
  'un equipo no juega dos partidos a la misma hora'
);

select throws_ok(
  $$ select public.create_custom_match(
       'a1111111-1111-1111-1111-111111111111', 1::smallint,
       'b1111111-1111-1111-1111-111111111115', 'b1111111-1111-1111-1111-111111111116',
       null, 'c1111111-1111-1111-1111-111111111111', '2027-03-14 09:00') $$,
  'KR059',
  'court_schedule_conflict',
  'una cancha no se pisa a la misma hora'
);

select is(
  (select count(*)::int from public.matches
   where tournament_id = 'a1111111-1111-1111-1111-111111111111'),
  4,
  'los rechazos no dejan cruces a medio crear'
);

-- ---------------------------------------------------------------------------
-- Edición
-- ---------------------------------------------------------------------------

-- El cuarto cruce (fecha 1, casilla 3) cambia equipos, nombre, cancha y horario sin cambiar de fecha.
select public.update_custom_match(
  (select m.id from public.matches m
   where m.tournament_id = 'a1111111-1111-1111-1111-111111111111'
     and m.phase = 'custom' and m.round = 1 and m.slot = 3),
  1::smallint,
  'b1111111-1111-1111-1111-111111111112', 'b1111111-1111-1111-1111-111111111114',
  ' Repechaje ', 'c1111111-1111-1111-1111-111111111112', '2027-03-15 09:00'
);

select ok(
  (select m.home_team_id = 'b1111111-1111-1111-1111-111111111112'
      and m.away_team_id = 'b1111111-1111-1111-1111-111111111114'
   from public.matches m
   where m.tournament_id = 'a1111111-1111-1111-1111-111111111111'
     and m.phase = 'custom' and m.round = 1 and m.slot = 3),
  'editar cambia los equipos del cruce'
);

select is(
  (select m.title || ' · ' || c.name || ' · ' || m.scheduled_at::text
   from public.matches m
   join public.tournament_courts c on c.id = m.court_id
   where m.tournament_id = 'a1111111-1111-1111-1111-111111111111'
     and m.phase = 'custom' and m.round = 1 and m.slot = 3),
  'Repechaje · Piscina 2 · 2027-03-15 09:00:00',
  'editar cambia nombre, cancha y horario'
);

select is(
  (select m.slot from public.matches m
   where m.tournament_id = 'a1111111-1111-1111-1111-111111111111'
     and m.phase = 'custom' and m.round = 1
     and m.home_team_id = 'b1111111-1111-1111-1111-111111111112'),
  3::smallint,
  'sin cambiar la fecha, el orden dentro de la fecha se conserva'
);

-- El mismo cruce pasa a la fecha 3: se va al final de la fecha nueva.
select public.update_custom_match(
  (select m.id from public.matches m
   where m.tournament_id = 'a1111111-1111-1111-1111-111111111111'
     and m.phase = 'custom' and m.round = 1 and m.slot = 3),
  3::smallint,
  'b1111111-1111-1111-1111-111111111112', 'b1111111-1111-1111-1111-111111111114',
  'Repechaje', 'c1111111-1111-1111-1111-111111111112', '2027-03-15 09:00'
);

select is(
  (select m.round::text || '|' || m.slot::text from public.matches m
   where m.tournament_id = 'a1111111-1111-1111-1111-111111111111'
     and m.phase = 'custom'
     and m.home_team_id = 'b1111111-1111-1111-1111-111111111112'
     and m.away_team_id = 'b1111111-1111-1111-1111-111111111114'),
  '3|1',
  'al cambiar la fecha, el cruce va a la última casilla de la fecha nueva'
);

select is(
  (select m.position_x::text || ',' || m.position_y::text from public.matches m
   where m.tournament_id = 'a1111111-1111-1111-1111-111111111111'
     and m.phase = 'custom' and m.round = 3 and m.slot = 1),
  '40,288',
  'editar no mueve el nodo: la posición del canva se cambia arrastrando'
);

-- ---------------------------------------------------------------------------
-- Borrado
-- ---------------------------------------------------------------------------

select public.delete_custom_match(
  (select m.id from public.matches m
   where m.tournament_id = 'a1111111-1111-1111-1111-111111111111'
     and m.phase = 'custom' and m.round = 1 and m.slot = 2)
);

select is(
  (select count(*)::int from public.matches
   where tournament_id = 'a1111111-1111-1111-1111-111111111111'),
  3,
  'borrar quita el cruce del cuadro'
);

-- Un cruce generado por el formato automático no se toca por esta puerta.
reset role;
select public.generate_fixture('a3333333-3333-3333-3333-333333333333');
set local role authenticated;

select throws_ok(
  $$ select public.delete_custom_match(
       (select m.id from public.matches m
        where m.tournament_id = 'a3333333-3333-3333-3333-333333333333' limit 1)) $$,
  'KR045',
  null,
  'un cruce del fixture automático no es un cruce personalizado'
);

-- ---------------------------------------------------------------------------
-- Lo jugado no se edita ni se borra
-- ---------------------------------------------------------------------------

-- El primer cruce se juega: tres goles de Alfa y el reloj terminado.
reset role;
insert into public.match_events (match_id, tournament_id, kind, team_id, period, clock_ms)
select m.id, m.tournament_id, 'goal', m.home_team_id, 1, g * 60000
from public.matches m
cross join generate_series(1, 3) as g
where m.tournament_id = 'a1111111-1111-1111-1111-111111111111'
  and m.phase = 'custom' and m.round = 1 and m.slot = 1;

update public.matches m
   set home_score = 3, away_score = 0, clock_state = 'finished', finished_at = now()
 where m.tournament_id = 'a1111111-1111-1111-1111-111111111111'
   and m.phase = 'custom' and m.round = 1 and m.slot = 1;

set local role authenticated;

select throws_ok(
  $$ select public.update_custom_match(
       (select m.id from public.matches m
        where m.tournament_id = 'a1111111-1111-1111-1111-111111111111'
          and m.phase = 'custom' and m.round = 1 and m.slot = 1),
       1::smallint,
       'b1111111-1111-1111-1111-111111111111', 'b1111111-1111-1111-1111-111111111112') $$,
  'KR051',
  'match_locked',
  'un cruce con resultado no se edita'
);

select throws_ok(
  $$ select public.delete_custom_match(
       (select m.id from public.matches m
        where m.tournament_id = 'a1111111-1111-1111-1111-111111111111'
          and m.phase = 'custom' and m.round = 1 and m.slot = 1)) $$,
  'KR051',
  'match_locked',
  'un cruce con resultado no se borra'
);

-- ---------------------------------------------------------------------------
-- RLS: el mapa personalizado se lee como cualquier otro
-- ---------------------------------------------------------------------------

reset role;

select public.create_custom_match(
  'a2222222-2222-2222-2222-222222222222', 1::smallint,
  'b2222222-2222-2222-2222-222222222221', 'b2222222-2222-2222-2222-222222222222'
);

select is(
  (select count(*)::int from public.matches
   where tournament_id = 'a2222222-2222-2222-2222-222222222222'),
  1,
  'el torneo en borrador tiene su cruce'
);

select set_config('request.jwt.claims', '', true);
set local role anon;

select ok(
  (select count(*) from public.matches
   where tournament_id = 'a1111111-1111-1111-1111-111111111111') > 0,
  'los cruces de un torneo publicado y público se ven sin sesión'
);

select is(
  (select count(*)::int from public.matches
   where tournament_id = 'a2222222-2222-2222-2222-222222222222'),
  0,
  'los cruces de un torneo en borrador no se ven sin sesión'
);

reset role;
select set_config('request.jwt.claims', '', true);

-- ---------------------------------------------------------------------------
-- Tabla de posiciones: una sola tabla, sin grupo
-- ---------------------------------------------------------------------------

select is(
  (select points from public.standings
   where tournament_id = 'a1111111-1111-1111-1111-111111111111'
     and team_id = 'b1111111-1111-1111-1111-111111111111'),
  3,
  'un cruce personalizado terminado entra en la tabla y suma sus puntos'
);

select ok(
  (select group_name is null from public.standings
   where tournament_id = 'a1111111-1111-1111-1111-111111111111'
     and team_id = 'b1111111-1111-1111-1111-111111111111'),
  'la fase personalizada no tiene grupo: una sola tabla'
);

select is(
  (select count(*)::int from public.standings
   where tournament_id = 'a1111111-1111-1111-1111-111111111111'
     and group_name is null),
  4,
  'la tabla personalizada reúne a los equipos del cuadro en una sola lista'
);

select * from finish();

rollback;
