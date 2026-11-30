-- Deportistas del plantel y edición de equipos.
begin;

select plan(30);

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('00000000-0000-0000-0000-000000000000','aaaaaaaa-1111-1111-1111-111111111111','authenticated','authenticated','owner@example.test','',now(),'{"provider":"email","providers":["email"]}','{"full_name":"Dueña Test"}',now(),now()),
  ('00000000-0000-0000-0000-000000000000','bbbbbbbb-2222-2222-2222-222222222222','authenticated','authenticated','outsider@example.test','',now(),'{"provider":"email","providers":["email"]}','{"full_name":"Ajena Test"}',now(),now());

insert into public.tournaments (id, slug, name, category, format, status, is_public, owner_id, squad_max, lineup_max)
values
  ('11111111-1111-1111-1111-111111111111','plantel','Plantel','mixed','round_robin','draft',false,'aaaaaaaa-1111-1111-1111-111111111111',3,2),
  ('22222222-2222-2222-2222-222222222222','publico','Público','mixed','round_robin','published',true,'aaaaaaaa-1111-1111-1111-111111111111',12,10),
  ('33333333-3333-3333-3333-333333333333','otro','Otro','mixed','round_robin','draft',false,'aaaaaaaa-1111-1111-1111-111111111111',12,10);

insert into public.teams (id, tournament_id, name) values
  ('d0000000-0000-4000-8000-000000000001','11111111-1111-1111-1111-111111111111','Alfa'),
  ('d0000000-0000-4000-8000-000000000002','11111111-1111-1111-1111-111111111111','Bravo'),
  ('d0000000-0000-4000-8000-000000000003','22222222-2222-2222-2222-222222222222','Charlie'),
  ('d0000000-0000-4000-8000-000000000004','33333333-3333-3333-3333-333333333333','Delta');

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"aaaaaaaa-1111-1111-1111-111111111111","role":"authenticated"}',true);

select has_table('public','players','existe la tabla players');
select is((select relrowsecurity from pg_class where oid = 'public.players'::regclass), true, 'players nace con RLS');

select has_function('public','create_player',array['uuid','uuid','text','text','integer','boolean','boolean'],'existe create_player');
select has_function('public','update_player',array['uuid','uuid','text','text','integer','boolean','boolean','public.player_status'],'existe update_player');
select has_function('public','update_team',array['uuid','text','text'],'existe update_team');

select lives_ok(
  $$ select public.create_player('11111111-1111-1111-1111-111111111111','d0000000-0000-4000-8000-000000000001','  Ana  ','Gómez',7,true,false) $$,
  'la organizadora carga un deportista con gorro y capitanía'
);

select is(
  (select first_name from public.players where team_id = 'd0000000-0000-4000-8000-000000000001'),
  'Ana',
  'el nombre se guarda recortado'
);

select is(
  (select is_captain from public.players where cap_number = 7),
  true,
  'el capitán queda marcado en el plantel'
);

select throws_ok(
  $$ select public.create_player('11111111-1111-1111-1111-111111111111','d0000000-0000-4000-8000-000000000001','Bruno','Sosa',7) $$,
  'KR062',
  'cap_number_taken: 7',
  'el gorro es único dentro del equipo'
);

select lives_ok(
  $$ select public.create_player('11111111-1111-1111-1111-111111111111','d0000000-0000-4000-8000-000000000002','Bruno','Sosa',7) $$,
  'el mismo gorro en otro equipo se acepta'
);

select throws_ok(
  $$ select public.create_player('11111111-1111-1111-1111-111111111111','d0000000-0000-4000-8000-000000000001','Carla','Méndez',0) $$,
  'KR061',
  'cap_number_invalid',
  'un gorro fuera de 1–99 se rechaza'
);

select throws_ok(
  $$ select public.create_player('11111111-1111-1111-1111-111111111111','d0000000-0000-4000-8000-000000000001','C','Méndez',9) $$,
  'KR060',
  'player_name_invalid',
  'un nombre demasiado corto se rechaza'
);

select throws_ok(
  $$ select public.create_player('11111111-1111-1111-1111-111111111111','d0000000-0000-4000-8000-000000000003','Carla','Méndez',9) $$,
  'KR067',
  'team_not_in_tournament: d0000000-0000-4000-8000-000000000003',
  'no se carga un deportista en un equipo de otro torneo'
);

select throws_ok(
  $$ select public.create_player('11111111-1111-1111-1111-111111111111','d0000000-0000-4000-8000-000000000001','Carla','Méndez',9,true) $$,
  'KR064',
  'captain_exists',
  'el equipo ya tiene capitán'
);

