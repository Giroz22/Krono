-- Canchas: public.tournament_courts y la programación en paralelo.
--
-- Normativo:
--   * docs/SCOPE-V1.md §3 — programación automática; un torneo puede tener varias canchas.
--   * RLS: las canchas y los partidos del torneo se ven sin sesión cuando el torneo es público.
--   * Lo ya jugado no se mueve y conserva el nombre de su cancha aunque la cancha se quite.

begin;

select plan(24);

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'cccccccc-3333-3333-3333-333333333333',
   'authenticated', 'authenticated', 'duenia@example.test', '', now(),
   '{"provider":"email","providers":["email"]}', '{"full_name":"Dueña"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'dddddddd-4444-4444-4444-444444444444',
   'authenticated', 'authenticated', 'ajena@example.test', '', now(),
   '{"provider":"email","providers":["email"]}', '{"full_name":"Ajena"}', now(), now());

insert into public.tournaments (id, slug, name, category, format, status, is_public, owner_id, starts_on, ends_on)
values ('44444444-4444-4444-4444-444444444444', 'canchas', 'Torneo con canchas',
        'mixed', 'round_robin', 'published', true,
        'cccccccc-3333-3333-3333-333333333333', '2027-03-14', '2027-03-15');

insert into public.teams (tournament_id, name) values
  ('44444444-4444-4444-4444-444444444444', 'Alfa'),
  ('44444444-4444-4444-4444-444444444444', 'Bravo'),
  ('44444444-4444-4444-4444-444444444444', 'Charlie'),
  ('44444444-4444-4444-4444-444444444444', 'Delta');

-- ---------------------------------------------------------------------------
-- Modelo
-- ---------------------------------------------------------------------------

select has_table('public', 'tournament_courts', 'existe la tabla public.tournament_courts');

select is(
  (select relrowsecurity from pg_class where oid = 'public.tournament_courts'::regclass),
  true,
  'tournament_courts nace con RLS'
);

select has_column('public', 'matches', 'court_id', 'el partido guarda su cancha');

select is(
  (select prosecdef from pg_proc
   where oid = 'public.set_tournament_courts(uuid, jsonb)'::regprocedure),
  true,
  'set_tournament_courts es security definer'
);

-- ---------------------------------------------------------------------------
-- Programación: primero sin canchas declaradas, después con dos
-- ---------------------------------------------------------------------------

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"cccccccc-3333-3333-3333-333333333333","role":"authenticated"}',
  true
);

select is(
  (select public.generate_fixture('44444444-4444-4444-4444-444444444444')),
  6,
  'cuatro equipos generan seis cruces'
);

-- Dos días de 09:00 a 12:00 y hueco de 38 minutos (2×15 + 3 + 5): cuatro huecos por día.
select is(
  (select public.set_tournament_days(
     '44444444-4444-4444-4444-444444444444',
     '[{"day":"2027-03-14","starts_at":"09:00","ends_at":"12:00"},
       {"day":"2027-03-15","starts_at":"09:00","ends_at":"12:00"}]'::jsonb)),
  6,
  'sin canchas declaradas los seis cruces entran igual'
);

select is(
  (select count(*)::int from public.matches m
   where m.tournament_id = '44444444-4444-4444-4444-444444444444'
     and m.scheduled_at is not null and m.court_id is null),
  6,
  'sin canchas el partido queda programado y sin cancha'
);

select is(
  (select public.set_tournament_courts(
     '44444444-4444-4444-4444-444444444444',
     '["Piscina 1","Piscina 2"]'::jsonb)),
  6,
  'con dos canchas los seis cruces siguen entrando'
);

select is(
  (select count(*)::int from public.matches m
   where m.tournament_id = '44444444-4444-4444-4444-444444444444'
     and m.scheduled_at is not null and m.court_id is null),
  0,
  'con canchas declaradas ningún partido queda sin cancha'
);

select ok(
  exists (
    select 1
    from public.matches m
    join public.matches other
      on other.tournament_id = m.tournament_id
     and other.scheduled_at = m.scheduled_at
     and other.court_id <> m.court_id
    where m.tournament_id = '44444444-4444-4444-4444-444444444444'
  ),
  'dos canchas programan dos cruces a la misma hora'
);

select is(
  (select count(*)::int from (
     select m.scheduled_at, side.team_id
     from public.matches m
     cross join lateral unnest(array[m.home_team_id, m.away_team_id]) as side(team_id)
     where m.tournament_id = '44444444-4444-4444-4444-444444444444'
       and m.scheduled_at is not null
     group by 1, 2
     having count(*) > 1
   ) duplicated),
  0,
  'ningún equipo juega dos veces a la misma hora'
);

-- ---------------------------------------------------------------------------
-- Quitar una cancha: se desactiva, no se borra, y lo jugado conserva el nombre
-- ---------------------------------------------------------------------------

-- Un partido ya jugado, en la cancha que después se quita.
reset role;
update public.matches m
   set clock_state = 'finished',
       finished_at = now(),
       court_id = (select c.id from public.tournament_courts c
                   where c.tournament_id = m.tournament_id and c.name = 'Piscina 1')
 where m.id = (
   select inner_match.id from public.matches inner_match
   where inner_match.tournament_id = '44444444-4444-4444-4444-444444444444'
   order by inner_match.phase, inner_match.round, inner_match.slot
   limit 1
 );

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"cccccccc-3333-3333-3333-333333333333","role":"authenticated"}',
  true
);

