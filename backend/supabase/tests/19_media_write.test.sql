-- Puertas de escritura de las imágenes de identidad.
--
-- Normativo: docs/SCOPE-V1.md §10 — el capitán, el vice y el delegado cambian la foto y el banner
-- de su equipo; el deportista vinculado cambia lo suyo. La RLS no se afloja: entra por RPC.
--
-- Lo que se prueba: cada función existe, el permiso por equipo manda, una ruta de otro dueño se
-- rechaza, borrar es pasar vacío, y la foto del deportista ya no es sólo de quien administra.

begin;

select plan(13);

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('00000000-0000-0000-0000-000000000000','a1000000-0000-4000-8000-000000000001','authenticated','authenticated','duena@example.test','',now(),'{"provider":"email","providers":["email"]}','{"full_name":"Dueña"}',now(),now()),
  ('00000000-0000-0000-0000-000000000000','b1000000-0000-4000-8000-000000000002','authenticated','authenticated','capitan@example.test','',now(),'{"provider":"email","providers":["email"]}','{"full_name":"Capitán"}',now(),now()),
  ('00000000-0000-0000-0000-000000000000','d1000000-0000-4000-8000-000000000004','authenticated','authenticated','ajena@example.test','',now(),'{"provider":"email","providers":["email"]}','{"full_name":"Ajena"}',now(),now());

insert into public.tournaments (id, slug, name, category, format, status, is_public, owner_id)
values ('11111111-2222-4111-8111-111111111111','imagenes','Torneo con imágenes','mixed','round_robin','draft',false,'a1000000-0000-4000-8000-000000000001');

insert into public.teams (id, tournament_id, name, created_by)
values ('22222222-3333-4222-8222-222222222221','11111111-2222-4111-8111-111111111111','Tiburones','a1000000-0000-4000-8000-000000000001');

insert into public.players (id, tournament_id, team_id, first_name, cap_number, is_captain, user_id)
values ('33333333-4444-4333-8333-333333333331','11111111-2222-4111-8111-111111111111','22222222-3333-4222-8222-222222222221','Capitán',4,true,'b1000000-0000-4000-8000-000000000002');

select has_function('public','set_team_photo',array['uuid','text'],'existe set_team_photo');
select has_function('public','set_team_banner',array['uuid','text'],'existe set_team_banner');
select has_function('public','set_player_banner',array['uuid','text'],'existe set_player_banner');

-- El capitán, con su cuenta vinculada, pone la foto y el banner de su equipo.
select set_config('request.jwt.claims','{"sub":"b1000000-0000-4000-8000-000000000002","role":"authenticated"}',true);

select lives_ok(
  $$ select public.set_team_photo('22222222-3333-4222-8222-222222222221','22222222-3333-4222-8222-222222222221/foto.png') $$,
  'el capitán cambia la foto de su equipo'
);
select is(
  (select photo_path from public.teams where id = '22222222-3333-4222-8222-222222222221'),
  '22222222-3333-4222-8222-222222222221/foto.png',
  'la foto queda guardada como ruta'
);

select lives_ok(
  $$ select public.set_team_banner('22222222-3333-4222-8222-222222222221','22222222-3333-4222-8222-222222222221/banner.webp') $$,
  'el capitán cambia el banner de su equipo'
);

select throws_ok(
  $$ select public.set_team_banner('22222222-3333-4222-8222-222222222221','99999999-9999-4999-8999-999999999999/banner.png') $$,
  'KR097',
  'image_path_invalid: 99999999-9999-4999-8999-999999999999/banner.png',
  'una ruta de otra carpeta se rechaza'
);

select lives_ok(
  $$ select public.set_team_banner('22222222-3333-4222-8222-222222222221','') $$,
  'el banner se puede quitar'
);
select is(
  (select banner_path from public.teams where id = '22222222-3333-4222-8222-222222222221'),
  null,
  'quitarlo deja la columna en NULL'
);

-- El capitán también cambia la foto y el banner de su plantel.
select lives_ok(
  $$ select public.set_player_photo('33333333-4444-4333-8333-333333333331','33333333-4444-4333-8333-333333333331/foto.jpg') $$,
  'el capitán cambia la foto de su jugador'
);
select lives_ok(
  $$ select public.set_player_banner('33333333-4444-4333-8333-333333333331','33333333-4444-4333-8333-333333333331/banner.jpg') $$,
  'el capitán cambia el banner de su jugador'
);

-- Una cuenta ajena no toca nada.
select set_config('request.jwt.claims','{"sub":"d1000000-0000-4000-8000-000000000004","role":"authenticated"}',true);

select throws_ok(
  $$ select public.set_team_photo('22222222-3333-4222-8222-222222222221','22222222-3333-4222-8222-222222222221/otra.png') $$,
  'KR013',
  'team_not_editable: 22222222-3333-4222-8222-222222222221',
  'una cuenta ajena no cambia la foto del equipo'
);

select throws_ok(
  $$ select public.set_player_banner('33333333-4444-4333-8333-333333333331','33333333-4444-4333-8333-333333333331/x.png') $$,
  'KR041',
  'player_not_editable: 33333333-4444-4333-8333-333333333331',
  'una cuenta ajena no cambia el banner del deportista'
);

select * from finish();
rollback;
