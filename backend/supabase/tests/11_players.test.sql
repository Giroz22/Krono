-- Deportistas del plantel y edición de equipos.
begin;

select plan(43);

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

select has_function('public','create_player',array['uuid','uuid','text','text','integer','text','boolean','boolean'],'existe create_player');
select has_function('public','update_player',array['uuid','uuid','text','text','integer','text','boolean','boolean','public.player_status','boolean'],'existe update_player');
select has_function('public','update_team',array['uuid','text'],'existe update_team');

select lives_ok(
  $$ select public.create_player('11111111-1111-1111-1111-111111111111','d0000000-0000-4000-8000-000000000001','  Ana  ','Gómez',7,'Elite Femenina',true,false) $$,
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
  $$ select public.create_player('11111111-1111-1111-1111-111111111111','d0000000-0000-4000-8000-000000000001','Bruno','Sosa',7,'Sub 19 Masculina') $$,
  'KR062',
  'cap_number_taken: 7',
  'el gorro es único dentro del equipo'
);

select lives_ok(
  $$ select public.create_player('11111111-1111-1111-1111-111111111111','d0000000-0000-4000-8000-000000000002','Bruno','Sosa',7,'Sub 19 Masculina') $$,
  'el mismo gorro en otro equipo se acepta'
);

select throws_ok(
  $$ select public.create_player('11111111-1111-1111-1111-111111111111','d0000000-0000-4000-8000-000000000001','Carla','Méndez',0,'Sub 19 Femenina') $$,
  'KR061',
  'cap_number_invalid',
  'un gorro fuera de 1–99 se rechaza'
);

select throws_ok(
  $$ select public.create_player('11111111-1111-1111-1111-111111111111','d0000000-0000-4000-8000-000000000001','C','Méndez',9,'Sub 19 Femenina') $$,
  'KR060',
  'player_name_invalid',
  'un nombre demasiado corto se rechaza'
);

select throws_ok(
  $$ select public.create_player('11111111-1111-1111-1111-111111111111','d0000000-0000-4000-8000-000000000003','Carla','Méndez',9,'Sub 19 Femenina') $$,
  'KR067',
  'team_not_in_tournament: d0000000-0000-4000-8000-000000000003',
  'no se carga un deportista en un equipo de otro torneo'
);

select throws_ok(
  $$ select public.create_player('11111111-1111-1111-1111-111111111111','d0000000-0000-4000-8000-000000000001','Carla','Méndez',9,'Sub 19 Femenina',true) $$,
  'KR064',
  'captain_exists',
  'el equipo ya tiene capitán'
);

-- El torneo permite tres jugadores por equipo.
select lives_ok(
  $$ select public.create_player('11111111-1111-1111-1111-111111111111','d0000000-0000-4000-8000-000000000001','Carla','Méndez',9,'Sub 19 Femenina',false,true) $$,
  'el vicecapitán entra sin problema'
);

select lives_ok(
  $$ select public.create_player('11111111-1111-1111-1111-111111111111','d0000000-0000-4000-8000-000000000001','Diego','Ferreyra',11,'Sub 24 Masculina') $$,
  'un tercer jugador completa el cupo del equipo'
);

select throws_ok(
  $$ select public.create_player('11111111-1111-1111-1111-111111111111','d0000000-0000-4000-8000-000000000001','Eva','Ruiz',12,'Hockey Adultos') $$,
  'KR063',
  'squad_full: d0000000-0000-4000-8000-000000000001',
  'el cupo del torneo corta el plantel (squad_max)'
);

select throws_ok(
  $$ select public.create_player('11111111-1111-1111-1111-111111111111','d0000000-0000-4000-8000-000000000001','Carla','Méndez',10,'Sub 19 Femenina',false,true) $$,
  'KR065',
  'vice_captain_exists',
  'el equipo ya tiene vicecapitán'
);

-- Bolsa del torneo: el deportista se registra antes de que exista su equipo.
select lives_ok(
  $$ select public.create_player('11111111-1111-1111-1111-111111111111', null, 'Sofía', 'Paz', null, 'Sub 19 Femenina') $$,
  'un deportista se registra en el torneo sin equipo ni gorro'
);

select is(
  (select category from public.players where first_name = 'Sofía'),
  'Sub 19 Femenina',
  'la categoría queda guardada en la fila del torneo'
);

select is(
  (select team_id is null and cap_number is null from public.players where first_name = 'Sofía'),
  true,
  'la fila queda sin equipo y sin gorro'
);

