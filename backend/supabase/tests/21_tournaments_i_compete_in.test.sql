-- La lista de torneos incluye los que se juegan, no sólo los que se administran.
--
-- Normativo: `docs/SCOPE-V1.md` §10 — el capitán, el vice y el delegado participan del torneo; el
-- panel es una sola lista. Lo que se prueba: el rol real en `my_tournaments`, que la delegación y la
-- jugadora entren en la lista y en el fixture, y que quien no participa no vea nada.
--
-- Las lecturas van con `set local role authenticated` + `request.jwt.claims`: sin eso se consulta
-- como dueño de la base y la RLS no se evalúa.

begin;

select plan(13);

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000','a3000000-0000-4000-8000-000000000001','authenticated','authenticated','duena@example.test','',now(),'{"provider":"email","providers":["email"]}','{"full_name":"Dueña"}',now(),now()),
  ('00000000-0000-0000-0000-000000000000','b3000000-0000-4000-8000-000000000002','authenticated','authenticated','delegado@example.test','',now(),'{"provider":"email","providers":["email"]}','{"full_name":"Delegado"}',now(),now()),
  ('00000000-0000-0000-0000-000000000000','c3000000-0000-4000-8000-000000000003','authenticated','authenticated','capitana@example.test','',now(),'{"provider":"email","providers":["email"]}','{"full_name":"Capitana"}',now(),now()),
  ('00000000-0000-0000-0000-000000000000','e3000000-0000-4000-8000-000000000005','authenticated','authenticated','jugadora@example.test','',now(),'{"provider":"email","providers":["email"]}','{"full_name":"Jugadora"}',now(),now()),
  ('00000000-0000-0000-0000-000000000000','d3000000-0000-4000-8000-000000000004','authenticated','authenticated','ajena@example.test','',now(),'{"provider":"email","providers":["email"]}','{"full_name":"Ajena"}',now(),now());

-- Torneo privado y publicado: no lo ve el público, sí quienes participan.
insert into public.tournaments (id, slug, name, category, format, status, is_public, owner_id)
values ('11111111-2222-4111-8111-111111111113','participacion','Copa de la Participación',
        'mixed','round_robin','published',false,'a3000000-0000-4000-8000-000000000001');

insert into public.teams (id, tournament_id, name, created_by, delegate_id) values
  ('22222222-3333-4222-8222-222222222223','11111111-2222-4111-8111-111111111113','Tiburones','a3000000-0000-4000-8000-000000000001','b3000000-0000-4000-8000-000000000002'),
  ('22222222-3333-4222-8222-222222222224','11111111-2222-4111-8111-111111111113','Delfines','a3000000-0000-4000-8000-000000000001',null);

insert into public.players (id, tournament_id, team_id, first_name, cap_number, is_captain, user_id) values
  ('33333333-4444-4333-8333-333333333334','11111111-2222-4111-8111-111111111113','22222222-3333-4222-8222-222222222223','Capitana',4,true,'c3000000-0000-4000-8000-000000000003'),
  ('33333333-4444-4333-8333-333333333335','11111111-2222-4111-8111-111111111113','22222222-3333-4222-8222-222222222223','Jugadora',5,false,'e3000000-0000-4000-8000-000000000005');

insert into public.matches (id, tournament_id, phase, round, slot, home_team_id, away_team_id)
values ('44444444-5555-4444-8444-444444444445','11111111-2222-4111-8111-111111111113','round_robin',1,1,'22222222-3333-4222-8222-222222222223','22222222-3333-4222-8222-222222222224');

select has_function('app','delegates_in_tournament',array['uuid'],'existe app.delegates_in_tournament');
select has_function('app','competes_in_tournament',array['uuid'],'existe app.competes_in_tournament');

-- ---------------------------------------------------------------------------
-- La delegada: su torneo y su fixture
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"b3000000-0000-4000-8000-000000000002","role":"authenticated"}',true);

select is(
  (select count(*)::int from public.my_tournaments),
  1,
  'la delegada ve el torneo en su lista'
);
select is(
  (select my_role from public.my_tournaments limit 1),
  'delegate',
  'su rol es delegada'
);
select is(
  (select count(*)::int from public.matches),
  1,
  'la delegada ve el fixture de su torneo'
);

-- ---------------------------------------------------------------------------
-- La capitana y la jugadora
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims','{"sub":"c3000000-0000-4000-8000-000000000003","role":"authenticated"}',true);

select is(
  (select my_role from public.my_tournaments limit 1),
  'captain',
  'la capitana ve el torneo como capitana'
);

select set_config('request.jwt.claims','{"sub":"e3000000-0000-4000-8000-000000000005","role":"authenticated"}',true);

select is(
  (select my_role from public.my_tournaments limit 1),
  'player',
  'la jugadora ve el torneo como jugadora'
);
select is(
  (select count(*)::int from public.matches),
  1,
  'la jugadora ve el fixture de su torneo'
);

-- ---------------------------------------------------------------------------
-- Quien no participa no ve nada
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims','{"sub":"d3000000-0000-4000-8000-000000000004","role":"authenticated"}',true);

select is(
  (select count(*)::int from public.my_tournaments),
  0,
  'una cuenta ajena no tiene el torneo en su lista'
);
select is(
  (select count(*)::int from public.matches),
  0,
  'una cuenta ajena no ve el fixture de un torneo privado'
);

-- ---------------------------------------------------------------------------
-- La dueña sigue siendo dueña
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims','{"sub":"a3000000-0000-4000-8000-000000000001","role":"authenticated"}',true);

select is(
  (select my_role from public.my_tournaments limit 1),
  'owner',
  'la organizadora conserva su rol'
);

-- ---------------------------------------------------------------------------
-- Sin sesión, un torneo privado no existe
-- ---------------------------------------------------------------------------
set local role anon;
select set_config('request.jwt.claims','',true);

select is(
  (select count(*)::int from public.tournaments),
  0,
  'el público no ve un torneo privado'
);
select is(
  (select count(*)::int from public.matches),
  0,
  'el público no ve su fixture'
);

select * from finish();
rollback;
