-- ---------------------------------------------------------------------------
-- Hechos de partido (para que las estadísticas tengan qué contar)
-- ---------------------------------------------------------------------------
-- Tres partidos del fixture con goles, una falta y una expulsión, y **terminados**: la tabla de
-- posiciones solo cuenta lo jugado, así que sin esto la demo mostraría una tabla en cero. Se insertan
-- directo porque la demo corre como `postgres`: las RPC validan reloj y marcador, y acá lo que hace
-- falta es el dato.

do $$
declare
  v_match record;
  v_home_player uuid;
  v_away_player uuid;
  v_index int := 0;
  g int;
begin
  for v_match in
    select * from public.matches
    where tournament_id = 'c0000000-0000-4000-8000-000000000001'
      and home_team_id is not null and away_team_id is not null
    order by round, slot
    limit 3
  loop
    v_index := v_index + 1;
    select id into v_home_player from public.players where team_id = v_match.home_team_id limit 1;
    select id into v_away_player from public.players where team_id = v_match.away_team_id limit 1;

    insert into public.match_events (match_id, tournament_id, kind, team_id, player_id, period, clock_ms)
    values (v_match.id, v_match.tournament_id, 'goal', v_match.home_team_id, v_home_player, 1, 120000);

    -- Marcadores distintos para que la tabla tenga algo que ordenar: un empate y dos victorias.
    for g in 1 .. (v_index - 1) loop
      insert into public.match_events (match_id, tournament_id, kind, team_id, player_id, period, clock_ms)
      values (v_match.id, v_match.tournament_id, 'goal', v_match.home_team_id, v_home_player, 2, 1560000 + g * 1000);
    end loop;

    if v_away_player is not null then
      insert into public.match_events (match_id, tournament_id, kind, team_id, player_id, period, clock_ms)
      values (v_match.id, v_match.tournament_id, 'goal', v_match.away_team_id, v_away_player, 1, 240000);

      insert into public.match_events (
        match_id, tournament_id, kind, team_id, player_id, period, clock_ms,
        offense_code, is_expulsion, expulsion_minutes
      ) values (
        v_match.id, v_match.tournament_id, 'foul', v_match.away_team_id, v_away_player, 2, 1680000,
        '16.3.13', true, 2
      );
    end if;

    update public.matches m
       set clock_state = 'finished',
           period = 2,
           started_at = now() - interval '45 minutes',
           finished_at = now() - interval '5 minutes',
           -- Dos períodos jugados completos: 30 minutos de juego en 40 de pared, con el entretiempo
           -- y las pausas adentro.
           elapsed_ms = 30 * 60 * 1000,
           period_started_ms = 15 * 60 * 1000
     where m.id = v_match.id;
  end loop;
end $$;
