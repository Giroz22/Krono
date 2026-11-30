-- Publicación, ventana de inscripción y links de invitación.
--
-- Normativo:
--   * docs/SCOPE-V1.md §1 — estados draft ↔ published y visibilidad decidida por el organizador.
--   * docs/SCOPE-V1.md §2 — inscripción por link o por el organizador; la fecha límite frena al
--     externo, no al organizador.
--   * El token es un secreto de portador: no se lista desde el cliente y se resuelve por RPC.

begin;

select plan(52);

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'aaaaaaaa-1111-1111-1111-111111111111',
   'authenticated', 'authenticated', 'owner@example.test', '', now(),
   '{"provider":"email","providers":["email"]}', '{"full_name":"Dueña"}',
   '2026-03-01T00:00:00Z', '2026-03-01T00:00:00Z'),
  ('00000000-0000-0000-0000-000000000000', 'bbbbbbbb-2222-2222-2222-222222222222',
   'authenticated', 'authenticated', 'staff@example.test', '', now(),
   '{"provider":"email","providers":["email"]}', '{"full_name":"Staff"}',
   '2026-03-02T00:00:00Z', '2026-03-02T00:00:00Z'),
  ('00000000-0000-0000-0000-000000000000', 'cccccccc-3333-3333-3333-333333333333',
   'authenticated', 'authenticated', 'delegate@example.test', '', now(),
   '{"provider":"email","providers":["email"]}', '{"full_name":"Delegada"}',
   '2026-03-03T00:00:00Z', '2026-03-03T00:00:00Z');

insert into public.tournaments (
  id, slug, name, category, format, status, is_public, owner_id, starts_on, ends_on
) values
  ('11111111-1111-1111-1111-111111111111', 'copa-borrador', 'Copa Borrador',
   'mixed', 'round_robin', 'draft', false, 'aaaaaaaa-1111-1111-1111-111111111111',
   '2027-03-01', '2027-03-02'),
  ('22222222-2222-2222-2222-222222222222', 'copa-publicada', 'Copa Publicada',
   'mixed', 'round_robin', 'published', true, 'aaaaaaaa-1111-1111-1111-111111111111',
   '2027-04-01', '2027-04-02');

-- ---------------------------------------------------------------------------
-- Modelo
-- ---------------------------------------------------------------------------

select has_column('public', 'tournaments', 'published_at', 'tournaments tiene published_at');
select has_column('public', 'tournaments', 'registration_open', 'tournaments tiene registration_open');
select has_column('public', 'tournaments', 'registration_closes_on', 'tournaments tiene la fecha límite');
select has_table('public', 'tournament_invites', 'existe tournament_invites');

select is(
  (select relrowsecurity from pg_class where oid = 'public.tournament_invites'::regclass),
  true,
  'tournament_invites nace con RLS'
);

select has_function('public', 'publish_tournament', array['uuid'], 'existe publish_tournament');
select has_function('public', 'unpublish_tournament', array['uuid'], 'existe unpublish_tournament');
select has_function('public', 'create_invite', array['uuid', 'public.invite_kind', 'public.staff_role', 'date'], 'existe create_invite');
select has_function('public', 'resolve_invite', array['text'], 'existe resolve_invite');
select has_function('public', 'join_staff_with_token', array['text'], 'existe join_staff_with_token');
select has_function('public', 'register_team_with_token', array['text', 'text', 'text'], 'existe register_team_with_token');

-- ---------------------------------------------------------------------------
-- La dueña publica y despublica
-- ---------------------------------------------------------------------------

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"aaaaaaaa-1111-1111-1111-111111111111","role":"authenticated"}',
  true
);

select lives_ok(
  $$ select public.publish_tournament('11111111-1111-1111-1111-111111111111') $$,
  'la organizadora publica el torneo en borrador'
);

select is(
  (select status from public.tournaments where id = '11111111-1111-1111-1111-111111111111'),
  'published'::public.tournament_status,
  'publicar deja el torneo en published'
);

select is(
  (select is_public from public.tournaments where id = '11111111-1111-1111-1111-111111111111'),
  true,
  'publicar lo hace visible al público'
);

select ok(
  (select published_at is not null from public.tournaments where id = '11111111-1111-1111-1111-111111111111'),
  'publicar sella la fecha de publicación'
);

select throws_ok(
  $$ select public.publish_tournament('11111111-1111-1111-1111-111111111111') $$,
  'KR014',
  'tournament_not_draft: 11111111-1111-1111-1111-111111111111',
  'publicar dos veces se rechaza'
);

select lives_ok(
  $$ select public.withdraw_tournament('11111111-1111-1111-1111-111111111111') $$,
  'la organizadora despublica'
);

select is(
  (select is_public from public.tournaments where id = '11111111-1111-1111-1111-111111111111'),
  false,
  'despublicar lo saca de la vista pública'
);

