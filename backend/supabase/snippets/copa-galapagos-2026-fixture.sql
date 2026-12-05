-- Krono · Copa Galápagos 2026 — cuadro del 5 de diciembre
--
-- NO se ejecuta solo: es **dato**, no esquema, así que no viaja como migración. Se corre a mano en
-- el SQL Editor del proyecto hospedado (o por `psql` con la cadena del proyecto) **como owner**.
-- La Data API no sirve: el snippet escribe por las RPC del canva, que piden sesión.
--
-- Qué arma, sobre el torneo que ya existe en producción (`slug = 'copa-galapagos'`, formato
-- `custom`), según la imagen del fixture oficial:
--
--   * Fase de grupos A y B: 2 partidos por equipo, canchas 1 y 2, turnos de 30 min de 12:30 a 14:30.
--   * Semifinales cruzadas (1.º A vs 2.º B y 1.º B vs 2.º A), 14:30 en las dos canchas.
--   * Gran final 15:00 en cancha 1 y tercer puesto 15:00 en cancha 2. Los dos lados del tercer
--     puesto quedan «por definir»: la base guarda orígenes de ganador, no de perdedor.
--   * Sin amistosos: la cancha 1 y 2 quedan libres al final del día (decisión del organizador).
--   * **Grupo Junior**: mini torneo interno, todos contra todos entre equipos que no juegan contra A ni B,
--     en la cancha 3 y en paralelo. Cómo termina ese mini torneo queda pendiente: acá solo se siembra
--     el round robin, sin final y sin cruce contra A/B (docs/SCOPE-V1.md §11).
--
-- Decisiones del script:
--   * **Actúa como el organizador.** Las RPC del canva exigen `app.can_manage_tournament`, que mira
--     `auth.uid()`. Como el editor corre sin sesión, se inyecta el `owner_id` del torneo en las
--     claims de la transacción. No se reimplementan permisos ni se escriben partidos a mano: se pasa
--     por las mismas puertas que la pantalla.
--   * **Idempotente por guardia, no por parche.** Si el torneo ya tiene cualquier partido, aborta
--     entero con un mensaje: este snippet siembra el cuadro vacío, no lo repara.
--   * **Los tiempos no se tocan: mandan los del torneo.** El hueco de cada turno se calcula con la
--     misma fórmula que la pantalla —dos períodos + entretiempo + margen administrativo— así que el
--     cuadro sigue la información registrada (7/2/7 = turno de 23 minutos) sin números escritos a
--     mano.
--   * **La grilla sale del día declarado.** Hora y turno se calculan desde
--     `tournament_days.day + starts_at`, no de una fecha escrita acá: el mismo snippet sirve en
--     local y en la nube, y cambiar el día del torneo en la pantalla no lo desincroniza.
--   * **El mini torneo interno es una constante.** `v_group_c_teams` se crea si no existe y el round robin usa el
--     mismo método del círculo que el motor del fixture. Cambiar la cantidad de equipos de C es
--     cambiar esa lista; si los cruces no entran en la ventana del día, el script aborta con el
--     motivo en vez de dejar partidos sin horario.
--   * **La cancha 3 se agrega por `set_tournament_courts`**, junto a las dos existentes: la función
--     desactiva lo que no recibe, así que la lista va completa.
--   * **El agrupador se llama «Grupo Junior»** (decisión del organizador, 5/12): el mini torneo es el
--     grupo C del papel, pero en el canva lleva ese nombre, que ya existía en el torneo. Si no
--     existiera, la guardia de nombre único no molesta: se crea con `create_custom_group`.

do $$
declare
  -- Equipos del mini torneo interno (agrupador «Grupo Junior»). Son 4, igual que A y B.
  v_group_c_teams text[] := array['Equipo 9', 'Equipo 10', 'Equipo 11', 'Equipo 12'];
  v_slot interval;
  v_tournament public.tournaments;
  v_start timestamp;
  v_end timestamp;
  v_c1 uuid;
  v_c2 uuid;
  v_c3 uuid;
  v_group_a uuid;
  v_group_b uuid;
  v_group_c uuid;
  v_sf1 uuid;
  v_sf2 uuid;
  v_home uuid;
  v_away uuid;
  v_name text;
  v_match record;
  v_i int := 0;