select throws_ok(
  $$ select public.create_player('11111111-1111-1111-1111-111111111111', null, 'Nadia', 'Vidal', null, null) $$,
  'KR037',
  'category_invalid',
  'la categoría es obligatoria en el torneo'
);

select throws_ok(
  $$ select public.create_player('11111111-1111-1111-1111-111111111111', null, 'Nadia', 'Vidal', 6, 'Sub 24 Femenina') $$,
  'KR038',
  'player_without_team',
  'sin equipo no se acepta un gorro'
);

select throws_ok(
  format('select public.set_player_cap(%L::uuid, 9)', (select id from public.players where first_name = 'Sofía')),
  'KR038',
  'player_without_team',
  'sin equipo tampoco se cambia el gorro'
);

-- La invitación no necesita equipo: la fila se vincula igual y la categoría viaja al perfil.
select lives_ok(
  format(
    'select public.invite_player_by_email(%L::uuid, %L)',
    (select id from public.players where first_name = 'Sofía'), 'outsider@example.test'
  ),
  'la organizadora invita a una cuenta a una fila sin equipo'
);

select set_config('request.jwt.claims','{"sub":"bbbbbbbb-2222-2222-2222-222222222222","role":"authenticated"}',true);

select is(
  (select count(*)::int from public.my_player_invites()),
  1,
  'la persona ve la invitación en su bandeja'
);

select lives_ok(
  format(
    'select public.respond_player_invite(%L::uuid, true)',
    (select id from public.player_invites where profile_id = 'bbbbbbbb-2222-2222-2222-222222222222' and status = 'pending')
  ),
  'la persona acepta la invitación'
);

select is(
  (select user_id from public.players where first_name = 'Sofía'),
  'bbbbbbbb-2222-2222-2222-222222222222'::uuid,
  'aceptar vincula la cuenta a la fila del plantel'
);

select is(
  (select category from public.profiles where id = 'bbbbbbbb-2222-2222-2222-222222222222'),
  'Sub 19 Femenina',
  'la categoría del torneo completa la del perfil si estaba vacía'
);

select set_config('request.jwt.claims','{"sub":"aaaaaaaa-1111-1111-1111-111111111111","role":"authenticated"}',true);

select lives_ok(
  format(
    'select public.update_player(%L::uuid, %L::uuid, %L, %L, %s, %L)',
    (select id from public.players where first_name = 'Sofía'),
    'd0000000-0000-4000-8000-000000000002', 'Sofía', 'Paz', 9, 'Sub 19 Femenina'
  ),
  'cuando el equipo existe, se le asigna equipo y gorro'
);

select is(
  (select team_id from public.players where first_name = 'Sofía'),
  'd0000000-0000-4000-8000-000000000002'::uuid,
  'la fila queda en el equipo elegido'
);

-- Edición: cambiar de equipo y de gorro, y suspender.
select lives_ok(
  format(
    'select public.update_player(%L::uuid, %L::uuid, %L, %L, %s, %L, false, false, %L)',
    (select id from public.players where cap_number = 11),
    'd0000000-0000-4000-8000-000000000002', 'Diego', 'Ferreyra', 8, 'Sub 24 Masculina', 'suspended'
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
    'select public.update_player(%L::uuid, %L::uuid, %L, %L, %s, %L)',
    (select id from public.players where cap_number = 7 and team_id = 'd0000000-0000-4000-8000-000000000001'),
    'd0000000-0000-4000-8000-000000000002', 'Ana', 'Gómez', 7, 'Elite Femenina'
  ),
  'KR062',
  'cap_number_taken: 7',
  'mover a un equipo con el gorro ocupado se rechaza'
);

select throws_ok(
  $$ select public.update_player('99999999-9999-9999-9999-999999999999','d0000000-0000-4000-8000-000000000001','Ana','Gómez',7,'Elite Femenina') $$,
  'KR066',
  'player_not_found: 99999999-9999-9999-9999-999999999999',
  'editar un jugador inexistente responde KR066'
);

select lives_ok(
  format(
    'select public.update_team(%L::uuid, %L)',
    'd0000000-0000-4000-8000-000000000001', 'Alfa Renombrado'
  ),
  'el organizador corrige el nombre del equipo'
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
  $$ select public.create_player('11111111-1111-1111-1111-111111111111','d0000000-0000-4000-8000-000000000001','Eva','Ruiz',12,'Hockey Adultos') $$,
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
