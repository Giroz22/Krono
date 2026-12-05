-- Krono · un cruce jugado se puede borrar, pero solo por quien administra el torneo
-- Alcance: la puerta de borrado del cuadro personalizado. Ninguna tabla nueva.
--
-- Normativo:
--   * docs/SCOPE-V1.md §11 — el cuadro personalizado lo arma y lo mantiene quien administra el
--     torneo; borrar un cruce no es editar un resultado.
--
-- Pedido del usuario (5/12): «la idea es que se permita también eliminarlo pero solo por los
-- admins». Hasta acá `delete_custom_match` rechazaba con `KR051` cualquier cruce con marcador o con
-- el reloj fuera de `idle`, así que los partidos de prueba de una cancha quedaban en el mapa para
-- siempre. El torneo de la Copa Galápagos tenía cinco cruces de la cancha 3 en ese estado.
--
-- Decisiones:
--   * **El permiso no cambia**: dueño, staff `admin` y administración de plataforma
--     (`app.can_manage_tournament`, `KR013`). «Solo los admins» es exactamente esa puerta.
--   * **El reloj vivo sigue frenando** (`KR051`): un partido corriendo o pausado no se borra
--     mientras se juega. Terminado, sí.
--   * **Lo que otro cruce ya usa, no se borra** (`KR089`): si el partido alimenta —como ganador,
--     perdedor o posición de su agrupador— a un cruce que ya arrancó, borrarlo dejaría un resultado
--     sin origen. La salida es resolver primero ese cruce.
--   * **El mapa vuelve a quedar coherente**: los lados que salían de este partido (o de su
--     agrupador, que dejó de estar completo) vuelven a «Por definir» y después se resuelve el cuadro
--     con lo que queda (`app.resolve_bracket_core`). Un ganador de un partido que ya no existe no se
--     sostiene. Una elección hecha a mano en un cruce sin origen no se toca.
--   * **Se va con todo lo suyo**: las jugadas cuelgan de la fila con `on delete cascade`, igual que
--     antes; el marcador desaparece con el partido.
--
-- Códigos de error: se reusa `KR051` para el partido en juego y se suma `KR089 match_result_in_use`
-- para el cruce que ya alimentó a otro jugado o en juego.

-- ---------------------------------------------------------------------------
-- 1. Borrado de un cruce personalizado
-- ---------------------------------------------------------------------------

/**
 * Borra un cruce personalizado.
 *
 * Sin empezar, se borra como siempre. Jugado (el reloj efectivo lo cerró), también: la mesa a veces
 * carga partidos de prueba y el organizador tiene que poder limpiarlos. En juego, no (`KR051`), y
 * tampoco si otro cruce ya arrancó con lo que este decidió (`KR089`).
 */
create or replace function public.delete_custom_match(p_match_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_match public.matches;
  v_state public.match_clock_state;
  v_dependents int;
begin
  if v_actor is null or not exists (select 1 from public.profiles p where p.id = v_actor) then
    raise exception 'not_authenticated' using errcode = 'KR012';
  end if;

  select * into v_match from public.matches m where m.id = p_match_id for update;
  if not found then
    raise exception 'match_not_found: %', p_match_id using errcode = 'KR050';
  end if;

  if v_match.phase <> 'custom' then
    raise exception 'match_not_custom: %', p_match_id using errcode = 'KR045';
  end if;

  if not app.can_manage_tournament(v_match.tournament_id) then
    raise exception 'tournament_not_editable: %', v_match.tournament_id using errcode = 'KR013';
  end if;

  -- El reloj manda: en juego no se borra, ni con permiso de administración. Terminado sí, aunque la
  -- fila todavía diga `running` porque nadie materializó el cierre.
  select eff.clock_state into v_state from app.match_effective(v_match) eff;
  if v_state in ('running', 'paused') then
    raise exception 'match_live: %', p_match_id using errcode = 'KR051';
  end if;

  -- ¿Alguien ya arrancó con lo que este partido decidió? Un cruce que todavía no empezó se puede
  -- limpiar; uno que ya se jugó guarda un resultado y no puede quedarse sin origen.
  select count(*)::int into v_dependents
  from public.matches d
  cross join lateral app.match_effective(d) deff
  where d.tournament_id = v_match.tournament_id
    and d.id <> p_match_id
    and (
      d.home_source_match_id = p_match_id
      or d.away_source_match_id = p_match_id
      or (
        v_match.custom_group_id is not null
        and (
          d.home_source_group_id = v_match.custom_group_id
          or d.away_source_group_id = v_match.custom_group_id
        )
      )
    )
    and deff.clock_state <> 'idle';

  if v_dependents > 0 then
    raise exception 'match_result_in_use: %', p_match_id using errcode = 'KR089';
  end if;

  -- Los lados que salían de este partido o de su agrupador vuelven a «Por definir»: el mapa no
  -- puede sostener un clasificado sin origen. Se vacía solo lo que tenía equipo.
  update public.matches d
     set home_team_id = null
   where d.tournament_id = v_match.tournament_id
     and d.home_team_id is not null
     and (
       d.home_source_match_id = p_match_id
       or (
         v_match.custom_group_id is not null
         and d.home_source_group_id = v_match.custom_group_id
       )
     );

  update public.matches d
     set away_team_id = null
   where d.tournament_id = v_match.tournament_id
     and d.away_team_id is not null
     and (
       d.away_source_match_id = p_match_id
       or (
         v_match.custom_group_id is not null
         and d.away_source_group_id = v_match.custom_group_id
       )
     );

  delete from public.matches m where m.id = p_match_id;

  -- Y se resuelve otra vez con lo que queda: si el agrupador sigue completo sin este partido, sus
  -- posiciones se vuelven a llenar solas.
  perform app.resolve_bracket_core(v_match.tournament_id);
end;
$$;

comment on function public.delete_custom_match(uuid) is
  'Borra un cruce personalizado sin empezar, o un partido ya terminado, siempre que quien llame administre el torneo. En juego se rechaza (KR051) y, si otro cruce ya arrancó con lo que este decidió, también (KR089). Vacía los lados que salían de él y vuelve a resolver el cuadro. Errores: KR012, KR050, KR045, KR013, KR051, KR089. docs/SCOPE-V1.md §11.';

revoke all on function public.delete_custom_match(uuid) from public, anon;
grant execute on function public.delete_custom_match(uuid) to authenticated;