begin
  select * into v_tournament
  from public.tournaments t
  where t.slug = 'copa-galapagos';

  if not found then
    raise exception 'tournament_not_found: no existe el torneo con slug copa-galapagos';
  end if;

  if v_tournament.format <> 'custom' then
    raise exception 'fixture_not_custom: el torneo no está en formato personalizado';
  end if;

  if exists (
    select 1 from public.matches m where m.tournament_id = v_tournament.id
  ) then
    raise exception 'fixture_exists: el torneo ya tiene partidos; este snippet solo siembra un cuadro vacío';
  end if;

  -- Las RPC validan contra `auth.uid()`: se actúa como el dueño del torneo.
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', v_tournament.owner_id, 'role', 'authenticated')::text,
    true
  );

  -- --- Ventana del día --------------------------------------------------------------------------
  select d.day + d.starts_at, d.day + d.ends_at
    into v_start, v_end
  from public.tournament_days d
  where d.tournament_id = v_tournament.id
  order by d.day
  limit 1;

  if v_start is null then
    raise exception 'schedule_missing: el torneo no tiene días de juego declarados';
  end if;

  -- --- Hueco de cada turno: el que declara el torneo --------------------------------------------
  v_slot := make_interval(
    mins => 2 * coalesce(v_tournament.period_minutes, 15)
          + coalesce(v_tournament.intermission_minutes, 3)
          + coalesce(v_tournament.slot_buffer_minutes, 5)
  );

  -- --- Canchas: la 3 es del mini torneo interno -------------------------------------------------
  perform public.set_tournament_courts(
    v_tournament.id, '["Cancha 1", "Cancha 2", "Cancha 3"]'::jsonb
  );

  select id into v_c1 from public.tournament_courts
   where tournament_id = v_tournament.id and name = 'Cancha 1';
  select id into v_c2 from public.tournament_courts
   where tournament_id = v_tournament.id and name = 'Cancha 2';
  select id into v_c3 from public.tournament_courts
   where tournament_id = v_tournament.id and name = 'Cancha 3';

  -- --- Agrupadores del canva --------------------------------------------------------------------
  select id into v_group_a from public.custom_groups
   where tournament_id = v_tournament.id and title = 'Grupo A';
  if v_group_a is null then
    v_group_a := public.create_custom_group(v_tournament.id, 'Grupo A');
  end if;

  select id into v_group_b from public.custom_groups
   where tournament_id = v_tournament.id and title = 'Grupo B';
  if v_group_b is null then
    v_group_b := public.create_custom_group(v_tournament.id, 'Grupo B');
  end if;

  select id into v_group_c from public.custom_groups
   where tournament_id = v_tournament.id and title = 'Grupo Junior';
  if v_group_c is null then
    v_group_c := public.create_custom_group(v_tournament.id, 'Grupo Junior');
  end if;

  -- --- Equipos del Grupo Junior (se crean solo si faltan) ----------------------------------------
  foreach v_name in array v_group_c_teams loop
    select t.id into v_away from public.teams t
     where t.tournament_id = v_tournament.id and lower(t.name) = lower(v_name);

    if v_away is null then
      v_away := (
        public.create_team(p_tournament_id => v_tournament.id, p_name => v_name)
      ).id;
    end if;
  end loop;

  -- --- Fase de grupos A y B: 2 partidos por equipo, un turno por fecha --------------------------
  -- Turno = columna del canva y hora de inicio: 12:30 el 1, 13:00 el 2, 13:30 el 3, 14:00 el 4.
  for v_match in
    select *
    from (values
      (1::smallint, 'Equipo 1', 'Equipo 2', 'Grupo A', 1::smallint),
      (1::smallint, 'Equipo 5', 'Equipo 6', 'Grupo B', 2::smallint),
      (2::smallint, 'Equipo 3', 'Equipo 4', 'Grupo A', 1::smallint),
      (2::smallint, 'Equipo 7', 'Equipo 8', 'Grupo B', 2::smallint),
      (3::smallint, 'Equipo 1', 'Equipo 3', 'Grupo A', 1::smallint),
      (3::smallint, 'Equipo 5', 'Equipo 7', 'Grupo B', 2::smallint),
      (4::smallint, 'Equipo 2', 'Equipo 4', 'Grupo A', 1::smallint),
      (4::smallint, 'Equipo 6', 'Equipo 8', 'Grupo B', 2::smallint)
    ) as x (turno, home_name, away_name, group_title, court_position)
    order by x.turno, x.court_position
  loop
    select t.id into v_home from public.teams t
     where t.tournament_id = v_tournament.id and t.name = v_match.home_name;
    select t.id into v_away from public.teams t
     where t.tournament_id = v_tournament.id and t.name = v_match.away_name;

    if v_home is null or v_away is null then
      raise exception 'team_not_found: % vs %', v_match.home_name, v_match.away_name;
    end if;

    perform public.create_custom_match(
      v_tournament.id,
      v_match.turno,
      v_home,
      v_away,
      null,
      case v_match.court_position when 1 then v_c1 else v_c2 end,
      v_start + ((v_match.turno - 1) * v_slot),
      case v_match.group_title when 'Grupo A' then v_group_a else v_group_b end
    );
  end loop;

  -- --- Semifinales cruzadas: 1.º A vs 2.º B y 1.º B vs 2.º A ------------------------------------
  v_sf1 := public.create_custom_match(
    v_tournament.id, 5::smallint,
    p_title => 'Semifinal 1',
    p_court_id => v_c1,
    p_scheduled_at => v_start + (4 * v_slot),
    p_home_source_group_id => v_group_a,
    p_home_source_group_position => 1::smallint,
    p_away_source_group_id => v_group_b,
    p_away_source_group_position => 2::smallint
  );

  v_sf2 := public.create_custom_match(
    v_tournament.id, 5::smallint,
    p_title => 'Semifinal 2',
    p_court_id => v_c2,
    p_scheduled_at => v_start + (4 * v_slot),
    p_home_source_group_id => v_group_b,
    p_home_source_group_position => 1::smallint,
    p_away_source_group_id => v_group_a,
    p_away_source_group_position => 2::smallint
  );

  -- --- Finales: gran final y tercer puesto ------------------------------------------------------
  perform public.create_custom_match(
    v_tournament.id, 6::smallint,
    p_title => 'Gran Final',
    p_court_id => v_c1,
    p_scheduled_at => v_start + (5 * v_slot),
    p_home_source_match_id => v_sf1,
    p_away_source_match_id => v_sf2
  );

  -- Tercer puesto: el perdedor de cada semifinal. `loser` es el desempate del origen, así que la
  -- base lo guarda y el mapa dibuja las dos líneas igual que en la final.
  perform public.create_custom_match(
    v_tournament.id, 6::smallint,
    p_title => 'Tercer puesto',
    p_court_id => v_c2,
    p_scheduled_at => v_start + (5 * v_slot),
    p_home_source_match_id => v_sf1,
    p_home_source_outcome => 'loser',
    p_away_source_match_id => v_sf2,
    p_away_source_outcome => 'loser'
  );

  -- --- Grupo Junior: todos contra todos en la cancha 3, en paralelo a A y B ----------------------
  -- El método del círculo es el mismo que usa el generador del fixture. Cada cruce ocupa un turno
  -- de la cancha 3 desde el inicio del día, así que la columna del canva también es el turno.
  for v_match in
    select r.home, r.away
    from app.round_robin_rounds(
      (select array_agg(t.id order by t.name)
         from public.teams t
        where t.tournament_id = v_tournament.id
          and t.name = any (v_group_c_teams))
    ) r
    order by r.round_no, r.slot_no
  loop
    if v_start + (v_i * v_slot) >= v_end then
      raise exception 'grupo_c_no_entra: % cruces no entran en la ventana del día', v_i + 1;
    end if;

    perform public.create_custom_match(
      v_tournament.id,
      (1 + v_i)::smallint,
      v_match.home,
      v_match.away,
      null,
      v_c3,
      v_start + (v_i * v_slot),
      v_group_c
    );
    v_i := v_i + 1;
  end loop;

  -- --- Numeración: el número sigue el reloj, no el orden de carga ---------------------------------
  -- Se corre con un desvío porque el índice único es `(torneo, custom_number)`: renumerar en una
  -- sola pasada chocaría contra el número que todavía no se movió.
  if (select count(*) from public.matches m where m.tournament_id = v_tournament.id) > 900 then
    raise exception 'too_many_matches: la renumeración con desvío no admite más de 900 cruces';
  end if;

  update public.matches m
     set custom_number = m.custom_number + 1000
   where m.tournament_id = v_tournament.id;

  update public.matches m
     set custom_number = o.number
    from (
      select m.id,
             row_number() over (order by m.round, c.position nulls last, m.slot) as number
      from public.matches m
      left join public.tournament_courts c on c.id = m.court_id
      where m.tournament_id = v_tournament.id
    ) o
   where m.id = o.id;

  perform set_config('request.jwt.claims', '', true);