select is(
  (select published_at from public.tournaments where id = '11111111-1111-1111-1111-111111111111'),
  null,
  'despublicar limpia la fecha de publicación'
);

select throws_ok(
  $$ select public.withdraw_tournament('11111111-1111-1111-1111-111111111111') $$,
  'KR015',
  'tournament_not_published: 11111111-1111-1111-1111-111111111111',
  'despublicar un borrador se rechaza'
);

-- ---------------------------------------------------------------------------
-- Ventana de inscripción y modo de equipos
-- ---------------------------------------------------------------------------

select lives_ok(
  $$
    select public.update_tournament_settings(
      '11111111-1111-1111-1111-111111111111', 'delegate', true, current_date + 7
    )
  $$,
  'la organizadora abre la inscripción con fecha límite'
);

select is(
  (select team_mode from public.tournaments where id = '11111111-1111-1111-1111-111111111111'),
  'delegate'::public.team_mode,
  'el modo de equipos queda en delegate'
);

select is(
  (select app.registration_is_open('11111111-1111-1111-1111-111111111111') and true),
  true,
  'la ventana está abierta antes de la fecha límite'
);

select lives_ok(
  $$
    select public.update_tournament_settings(
      '11111111-1111-1111-1111-111111111111', 'delegate', true, current_date - 1
    )
  $$,
  'una fecha límite pasada es un dato válido'
);

select is(
  (select app.registration_is_open('11111111-1111-1111-1111-111111111111') and true),
  false,
  'con la fecha vencida la ventana está cerrada'
);

-- Se vuelve a abrir con margen para el resto de las pruebas.
select lives_ok(
  $$
    select public.update_tournament_settings(
      '11111111-1111-1111-1111-111111111111', 'delegate', true, current_date + 7
    )
  $$,
  'se reabre la ventana'
);

-- ---------------------------------------------------------------------------
-- Invitaciones
-- ---------------------------------------------------------------------------

select lives_ok(
  $$
    select public.create_invite(
      '11111111-1111-1111-1111-111111111111', 'staff', 'registrar', null
    )
  $$,
  'se crea un link de staff para registrar'
);

select ok(
  (select token from public.tournament_invites where kind = 'staff' limit 1) ~ '^[a-f0-9]{32}$',
  'el token lo genera el servidor: 32 hex'
);

select throws_ok(
  $$
    select public.create_invite(
      '11111111-1111-1111-1111-111111111111', 'staff', 'admin', null
    )
  $$,
  'KR033',
  'invitation_wrong_kind',
  'un link de staff no puede invitar a administrar'
);

select lives_ok(
  $$
    select public.create_invite(
      '11111111-1111-1111-1111-111111111111', 'registration', null, null
    )
  $$,
  'se crea un link de inscripción'
);

select lives_ok(
  $$
    select public.create_invite(
      '22222222-2222-2222-2222-222222222222', 'registration', null, current_date - 1
    )
  $$,
  'se crea un link vencido en otro torneo'
);

-- ---------------------------------------------------------------------------
-- Resolver un link (lo hace cualquiera, incluso sin sesión)
-- ---------------------------------------------------------------------------

select id as reg_invite_id from public.tournament_invites
where tournament_id = '11111111-1111-1111-1111-111111111111' and kind = 'registration'
\gset

select token as staff_token from public.tournament_invites
where tournament_id = '11111111-1111-1111-1111-111111111111' and kind = 'staff'
\gset

select token as team_token from public.tournament_invites
where tournament_id = '11111111-1111-1111-1111-111111111111' and kind = 'registration'
\gset

select token as expired_token from public.tournament_invites
where tournament_id = '22222222-2222-2222-2222-222222222222'
\gset

reset role;
select set_config('request.jwt.claims', '', true);
set local role anon;

select is(
  (select tournament_name from public.resolve_invite(:'team_token')),
  'Copa Borrador',
  'sin sesión se puede ver a qué torneo invita el link'
);

select is(
  (select kind from public.resolve_invite(:'staff_token')),
  'staff'::public.invite_kind,
  'el link de staff se resuelve como staff'
);

select throws_ok(
  format('select public.resolve_invite(%L)', 'ffffffffffffffffffffffffffffffff'),
  'KR030',
  'invitation_not_found',
  'un token inexistente responde KR030'
);

select throws_ok(
  format('select public.resolve_invite(%L)', :'expired_token'),
  'KR032',
  'invitation_expired',
  'un link vencido responde KR032'
);

select is(
  (select count(*)::int from public.tournament_invites),
  0,
  'los tokens no se pueden listar desde el cliente'
);

-- ---------------------------------------------------------------------------
-- Consumir el link de staff
-- ---------------------------------------------------------------------------

reset role;
select set_config('request.jwt.claims', '', true);
set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"bbbbbbbb-2222-2222-2222-222222222222","role":"authenticated"}',
  true
);

select lives_ok(
  format('select public.join_staff_with_token(%L)', :'staff_token'),
  'la persona se suma al staff con el link'
);

