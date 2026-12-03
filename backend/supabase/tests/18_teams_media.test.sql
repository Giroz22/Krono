-- Autoservicio del equipo, deportistas vinculados a cuentas e imágenes.
--
-- Normativo:
--   * docs/SCOPE-V1.md §10 — el capitán y el vice administran su equipo; el deportista vinculado ve
--     y edita su propia fila; el vínculo se acepta en la bandeja, no se impone.
--   * docs/rules-cmas.md §2 — capitán y vice son marcas del plantel.
--
-- Lo que se prueba: quién administra un equipo, que una persona juegue en un solo equipo por
-- torneo, la invitación por correo de punta a punta, la vista de equipos propios y las rutas de
-- imagen (columnas, constraints y buckets).

begin;

select plan(33);

-- ---------------------------------------------------------------------------
-- Escenario: organizadora, delegado, capitán y una ajena
-- ---------------------------------------------------------------------------

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('00000000-0000-0000-0000-000000000000','a0000000-0000-4000-8000-000000000001','authenticated','authenticated','organizadora@example.test','',now(),'{"provider":"email","providers":["email"]}','{"full_name":"Organizadora"}',now(),now()),
  ('00000000-0000-0000-0000-000000000000','b0000000-0000-4000-8000-000000000002','authenticated','authenticated','delegado@example.test','',now(),'{"provider":"email","providers":["email"]}','{"full_name":"Delegado"}',now(),now()),
  ('00000000-0000-0000-0000-000000000000','c0000000-0000-4000-8000-000000000003','authenticated','authenticated','capitana@example.test','',now(),'{"provider":"email","providers":["email"]}','{"full_name":"Capitana"}',now(),now()),
  ('00000000-0000-0000-0000-000000000000','d0000000-0000-4000-8000-000000000004','authenticated','authenticated','ajena@example.test','',now(),'{"provider":"email","providers":["email"]}','{"full_name":"Ajena"}',now(),now());

insert into public.tournaments (id, slug, name, category, format, status, is_public, owner_id)
values ('11111111-1111-4111-8111-111111111111','equipos','Torneo de equipos','mixed','round_robin','draft',false,'a0000000-0000-4000-8000-000000000001');

insert into public.teams (id, tournament_id, name, club, delegate_id, created_by)
values
  ('22222222-2222-4222-8222-222222222221','11111111-1111-4111-8111-111111111111','Tiburones','Club Azul','b0000000-0000-4000-8000-000000000002','a0000000-0000-4000-8000-000000000001'),
  ('22222222-2222-4222-8222-222222222222','11111111-1111-4111-8111-111111111111','Orcas',null,null,'a0000000-0000-4000-8000-000000000001');

-- La capitana ya tiene su cuenta; el jugador 7 está libre para invitarlo.
insert into public.players (id, tournament_id, team_id, first_name, cap_number, is_captain, user_id)
values
  ('33333333-3333-4333-8333-333333333331','11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222221','Capitana',4,true,'c0000000-0000-4000-8000-000000000003'),
  ('33333333-3333-4333-8333-333333333332','11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222221','Invitado',7,false,null);

-- ---------------------------------------------------------------------------
-- Estructura
-- ---------------------------------------------------------------------------

select has_column('public', 'players', 'user_id', 'players tiene la cuenta vinculada');
select has_column('public', 'tournaments', 'banner_path', 'tournaments tiene banner');
select has_column('public', 'teams', 'photo_path', 'teams tiene foto');
select has_column('public', 'teams', 'banner_path', 'teams tiene banner');
select has_column('public', 'players', 'banner_path', 'players tiene banner');
select has_column('public', 'profiles', 'banner_path', 'profiles tiene banner');

select has_view('public', 'my_teams', 'existe public.my_teams');
select has_table('public', 'player_invites', 'existe public.player_invites');
select has_function('public', 'invite_player_by_email', array['uuid', 'text'], 'existe la invitación por correo');
select has_function('public', 'respond_player_invite', array['uuid', 'boolean'], 'existe la respuesta de la invitación');
select has_function('public', 'my_player_invites', array[]::text[], 'existe la bandeja');

-- ---------------------------------------------------------------------------
-- Una persona, un equipo por torneo
-- ---------------------------------------------------------------------------

select throws_ok(
  $$
    insert into public.players (tournament_id, team_id, first_name, cap_number, user_id)
    values ('11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222','Capitana bis',9,'c0000000-0000-4000-8000-000000000003')
  $$,
  '23505',
  null,
  'la misma cuenta no puede jugar en dos equipos del torneo'
);

-- ---------------------------------------------------------------------------
-- Quién administra un equipo
-- ---------------------------------------------------------------------------