end;
$$;

-- Control: los cruces quedaron con hora, cancha y agrupador, y ninguno se pisa.
select
  m.round as turno,
  to_char(m.scheduled_at, 'HH24:MI') as hora,
  c.name as cancha,
  coalesce(m.title, '') as titulo,
  coalesce(ht.name, 'por definir') as local,
  coalesce(at.name, 'por definir') as visitante,
  coalesce(g.title, '') as agrupador
from public.matches m
join public.tournaments t on t.id = m.tournament_id
left join public.tournament_courts c on c.id = m.court_id
left join public.teams ht on ht.id = m.home_team_id
left join public.teams at on at.id = m.away_team_id
left join public.custom_groups g on g.id = m.custom_group_id
where t.slug = 'copa-galapagos'
order by m.round, c.position, m.slot;

-- ---------------------------------------------------------------------------
-- Deshacer (descomentar solo antes del primer partido)
-- ---------------------------------------------------------------------------
-- Borra el cuadro entero del torneo para volver a sembrarlo con otra lista de equipos del Grupo Junior.
-- Después del primer partido **no**: hay resultados y reloj, y el cuadro se corrige desde el canva,
-- cruce por cruce.
--
-- delete from public.matches m
--  using public.tournaments t
--  where t.id = m.tournament_id
--    and t.slug = 'copa-galapagos';
