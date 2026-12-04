-- El administrador de plataforma administra cualquier torneo y cualquier perfil.
--
-- Pedido del usuario (4/12): con los torneos, lo mismo que su dueño; con las cuentas, lo mismo que
-- la propia persona. La facultad entra en `app.can_manage_tournament` (la puerta de todo el torneo)
-- y, donde la regla era «dueño», en su propia política.
--
-- Las escrituras van con `set local role authenticated` + `request.jwt.claims`: sin eso se escribe
-- como dueño de la base y la RLS no se evalúa.

begin;

select plan(15);

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000','a4000000-0000-4000-8000-000000000001','authenticated','authenticated','duena@example.test','',now(),'{"provider":"email","providers":["email"]}','{"full_name":"Dueña"}',now(),now()),
  ('00000000-0000-0000-0000-000000000000','b4000000-0000-4000-8000-000000000002','authenticated','authenticated','plataforma@example.test','',now(),'{"provider":"email","providers":["email"]}','{"full_name":"Administración"}',now(),now()),
  ('00000000-0000-0000-0000-000000000000','c4000000-0000-4000-8000-000000000003','authenticated','authenticated','ajena@example.test','',now(),'{"provider":"email","providers":["email"]}','{"full_name":"Ajena"}',now(),now());

insert into public.platform_admins (profile_id, granted_by) values ('b4000000-0000-4000-8000-000000000002', null);

-- Torneo privado de otra persona, con su equipo y su jugadora.
insert into public.tournaments (id, slug, name, category, format, status, is_public, owner_id)
values ('11111111-2222-4111-8111-111111111114','ajeno','Copa Ajena','mixed','round_robin','published',false,'a4000000-0000-4000-8000-000000000001');

insert into public.teams (id, tournament_id, name, created_by)
values ('22222222-3333-4222-8222-222222222225','11111111-2222-4111-8111-111111111114','Tiburones','a4000000-0000-4000-8000-000000000001');

-- Dos borradores ajenos más: en uno el administrador es staff (el caso de producción) y en el otro
-- no tiene ninguna relación. Los dos tienen que verlos y administrarlos igual.
insert into public.tournaments (id, slug, name, category, format, status, is_public, owner_id)
values
  ('11111111-3333-4111-8111-111111111115','ajeno-borrador','Copa Borrador Ajena','mixed','round_robin','draft',false,'a4000000-0000-4000-8000-000000000001'),
  ('11111111-4444-4111-8111-111111111116','ajeno-sin-rol','Copa Sin Rol','mixed','round_robin','draft',false,'a4000000-0000-4000-8000-000000000001');

insert into public.tournament_staff (tournament_id, profile_id, role)
values ('11111111-3333-4111-8111-111111111115','b4000000-0000-4000-8000-000000000002','scorer');

select has_function('app','is_platform_admin',array[]::text[],'existe app.is_platform_admin');

-- ---------------------------------------------------------------------------
-- El administrador de plataforma
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"b4000000-0000-4000-8000-000000000002","role":"authenticated"}',true);

select is(
  app.can_manage_tournament('11111111-2222-4111-8111-111111111114'),
  true,
  'administra un torneo ajeno como si fuera su dueño'
);
select is(
  (select my_role from public.my_tournaments where id = '11111111-2222-4111-8111-111111111114'),
  'platform_admin',
  'el torneo aparece en su lista con el rol de plataforma'
);
select is(
  (select my_role from public.my_tournaments where id = '11111111-3333-4111-8111-111111111115'),
  'platform_admin',
  'el rol de plataforma gana sobre el rol de staff'
);
select is(
  (select count(*)::int from public.tournaments where id = '11111111-4444-4111-8111-111111111116'),
  1,
  've el borrador ajeno aunque no sea dueño, staff ni jugador'
);
select is(
  (select my_role from public.my_tournaments where id = '11111111-4444-4111-8111-111111111116'),
  'platform_admin',
  'el borrador ajeno también aparece con el rol de plataforma'
);
select is(
  (select count(*)::int from public.my_tournaments),
  3,
  'su lista tiene todos los torneos de la plataforma'
);

update public.tournaments set name = 'Renombrado por plataforma'
 where id = '11111111-2222-4111-8111-111111111114';
select is(
  (select name from public.tournaments where id = '11111111-2222-4111-8111-111111111114'),
  'Renombrado por plataforma',
  'edita los datos del torneo ajeno'
);

update public.profiles set display_name = 'Nombre corregido por plataforma'
 where id = 'c4000000-0000-4000-8000-000000000003';
select is(
  (select display_name from public.profiles where id = 'c4000000-0000-4000-8000-000000000003'),
  'Nombre corregido por plataforma',
  'edita el perfil de otra cuenta'
);

-- ---------------------------------------------------------------------------
-- Quien no es administrador no gana nada
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims','{"sub":"c4000000-0000-4000-8000-000000000003","role":"authenticated"}',true);

select is(
  app.can_manage_tournament('11111111-2222-4111-8111-111111111114'),
  false,
  'una cuenta ajena no administra el torneo'
);
select is(
  (select count(*)::int from public.my_tournaments where id = '11111111-2222-4111-8111-111111111114'),
  0,
  'ni lo ve en su lista'
);
select is(
  (select count(*)::int from public.tournaments where id = '11111111-4444-4111-8111-111111111116'),
  0,
  'una cuenta ajena no ve el borrador de otra persona'
);

-- Intenta escribir: la RLS no le devuelve filas. Se lee después como dueño de la base, porque
-- para «ajena» el torneo privado ni existe (su `select` no devuelve nada y parecería un NULL).
update public.tournaments set name = 'Hackeado'
 where id = '11111111-2222-4111-8111-111111111114';
update public.profiles set display_name = 'Hackeado'
 where id = 'a4000000-0000-4000-8000-000000000001';

reset role;
select is(
  (select name from public.tournaments where id = '11111111-2222-4111-8111-111111111114'),
  'Renombrado por plataforma',
  'ni lo renombra'
);
select is(
  (select display_name from public.profiles where id = 'a4000000-0000-4000-8000-000000000001'),
  'Dueña',
  'ni edita el perfil de otra persona'
);

-- La dueña conserva el torneo como suyo.
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"a4000000-0000-4000-8000-000000000001","role":"authenticated"}',true);

select is(
  (select my_role from public.my_tournaments where id = '11111111-2222-4111-8111-111111111114'),
  'owner',
  'la dueña sigue viendo su rol'
);

select * from finish();
rollback;
