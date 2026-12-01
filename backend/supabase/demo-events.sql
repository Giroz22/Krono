-- ---------------------------------------------------------------------------
-- Hechos de partido (para que las estadísticas tengan qué contar)
-- ---------------------------------------------------------------------------
-- Tres partidos del fixture con goles, una falta y una expulsión. Se insertan directo porque la
-- demo corre como `postgres`: las RPC validan reloj y marcador, y acá lo que hace falta es el dato.

do $$
declare
  v_match record;
  v_home_player uuid;
  v_away_player uuid;
begin
  for v_match in
    select * from public.matches
    where tournament_id = 'c0000000-0000-4000-8000-000000000001'
      and home_team_id is not null and away_team_id is not null
    order by round, slot
    limit 3
  loop
    select id into v_home_player from public.players where team_id = v_match.home_team_id limit 1;
    select id into v_away_player from public.players where team_id = v_match.away_team_id limit 1;

    insert into public.match_events (match_id, tournament_id, kind, team_id, player_id, period, clock_ms)
    values (v_match.id, v_match.tournament_id, 'goal', v_match.home_team_id, v_home_player, 1, 120000);

    if v_away_player is not null then
      insert into public.match_events (match_id, tournament_id, kind, team_id, player_id, period, clock_ms)
      values (v_match.id, v_match.tournament_id, 'goal', v_match.away_team_id, v_away_player, 1, 240000);

      insert into public.match_events (
        match_id, tournament_id, kind, team_id, player_id, period, clock_ms,
        offense_code, is_expulsion, expulsion_minutes
      ) values (
        v_match.id, v_match.tournament_id, 'foul', v_match.away_team_id, v_away_player, 2, 600000,
        '16.3.13', true, 2
      );
    end if;
  end loop;
end $$;