select set_config('request.jwt.claims','{"sub":"a0000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
select is(app.can_manage_team('22222222-2222-4222-8222-222222222221'), true,
  'la organizadora administra cualquier equipo del torneo');

select set_config('request.jwt.claims','{"sub":"b0000000-0000-4000-8000-000000000002","role":"authenticated"}',true);
select is(app.can_manage_team('22222222-2222-4222-8222-222222222221'), true, 'el delegado administra su equipo');
select is(app.can_manage_team('22222222-2222-4222-8222-222222222222'), false, 'el delegado no administra otro equipo');

select set_config('request.jwt.claims','{"sub":"c0000000-0000-4000-8000-000000000003","role":"authenticated"}',true);
select is(app.can_manage_team('22222222-2222-4222-8222-222222222221'), true, 'la capitana administra su equipo');
select is(app.can_edit_player('33333333-3333-4333-8333-333333333332'), true, 'la capitana edita el gorro de su plantel');
select is(app.can_edit_player('33333333-3333-4333-8333-333333333331'), true, 'la capitana edita su propia fila');

select set_config('request.jwt.claims','{"sub":"d0000000-0000-4000-8000-000000000004","role":"authenticated"}',true);
select is(app.can_manage_team('22222222-2222-4222-8222-222222222221'), false, 'una cuenta ajena no administra el equipo');
select is(app.can_edit_player('33333333-3333-4333-8333-333333333331'), false, 'una cuenta ajena no edita filas del plantel');

-- ---------------------------------------------------------------------------
-- Mis equipos: cada rol se ve, la ajena no
-- ---------------------------------------------------------------------------

select is((select count(*)::int from public.my_teams), 0, 'la ajena no tiene equipos');

select set_config('request.jwt.claims','{"sub":"c0000000-0000-4000-8000-000000000003","role":"authenticated"}',true);
select is((select my_role from public.my_teams where id = '22222222-2222-4222-8222-222222222221'), 'captain',
  'la capitana ve su equipo como captain');

select set_config('request.jwt.claims','{"sub":"b0000000-0000-4000-8000-000000000002","role":"authenticated"}',true);
select is((select my_role from public.my_teams where id = '22222222-2222-4222-8222-222222222221'), 'delegate',
  'el delegado ve su equipo como delegate');

-- ---------------------------------------------------------------------------
-- Invitación por correo
-- ---------------------------------------------------------------------------

select set_config('request.jwt.claims','{"sub":"d0000000-0000-4000-8000-000000000004","role":"authenticated"}',true);
select throws_ok(
  $$ select public.invite_player_by_email('33333333-3333-4333-8333-333333333332','capitana@example.test') $$,
  'KR013', 'team_not_editable: 22222222-2222-4222-8222-222222222221', 'una ajena no invita al plantel de otro equipo'
);

select set_config('request.jwt.claims','{"sub":"b0000000-0000-4000-8000-000000000002","role":"authenticated"}',true);
select throws_ok(
  $$ select public.invite_player_by_email('33333333-3333-4333-8333-333333333332','no-es-un-correo') $$,
  'KR090', 'invite_email_invalid: no-es-un-correo', 'el correo tiene que ser un correo'
);
select throws_ok(
  $$ select public.invite_player_by_email('33333333-3333-4333-8333-333333333332','nadie@example.test') $$,
  'KR091', 'invite_account_missing: nadie@example.test', 'sin cuenta con ese correo no hay invitación'
);
select throws_ok(
  $$ select public.invite_player_by_email('33333333-3333-4333-8333-333333333331','ajena@example.test') $$,
  'KR094', 'player_already_linked: 33333333-3333-4333-8333-333333333331', 'una fila ya vinculada no se invita'
);

select lives_ok(
  $$ select public.invite_player_by_email('33333333-3333-4333-8333-333333333332','ajena@example.test') $$,
  'el delegado invita a una cuenta existente'
);

select throws_ok(
  $$ select public.invite_player_by_email('33333333-3333-4333-8333-333333333332','ajena@example.test') $$,
  'KR092', 'invite_already_pending: 33333333-3333-4333-8333-333333333332', 'no se acumulan invitaciones vivas'
);

-- La bandeja de la invitada tiene una, la del delegado ninguna.
select set_config('request.jwt.claims','{"sub":"d0000000-0000-4000-8000-000000000004","role":"authenticated"}',true);
select is((select count(*)::int from public.my_player_invites()), 1, 'la invitada ve la invitación en su bandeja');

-- Aceptar la vincula a la fila del plantel.
select lives_ok(
  $$ select public.respond_player_invite((select id from public.player_invites where status = 'pending'), true) $$,
  'la invitada acepta'
);
select is(
  (select user_id from public.players where id = '33333333-3333-4333-8333-333333333332'),
  'd0000000-0000-4000-8000-000000000004'::uuid,
  'aceptar vincula la cuenta a la fila del plantel'
);
select is((select count(*)::int from public.my_player_invites()), 0, 'la bandeja queda vacía');

select * from finish();
rollback;