select is(
  (select role from public.tournament_staff
   where tournament_id = '11111111-1111-1111-1111-111111111111'
     and profile_id = 'bbbbbbbb-2222-2222-2222-222222222222'),
  'registrar'::public.staff_role,
  'el rol lo decide el link, no quien lo usa'
);

select throws_ok(
  format('select public.join_staff_with_token(%L)', :'staff_token'),
  'KR036',
  'already_in_staff',
  'sumarse dos veces con el mismo link se rechaza'
);

select throws_ok(
  format('select public.join_staff_with_token(%L)', :'team_token'),
  'KR033',
  'invitation_wrong_kind',
  'un link de inscripción no suma staff'
);

-- ---------------------------------------------------------------------------
-- Consumir el link de inscripción
-- ---------------------------------------------------------------------------

select set_config(
  'request.jwt.claims',
  '{"sub":"cccccccc-3333-3333-3333-333333333333","role":"authenticated"}',
  true
);

select lives_ok(
  format('select public.register_team_with_token(%L, %L, %L)', :'team_token', 'Tiburones', 'Club Náutico'),
  'la delegada inscribe su equipo con el link'
);

select is(
  (select delegate_id from public.teams where name = 'Tiburones'),
  'cccccccc-3333-3333-3333-333333333333'::uuid,
  'el delegado es quien llegó por el link'
);

select throws_ok(
  format('select public.register_team_with_token(%L, %L)', :'team_token', 'Tiburones'),
  'KR022',
  'team_name_taken: Tiburones',
  'el nombre repetido se rechaza igual que en el alta manual'
);

select throws_ok(
  format('select public.register_team_with_token(%L, %L)', :'staff_token', 'Delfines'),
  'KR033',
  'invitation_wrong_kind',
  'un link de staff no inscribe equipos'
);

-- La ventana cerrada frena al externo.
select set_config(
  'request.jwt.claims',
  '{"sub":"aaaaaaaa-1111-1111-1111-111111111111","role":"authenticated"}',
  true
);

select lives_ok(
  $$
    select public.update_tournament_settings(
      '11111111-1111-1111-1111-111111111111', 'delegate', true, current_date - 1
    )
  $$,
  'la organizadora deja vencer la fecha límite'
);

select set_config(
  'request.jwt.claims',
  '{"sub":"cccccccc-3333-3333-3333-333333333333","role":"authenticated"}',
  true
);

select throws_ok(
  format('select public.register_team_with_token(%L, %L)', :'team_token', 'Delfines'),
  'KR034',
  'registration_closed: 11111111-1111-1111-1111-111111111111',
  'pasada la fecha límite el externo no inscribe'
);

-- Pero el organizador sigue cargando equipos: la ventana no lo frena.
select set_config(
  'request.jwt.claims',
  '{"sub":"aaaaaaaa-1111-1111-1111-111111111111","role":"authenticated"}',
  true
);

select lives_ok(
  $$ select public.create_team('11111111-1111-1111-1111-111111111111', 'Delfines') $$,
  'la organizadora carga equipos aunque la inscripción esté vencida'
);

-- El autoservicio exige modo delegate.
select lives_ok(
  $$
    select public.update_tournament_settings(
      '11111111-1111-1111-1111-111111111111', 'organizer', true, current_date + 7
    )
  $$,
  'la organizadora vuelve al modo organizer'
);

select set_config(
  'request.jwt.claims',
  '{"sub":"cccccccc-3333-3333-3333-333333333333","role":"authenticated"}',
  true
);

select throws_ok(
  format('select public.register_team_with_token(%L, %L)', :'team_token', 'Orcas'),
  'KR035',
  'self_registration_off: 11111111-1111-1111-1111-111111111111',
  'en modo organizer no hay autoservicio de equipos'
);

-- ---------------------------------------------------------------------------
-- Revocar y permisos
-- ---------------------------------------------------------------------------

select set_config(
  'request.jwt.claims',
  '{"sub":"cccccccc-3333-3333-3333-333333333333","role":"authenticated"}',
  true
);

select throws_ok(
  format('select public.revoke_invite(%L::uuid)', :'reg_invite_id'),
  'KR013',
  'tournament_not_editable: 11111111-1111-1111-1111-111111111111',
  'quien no administra no revoca links'
);

select set_config(
  'request.jwt.claims',
  '{"sub":"aaaaaaaa-1111-1111-1111-111111111111","role":"authenticated"}',
  true
);

select lives_ok(
  format('select public.revoke_invite(%L::uuid)', :'reg_invite_id'),
  'la organizadora revoca el link de inscripción'
);

reset role;
select set_config('request.jwt.claims', '', true);
set local role anon;

select throws_ok(
  format('select public.resolve_invite(%L)', :'team_token'),
  'KR031',
  'invitation_revoked',
  'un link revocado deja de resolver'
);

select * from finish();

rollback;
