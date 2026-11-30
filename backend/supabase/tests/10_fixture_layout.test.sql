-- Mapa del torneo: posiciones de los nodos y public.save_match_positions.
begin;

select plan(12);

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('00000000-0000-0000-0000-000000000000','aaaaaaaa-1111-1111-1111-111111111111','authenticated','authenticated','owner@example.test','',now(),'{"provider":"email","providers":["email"]}','{"full_name":"Dueña Test"}',now(),now()),
  ('00000000-0000-0000-0000-000000000000','bbbbbbbb-2222-2222-2222-222222222222','authenticated','authenticated','outsider@example.test','',now(),'{"provider":"email","providers":["email"]}','{"full_name":"Ajena Test"}',now(),now());

insert into public.tournaments (id, slug, name, category, format, status, is_public, owner_id)
values
  ('11111111-1111-1111-1111-111111111111','mapa','Mapa','mixed','groups_playoff','draft',false,'aaaaaaaa-1111-1111-1111-111111111111'),
  ('22222222-2222-2222-2222-222222222222','otro','Otro','mixed','round_robin','draft',false,'aaaaaaaa-1111-1111-1111-111111111111');

insert into public.teams (id, tournament_id, name) values
  ('d0000000-0000-4000-8000-000000000001','11111111-1111-1111-1111-111111111111','Alfa'),
  ('d0000000-0000-4000-8000-000000000002','11111111-1111-1111-1111-111111111111','Bravo'),
  ('d0000000-0000-4000-8000-000000000003','11111111-1111-1111-1111-111111111111','Charlie'),
  ('d0000000-0000-4000-8000-000000000004','11111111-1111-1111-1111-111111111111','Delta');

insert into public.matches (id, tournament_id, phase, round, slot, home_team_id) values
  ('cccccccc-0000-4000-8000-000000000001','11111111-1111-1111-1111-111111111111','round_robin',1,1,'d0000000-0000-4000-8000-000000000001'),
  ('cccccccc-0000-4000-8000-000000000002','22222222-2222-2222-2222-222222222222','round_robin',1,1,'d0000000-0000-4000-8000-000000000002');

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"aaaaaaaa-1111-1111-1111-111111111111","role":"authenticated"}',true);

select has_function('public','save_match_positions',array['uuid','jsonb'],'existe save_match_positions');

select is(
  (select public.save_match_positions(
     '11111111-1111-1111-1111-111111111111',
     '[{"id":"cccccccc-0000-4000-8000-000000000001","x":320,"y":180}]'::jsonb
   )),
  1,
  'el organizador mueve un nodo'
);

select is(
  (select position_x from public.matches where id = 'cccccccc-0000-4000-8000-000000000001'),
  320,
  'la coordenada queda guardada'
);

select is(
  (select position_y from public.matches where id = 'cccccccc-0000-4000-8000-000000000001'),
  180,
  'la segunda coordenada también'
);

select is(
  (select public.save_match_positions(
     '11111111-1111-1111-1111-111111111111',
     '[{"id":"cccccccc-0000-4000-8000-000000000001","x":-40,"y":-10}]'::jsonb
   )),
  1,
  'un arrastre fuera del lienzo se acepta'
);

select is(
  (select position_x from public.matches where id = 'cccccccc-0000-4000-8000-000000000001'),
  0,
  'las coordenadas negativas se recortan a cero'
);

select throws_ok(
  $$ select public.save_match_positions(
       '11111111-1111-1111-1111-111111111111',
       '[{"id":"cccccccc-0000-4000-8000-000000000002","x":10,"y":10}]'::jsonb
     ) $$,
  'KR050',
  'match_not_found: cccccccc-0000-4000-8000-000000000002',
  'un cruce de otro torneo no se puede mover desde acá'
);

select throws_ok(
  $$ select public.save_match_positions('99999999-9999-9999-9999-999999999999','[]'::jsonb) $$,
  'KR007',
  'tournament_not_found: 99999999-9999-9999-9999-999999999999',
  'un torneo inexistente responde KR007'
);

select set_config('request.jwt.claims','{"sub":"bbbbbbbb-2222-2222-2222-222222222222","role":"authenticated"}',true);

select throws_ok(
  $$ select public.save_match_positions(
       '11111111-1111-1111-1111-111111111111',
       '[{"id":"cccccccc-0000-4000-8000-000000000001","x":10,"y":10}]'::jsonb
     ) $$,
  'KR013',
  'tournament_not_editable: 11111111-1111-1111-1111-111111111111',
  'quien no administra no mueve nodos'
);

reset role;
select set_config('request.jwt.claims','',true);
set local role anon;

select throws_ok(
  $$ select public.save_match_positions('11111111-1111-1111-1111-111111111111','[]'::jsonb) $$,
  '42501',
  null,
  'anon no puede mover nodos'
);

-- El generador reparte el layout: los cruces no quedan todos en el mismo punto.
reset role;
select set_config('request.jwt.claims','',true);
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"aaaaaaaa-1111-1111-1111-111111111111","role":"authenticated"}',true);

select is(
  (select public.generate_fixture('11111111-1111-1111-1111-111111111111', true)),
  7,
  'cuatro equipos en grupos + playoff generan seis cruces de grupo y la final'
);

select ok(
  (select count(distinct (m.position_x, m.position_y)) from public.matches m
   where m.tournament_id = '11111111-1111-1111-1111-111111111111') > 1,
  'el layout inicial reparte los cruces en el mapa'
);

select * from finish();
rollback;