select is(
  (select public.set_tournament_courts(
     '44444444-4444-4444-4444-444444444444',
     '["Piscina 2"]'::jsonb)),
  5,
  'quitar una cancha reprograma solo los cruces pendientes'
);

select is(
  (select count(*)::int from public.tournament_courts c
   where c.tournament_id = '44444444-4444-4444-4444-444444444444' and not c.is_active),
  1,
  'la cancha quitada queda inactiva, no se borra'
);

select is(
  (select c.name from public.matches m
   join public.tournament_courts c on c.id = m.court_id
   where m.tournament_id = '44444444-4444-4444-4444-444444444444'
     and m.clock_state = 'finished'),
  'Piscina 1',
  'el partido jugado conserva el nombre de su cancha'
);

select is(
  (select count(*)::int from public.matches m
   where m.tournament_id = '44444444-4444-4444-4444-444444444444'
     and m.clock_state = 'idle'
     and m.court_id is distinct from (
       select c.id from public.tournament_courts c
       where c.tournament_id = '44444444-4444-4444-4444-444444444444' and c.is_active
     )),
  0,
  'los pendientes quedan todos en la cancha activa'
);

select throws_ok(
  $$ select public.set_tournament_courts(
       '44444444-4444-4444-4444-444444444444',
       ('["' || repeat('x', 61) || '"]')::jsonb) $$,
  'KR085',
  'court_name_invalid',
  'un nombre de cancha demasiado largo se rechaza'
);

-- Otra cuenta no puede tocar las canchas.
select set_config(
  'request.jwt.claims',
  '{"sub":"dddddddd-4444-4444-4444-444444444444","role":"authenticated"}',
  true
);

select throws_ok(
  $$ select public.set_tournament_courts(
       '44444444-4444-4444-4444-444444444444', '["Piscina 9"]'::jsonb) $$,
  'KR013',
  'tournament_not_editable: 44444444-4444-4444-4444-444444444444',
  'quien no administra el torneo no edita canchas'
);

-- Sin canchas declaradas vuelve al comportamiento anterior: una sola grilla sin nombre.
select set_config(
  'request.jwt.claims',
  '{"sub":"cccccccc-3333-3333-3333-333333333333","role":"authenticated"}',
  true
);

select is(
  (select public.set_tournament_courts('44444444-4444-4444-4444-444444444444', '[]'::jsonb)),
  5,
  'sin canchas activas los pendientes se programan igual'
);

select is(
  (select count(*)::int from public.matches m
   where m.tournament_id = '44444444-4444-4444-4444-444444444444'
     and m.clock_state = 'idle' and m.court_id is not null),
  0,
  'sin canchas activas ningún pendiente queda con cancha'
);

-- ---------------------------------------------------------------------------
-- Los días de un torneo no se usan para programar otro
-- ---------------------------------------------------------------------------

insert into public.tournaments (id, slug, name, category, format, status, is_public, owner_id, starts_on, ends_on)
values ('55555555-5555-5555-5555-555555555555', 'sin-fechas', 'Torneo sin días',
        'mixed', 'round_robin', 'published', true,
        'cccccccc-3333-3333-3333-333333333333', '2027-06-01', '2027-06-01');

insert into public.teams (tournament_id, name) values
  ('55555555-5555-5555-5555-555555555555', 'Uno'),
  ('55555555-5555-5555-5555-555555555555', 'Dos');

select is(
  (select public.generate_fixture('55555555-5555-5555-5555-555555555555')),
  1,
  'el torneo sin días tiene su cruce'
);

select is(
  (select public.schedule_matches('55555555-5555-5555-5555-555555555555')),
  0,
  'sin días propios no se programa nada'
);

select is(
  (select count(*)::int from public.matches m
   where m.tournament_id = '55555555-5555-5555-5555-555555555555'
     and m.scheduled_at is not null),
  0,
  'los días de otro torneo no se usan para programar'
);

-- ---------------------------------------------------------------------------
-- Lectura pública
-- ---------------------------------------------------------------------------

select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;

select is(
  (select count(*)::int from public.tournament_courts c
   where c.tournament_id = '44444444-4444-4444-4444-444444444444'),
  2,
  'sin sesión se ven las canchas de un torneo público'
);

select is(
  (select v.court_name from public.match_overview v
   where v.tournament_id = '44444444-4444-4444-4444-444444444444'
     and v.clock_state = 'finished'),
  'Piscina 1',
  'sin sesión el partido jugado muestra su cancha'
);

select * from finish();
rollback;