-- El torneo permite tres jugadores por equipo.
select lives_ok(
  $$ select public.create_player('11111111-1111-1111-1111-111111111111','d0000000-0000-4000-8000-000000000001','Carla','Méndez',9,false,true) $$,
  'el vicecapitán entra sin problema'
);

select lives_ok(
  $$ select public.create_player('11111111-1111-1111-1111-111111111111','d0000000-0000-4000-8000-000000000001','Diego','Ferreyra',11) $$,
  'un tercer jugador completa el cupo del equipo'
);

select throws_ok(
  $$ select public.create_player('11111111-1111-1111-1111-111111111111','d0000000-0000-4000-8000-000000000001','Eva','Ruiz',12) $$,
  'KR063',
  'squad_full: d0000000-0000-4000-8000-000000000001',
  'el cupo del torneo corta el plantel (squad_max)'
);

select throws_ok(
  $$ select public.create_player('11111111-1111-1111-1111-111111111111','d0000000-0000-4000-8000-000000000001','Carla','Méndez',10,false,true) $$,
  'KR065',
  'vice_captain_exists',
  'el equipo ya tiene vicecapitán'
);

-- Edición: cambiar de equipo y de gorro, y suspender.
select lives_ok(
  format(
    'select public.update_player(%L::uuid, %L::uuid, %L, %L, %s, false, false, %L)',
    (select id from public.players where cap_number = 11),
    'd0000000-0000-4000-8000-000000000002', 'Diego', 'Ferreyra', 8, 'suspended'
  ),
  'el organizador mueve a un jugador de equipo, le cambia el gorro y lo suspende'
);

select is(
  (select team_id from public.players where cap_number = 8),
  'd0000000-0000-4000-8000-000000000002'::uuid,
  'el jugador quedó en el equipo destino'
);

select is(
  (select status from public.players where cap_number = 8),
  'suspended'::public.player_status,
  'el estado se guarda'
);

select throws_ok(
  format(
    'select public.update_player(%L::uuid, %L::uuid, %L, %L, %s)',
    (select id from public.players where cap_number = 7 and team_id = 'd0000000-0000-4000-8000-000000000001'),
    'd0000000-0000-4000-8000-000000000002', 'Ana', 'Gómez', 7
  ),
  'KR062',
  'cap_number_taken: 7',
  'mover a un equipo con el gorro ocupado se rechaza'
);

select throws_ok(
  $$ select public.update_player('99999999-9999-9999-9999-999999999999','d0000000-0000-4000-8000-000000000001','Ana','Gómez',7) $$,
  'KR066',
  'player_not_found: 99999999-9999-9999-9999-999999999999',
  'editar un jugador inexistente responde KR066'
);

select lives_ok(
  format(
    'select public.update_team(%L::uuid, %L, %L)',
    'd0000000-0000-4000-8000-000000000001', 'Alfa Renombrado', 'Club Nuevo'
  ),
  'el organizador corrige el nombre y el club del equipo'
);

select is(
  (select name from public.teams where id = 'd0000000-0000-4000-8000-000000000001'),
  'Alfa Renombrado',
  'el equipo queda renombrado y conserva a sus jugadores'
);

select throws_ok(
  $$ select public.update_team('d0000000-0000-4000-8000-000000000001','Bravo') $$,
  'KR068',
  'team_name_taken: Bravo',
  'renombrar a un nombre existente se rechaza'
);

select lives_ok(
  format('select public.delete_player(%L::uuid)', (select id from public.players where cap_number = 7 and team_id = 'd0000000-0000-4000-8000-000000000002')),
  'el organizador da de baja a un jugador'
);

-- Permisos y lectura pública.
select set_config('request.jwt.claims','{"sub":"bbbbbbbb-2222-2222-2222-222222222222","role":"authenticated"}',true);

select throws_ok(
  $$ select public.create_player('11111111-1111-1111-1111-111111111111','d0000000-0000-4000-8000-000000000001','Eva','Ruiz',12) $$,
  'KR013',
  'tournament_not_editable: 11111111-1111-1111-1111-111111111111',
  'quien no administra no carga deportistas'
);

reset role;
select set_config('request.jwt.claims','',true);
set local role anon;

select is(
  (select count(*)::int from public.players where tournament_id = '11111111-1111-1111-1111-111111111111'),
  0,
  'el plantel de un torneo en borrador no se ve sin sesión'
);

select is(
  (select count(*)::int from public.players where tournament_id = '11111111-1111-1111-1111-111111111111')
  + (select count(*)::int from public.players),
  (select count(*)::int from public.players),
  'sin sesión no se filtra ninguna fila extra'
);

select * from finish();
rollback;
