-- Krono · el cuadro se resuelve solo cuando el resultado existe
-- Alcance: la tabla de un agrupador ordenada por los criterios del torneo, el llenado de los lados
-- con origen (ganador/perdedor de un cruce, posición de un agrupador) y el disparador que lo corre
-- al terminar un partido. Ninguna tabla nueva.
--
-- Normativo:
--   * docs/SCOPE-V1.md §11 — hasta acá la resolución era **manual**: «la base guarda la procedencia y
--     la dibuja; resolver el lado es trabajo del organizador». El organizador pidió lo contrario
--     (5/12): cuando terminan los partidos de un grupo, la semifinal ya tiene que decir qué equipos
--     juegan.
--   * docs/SCOPE-V1.md §3 — la tabla se ordena con los criterios que el torneo configura
--     (`standings_order`) y el `sorteo` **no** lo hace el sistema: si los criterios no alcanzan, el
--     empate queda como empate.
--   * docs/SCOPE-V1.md §11 — «el origen se conserva cuando después se resuelve el equipo»: el equipo
--     es la resolución y el origen la procedencia; llenar uno no borra el otro.
--
-- Decisiones:
--   * **Solo se llena lo vacío.** Un lado que ya tiene equipo no se toca nunca: si el organizador
--     lo eligió a mano (o lo corrigió), la corrección manda. El sistema completa, no sobreescribe.
--   * **Un empate no se inventa.** Un cruce con el marcador igual no tiene ganador ni perdedor, y una
--     posición de grupo que los criterios no separan tampoco: en los dos casos el lado queda «Por
--     definir» para que lo resuelva una persona. El sistema nunca elige por sorteo.
--   * **El agrupador se resuelve cuando terminó entero.** Mientras quede un partido abierto en el
--     grupo, las posiciones todavía pueden cambiar: no se publica un clasificado provisorio.
--   * **El orden de la tabla es el mismo del frontend.** `app.rank_block` es el port de
--     `rankStandings`: un criterio por vez, cortando en bloques iguales y volviendo a empezar dentro
--     de cada bloque con el criterio siguiente; el head-to-head es una mini tabla entre los
--     empatados y el `sorteo` no desempata. Sin esa equivalencia el mapa podría mostrar un equipo
--     distinto del que muestra POSICIONES.
--   * **Los goles se cuentan como los cuenta la tabla**: eventos de gol no anulados, no las columnas
--     `home_score`/`away_score`. Son la misma fuente que ve el público y la mesa.
--   * **El disparador no reescribe el estado del reloj.** Va sobre `update of clock_state` y solo
--     cuando el partido queda `finished`, y la resolución escribe equipos (no reloj), así que no se
--     vuelve a disparar: no hay recursión.
--   * **Alcance: fase `custom`.** Los formatos automáticos resuelven sus cruces con siembras
--     (`home_label`) y su propio camino; tocarlos acá cambiaría dos motores a la vez.
--
-- Códigos de error:
--   KR012  not_authenticated       — no hay sesión, o el actor no tiene perfil
--   KR013  tournament_not_editable — hay sesión, pero no administra este torneo
--   KR007  tournament_not_found    — el torneo no existe

-- ---------------------------------------------------------------------------
-- 1. Números crudos de un agrupador (la tabla que ve el organizador, por agrupador)
-- ---------------------------------------------------------------------------

-- `public.standings` agrupa por `group_name`, que en el formato personalizado es nulo: la tabla del
-- agrupador hay que calcularla por `custom_group_id`, que es lo que el canva llama grupo.
create or replace function app.custom_group_totals(p_tournament_id uuid, p_group_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with rules as (
    select t.points_win, t.points_draw, t.points_loss
    from public.tournaments t
    where t.id = p_tournament_id
  ),
  scored as (
    select
      m.home_team_id as home_team_id,
      m.away_team_id as away_team_id,
      (select count(*)::int from public.match_events e
        where e.match_id = m.id and e.kind = 'goal'
          and e.annulled_at is null and e.team_id = m.home_team_id) as home_goals,
      (select count(*)::int from public.match_events e
        where e.match_id = m.id and e.kind = 'goal'
          and e.annulled_at is null and e.team_id = m.away_team_id) as away_goals
    from public.matches m
    where m.tournament_id = p_tournament_id
      and m.custom_group_id = p_group_id
      and m.clock_state = 'finished'
      and m.home_team_id is not null
      and m.away_team_id is not null
  ),
  sides as (
    select home_team_id as team_id, home_goals as goals_for, away_goals as goals_against from scored
    union all
    select away_team_id as team_id, away_goals as goals_for, home_goals as goals_against from scored
  ),
  totals as (
    select
      s.team_id,
      count(*)::int as played,
      count(*) filter (where s.goals_for > s.goals_against)::int as won,
      count(*) filter (where s.goals_for = s.goals_against)::int as drawn,
      count(*) filter (where s.goals_for < s.goals_against)::int as lost,
      sum(s.goals_for)::int as goals_for,
      sum(s.goals_against)::int as goals_against,
      (sum(s.goals_for) - sum(s.goals_against))::int as goal_difference
    from sides s
    group by s.team_id
  )
  select coalesce(
    jsonb_object_agg(
      t.team_id::text,
      jsonb_build_object(
        'played', t.played,
        'won', t.won,
        'drawn', t.drawn,
        'lost', t.lost,
        'goals_for', t.goals_for,
        'goals_against', t.goals_against,
        'goal_difference', t.goal_difference,
        'points', t.won * r.points_win + t.drawn * r.points_draw + t.lost * r.points_loss
      )
    ),
    '{}'::jsonb
  )
  from totals t cross join rules r;
$$;

comment on function app.custom_group_totals(uuid, uuid) is
  'Números de la tabla de un agrupador del canva (jugados, ganados, goles y puntos) calculados desde los goles no anulados de sus partidos terminados. docs/SCOPE-V1.md §3 y §11.';

revoke all on function app.custom_group_totals(uuid, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. El orden de la tabla: el mismo algoritmo que la pantalla
-- ---------------------------------------------------------------------------

-- Los criterios que la base entiende, en el orden por defecto. Un criterio desconocido se descarta,
-- igual que en `parseStandingsOrder`.
create or replace function app.ranking_criteria(p_order text[])
returns text[]
language sql
immutable
as $$
  select coalesce(
    (
      select array_agg(criterion order by position)
      from unnest(coalesce(p_order, '{}'::text[])) with ordinality as item (criterion, position)
      where criterion in (
        'points', 'goal_difference', 'goals_for', 'goals_against', 'head_to_head', 'draw'
      )
    ),
    array['points', 'goal_difference', 'goals_for', 'goals_against', 'head_to_head', 'draw']
  );
$$;

comment on function app.ranking_criteria(text[]) is
  'Filtra los criterios de desempate que la base entiende y cae al orden por defecto si no queda ninguno. Espejo de parseStandingsOrder. docs/SCOPE-V1.md §3.';

revoke all on function app.ranking_criteria(text[]) from public, anon, authenticated;

/**
 * Mini tabla de los partidos jugados **entre** los equipos de un bloque.
 *
 * Devuelve puntos, diferencia y goles a favor en ese orden: es lo que dice el reglamento cuando
 * habla de «resultado entre los equipos empatados», y lo que sigue el criterio siguiente si no
 * alcanza.
 */
create or replace function app.head_to_head_key(
  p_block uuid[],
  p_results jsonb,
  p_points jsonb,
  p_team uuid
)
returns jsonb
language sql
immutable
as $$
  with games as (
    select
      (item ->> 'home')::uuid as home_team_id,
      (item ->> 'away')::uuid as away_team_id,
      (item ->> 'home_goals')::int as home_goals,
      (item ->> 'away_goals')::int as away_goals
    from jsonb_array_elements(coalesce(p_results, '[]'::jsonb)) as item
    where (item ->> 'home')::uuid = any (p_block)
      and (item ->> 'away')::uuid = any (p_block)
  ),
  mine as (
    select p_team as team_id, games.home_goals as goals_for, games.away_goals as goals_against
    from games where games.home_team_id = p_team
    union all
    select p_team as team_id, games.away_goals as goals_for, games.home_goals as goals_against
    from games where games.away_team_id = p_team
  )
  select jsonb_build_array(
    coalesce(sum(
      case
        when mine.goals_for > mine.goals_against then (p_points ->> 'win')::int
        when mine.goals_for = mine.goals_against then (p_points ->> 'draw')::int
        else (p_points ->> 'loss')::int
      end
    ), 0),
    coalesce(sum(mine.goals_for - mine.goals_against), 0),
    coalesce(sum(mine.goals_for), 0)
  )
  from mine;
$$;

comment on function app.head_to_head_key(uuid[], jsonb, jsonb, uuid) is
  'Puntos, diferencia y goles a favor de un equipo en la mini tabla de los partidos jugados contra los demás equipos del bloque empatado. Espejo de headToHeadKeys. docs/SCOPE-V1.md §3.';

revoke all on function app.head_to_head_key(uuid[], jsonb, jsonb, uuid)
  from public, anon, authenticated;

/**
 * Ordena un bloque de equipos con los criterios del torneo.
 *
 * Port de `rankStandings`: se aplica **un** criterio, se corta el resultado en bloques que quedaron
 * iguales y se vuelve a empezar dentro de cada bloque con el criterio siguiente. El `sorteo` no
 * desempata: pasa al criterio siguiente y, si no queda ninguno, el bloque queda como está.
 *
 * Devuelve `[{team_id, decided}]` en orden. `decided` dice si el puesto quedó separado: un equipo
 * dentro de un bloque que ningún criterio pudo abrir no está decidido, y ahí el sistema no elige.
 */
create or replace function app.rank_block(
  p_ids uuid[],
  p_totals jsonb,
  p_results jsonb,
  p_points jsonb,
  p_criteria text[]
)
returns jsonb
language plpgsql
immutable
as $$
declare
  v_criteria text[] := coalesce(p_criteria, '{}');
  v_criterion text;
  v_keys jsonb := '{}'::jsonb;
  v_ordered uuid[];
  v_result jsonb := '[]'::jsonb;
  v_run uuid[] := '{}';
  v_prev text;
  v_id uuid;
  v_key text;
  v_count int := coalesce(array_length(p_ids, 1), 0);
begin
  if v_count = 0 then
    return '[]'::jsonb;
  end if;

  -- Sin criterios (o con el bloque ya separado) no hay nada más que decidir: un bloque de uno está
  -- decidido; uno de varios, empatado.
  if array_length(v_criteria, 1) is null then
    select coalesce(jsonb_agg(jsonb_build_object('team_id', x, 'decided', v_count = 1) order by ord), '[]'::jsonb)
      into v_result
    from unnest(p_ids) with ordinality as t (x, ord);
    return v_result;
  end if;

  v_criterion := v_criteria[1];

  -- El sorteo no sortea: se saltea y el bloque sigue con el criterio siguiente.
  if v_criterion = 'draw' then
    return app.rank_block(p_ids, p_totals, p_results, p_points, v_criteria[2:]);
  end if;

  foreach v_id in array p_ids loop
    v_keys := jsonb_set(
      v_keys,
      array[v_id::text],
      case
        when v_criterion = 'head_to_head'
          then app.head_to_head_key(p_ids, p_results, p_points, v_id)
        else jsonb_build_array(
          coalesce((p_totals -> v_id::text ->> v_criterion)::numeric, 0)
        )
      end
    );
  end loop;

  select array_agg(x order by v_keys -> x::text desc, x)
    into v_ordered
  from unnest(p_ids) as x;

  v_prev := null;
  foreach v_id in array v_ordered loop
    v_key := (v_keys -> v_id::text)::text;

    if v_prev is not null and v_key is distinct from v_prev then
      v_result := v_result || case
        when array_length(v_run, 1) = 1 then jsonb_build_array(
          jsonb_build_object('team_id', v_run[1], 'decided', true)
        )
        else app.rank_block(v_run, p_totals, p_results, p_points, v_criteria[2:])
      end;
      v_run := '{}';
    end if;

    v_run := v_run || v_id;
    v_prev := v_key;
  end loop;

  if array_length(v_run, 1) > 0 then
    v_result := v_result || case
      when array_length(v_run, 1) = 1 then jsonb_build_array(
        jsonb_build_object('team_id', v_run[1], 'decided', true)
      )
      else app.rank_block(v_run, p_totals, p_results, p_points, v_criteria[2:])
    end;
  end if;

  return v_result;
end;
$$;

comment on function app.rank_block(uuid[], jsonb, jsonb, jsonb, text[]) is
  'Ordena un bloque de equipos aplicando un criterio por vez y recursando dentro de los bloques que quedan iguales; devuelve el orden y si cada puesto quedó decidido. Espejo de rankStandings. docs/SCOPE-V1.md §3.';

revoke all on function app.rank_block(uuid[], jsonb, jsonb, jsonb, text[])
  from public, anon, authenticated;

/**
 * Posiciones de un agrupador del canva.
 *
 * Los equipos que no jugaron ningún partido del agrupador todavía no tienen fila: la tabla se arma
 * con lo jugado, igual que `public.standings`.
 */
create or replace function app.custom_group_ranking(p_tournament_id uuid, p_group_id uuid)
returns table (pos int, team_id uuid, decided boolean)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_totals jsonb;
  v_results jsonb;
  v_points jsonb;
  v_criteria text[];
  v_ids uuid[];
  v_ordered jsonb;
begin
  select app.custom_group_totals(p_tournament_id, p_group_id) into v_totals;

  select coalesce(jsonb_agg(jsonb_build_object(
           'home', m.home_team_id,
           'away', m.away_team_id,
           'home_goals', (select count(*)::int from public.match_events e
              where e.match_id = m.id and e.kind = 'goal'
                and e.annulled_at is null and e.team_id = m.home_team_id),
           'away_goals', (select count(*)::int from public.match_events e
              where e.match_id = m.id and e.kind = 'goal'
                and e.annulled_at is null and e.team_id = m.away_team_id)
         )), '[]'::jsonb)
    into v_results
  from public.matches m
  where m.tournament_id = p_tournament_id
    and m.custom_group_id = p_group_id
    and m.clock_state = 'finished'
    and m.home_team_id is not null
    and m.away_team_id is not null;

  select jsonb_build_object('win', t.points_win, 'draw', t.points_draw, 'loss', t.points_loss),
         app.ranking_criteria(t.standings_order)
    into v_points, v_criteria
  from public.tournaments t
  where t.id = p_tournament_id;

  -- Orden estable de partida: por nombre, como el resto del producto.
  select array_agg(x.id order by t.name, x.id)
    into v_ids
  from (
    select (e.key)::uuid as id from jsonb_each(v_totals) as e
  ) x
  join public.teams t on t.id = x.id;

  if coalesce(array_length(v_ids, 1), 0) = 0 then
    return;
  end if;

  v_ordered := app.rank_block(v_ids, v_totals, v_results, v_points, v_criteria);

  return query
  select (ord)::int, (item ->> 'team_id')::uuid, (item ->> 'decided')::boolean
  from jsonb_array_elements(v_ordered) with ordinality as t (item, ord);
end;
$$;

comment on function app.custom_group_ranking(uuid, uuid) is
  'Posiciones de un agrupador del canva: orden por los criterios del torneo y aviso de qué puestos quedaron decididos. docs/SCOPE-V1.md §3 y §11.';

revoke all on function app.custom_group_ranking(uuid, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Qué equipo le toca a un lado
-- ---------------------------------------------------------------------------

/**
 * El equipo que resuelve un lado, si ya se sabe.
 *
 * Un origen por partido pide un cruce terminado **con ganador** (marcador distinto): del ganador o
 * del perdedor, según el desempate. Un origen por agrupador pide el grupo entero terminado y que la
 * posición esté decidida. En todos los casos, `null` significa «todavía no se sabe» y no se escribe
 * nada.
 */
create or replace function app.side_resolved_team(p_match public.matches, p_side text)
returns uuid
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_source_match uuid;
  v_outcome public.match_source_outcome;
  v_group uuid;
  v_position smallint;
  v_home_goals int;
  v_away_goals int;
  v_home uuid;
  v_away uuid;
  v_team uuid;
begin
  if p_side = 'home' then
    v_source_match := p_match.home_source_match_id;
    v_outcome := p_match.home_source_outcome;
    v_group := p_match.home_source_group_id;
    v_position := p_match.home_source_group_position;
  else
    v_source_match := p_match.away_source_match_id;
    v_outcome := p_match.away_source_outcome;
    v_group := p_match.away_source_group_id;
    v_position := p_match.away_source_group_position;
  end if;

  if v_source_match is not null then
    select
      m.home_team_id, m.away_team_id,
      (select count(*)::int from public.match_events e
        where e.match_id = m.id and e.kind = 'goal'
          and e.annulled_at is null and e.team_id = m.home_team_id),
      (select count(*)::int from public.match_events e
        where e.match_id = m.id and e.kind = 'goal'
          and e.annulled_at is null and e.team_id = m.away_team_id)
      into v_home, v_away, v_home_goals, v_away_goals
    from public.matches m
    where m.id = v_source_match
      and m.clock_state = 'finished';

    if not found or v_home is null or v_away is null or v_home_goals = v_away_goals then
      return null;
    end if;

    if v_outcome = 'loser' then
      return case when v_home_goals > v_away_goals then v_away else v_home end;
    end if;

    return case when v_home_goals > v_away_goals then v_home else v_away end;
  end if;

  if v_group is not null and v_position is not null then
    -- Mientras quede un partido abierto, la tabla todavía puede moverse.
    if exists (
      select 1 from public.matches g
      where g.custom_group_id = v_group
        and g.clock_state <> 'finished'
    ) then
      return null;
    end if;

    select r.team_id into v_team
    from app.custom_group_ranking(p_match.tournament_id, v_group) r
    where r.pos = v_position
      and r.decided;

    return v_team;
  end if;

  return null;
end;
$$;

comment on function app.side_resolved_team(public.matches, text) is
  'Equipo que resuelve un lado con origen (ganador/perdedor de un cruce terminado o posición de un agrupador terminado y decidido). Nulo mientras no se sepa; nunca adivina un empate. docs/SCOPE-V1.md §11.';

revoke all on function app.side_resolved_team(public.matches, text)
  from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. Resolver el cuadro
-- ---------------------------------------------------------------------------

/**
 * Completa los lados con origen que ya se saben.
 *
 * Recorre los cruces en orden de fecha y casilla (dos resoluciones simultáneas tocan las filas en el
 * mismo orden) y **solo llena lados vacíos**: lo que el organizador eligió a mano no se toca.
 * Devuelve cuántos lados completó.
 */
create or replace function app.resolve_bracket_core(p_tournament_id uuid)
returns int
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_match public.matches;
  v_home uuid;
  v_away uuid;
  v_resolved int := 0;
begin
  for v_match in
    select * from public.matches m
    where m.tournament_id = p_tournament_id
      and m.phase = 'custom'
    order by m.round, m.slot, m.id
  loop
    v_home := null;
    v_away := null;

    if v_match.home_team_id is null then
      v_home := app.side_resolved_team(v_match, 'home');
    end if;

    if v_match.away_team_id is null then
      v_away := app.side_resolved_team(v_match, 'away');
    end if;

    if v_home is null and v_away is null then
      continue;
    end if;

    update public.matches m
       set home_team_id = coalesce(v_home, m.home_team_id),
           away_team_id = coalesce(v_away, m.away_team_id)
     where m.id = v_match.id;

    v_resolved := v_resolved + (v_home is not null)::int + (v_away is not null)::int;
  end loop;

  return v_resolved;
end;
$$;

comment on function app.resolve_bracket_core(uuid) is
  'Completa los lados vacíos del cuadro personalizado cuyos orígenes ya se resolvieron. Nunca sobreescribe un equipo. docs/SCOPE-V1.md §11.';

revoke all on function app.resolve_bracket_core(uuid) from public, anon, authenticated;

/**
 * Vuelve a resolver el cuadro a pedido del organizador.
 *
 * El disparador corre al terminar un partido; esto permite pedirlo a mano sin esperar al siguiente
 * resultado. **No borra nada**: si un gol anulado o un partido reabierto cambiaron el resultado, el
 * lado ya resuelto se vacía desde el canva y recién entonces se pide la resolución.
 */
create or replace function public.resolve_bracket(p_tournament_id uuid)
returns int
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
begin
  if v_actor is null or not exists (select 1 from public.profiles p where p.id = v_actor) then
    raise exception 'not_authenticated' using errcode = 'KR012';
  end if;

  if not exists (select 1 from public.tournaments t where t.id = p_tournament_id) then
    raise exception 'tournament_not_found: %', p_tournament_id using errcode = 'KR007';
  end if;

  if not app.can_manage_tournament(p_tournament_id) then
    raise exception 'tournament_not_editable: %', p_tournament_id using errcode = 'KR013';
  end if;

  return app.resolve_bracket_core(p_tournament_id);
end;
$$;

comment on function public.resolve_bracket(uuid) is
  'Resuelve a mano los lados pendientes del cuadro personalizado (después de anular un gol o reabrir un partido). Devuelve cuántos lados completó. Errores: KR012, KR007, KR013. docs/SCOPE-V1.md §11.';

revoke all on function public.resolve_bracket(uuid) from public, anon;
grant execute on function public.resolve_bracket(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. El disparador: al terminar un partido, el cuadro se actualiza
-- ---------------------------------------------------------------------------

create or replace function app.matches_resolve_bracket()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  -- El partido que acaba de terminar puede resolver el cruce que lo espera y, en cadena, el
  -- siguiente: `resolve_bracket_core` recorre todo el cuadro en orden, así que una sola pasada
  -- alcanza.
  perform app.resolve_bracket_core(new.tournament_id);
  return null;
end;
$$;

comment on function app.matches_resolve_bracket() is
  'Disparador: cuando un partido queda terminado, completa los lados del cuadro que su resultado ya resuelve. docs/SCOPE-V1.md §11.';

revoke all on function app.matches_resolve_bracket() from public, anon, authenticated;

drop trigger if exists matches_resolve_bracket on public.matches;

create trigger matches_resolve_bracket
  after update of clock_state on public.matches
  for each row
  when (new.clock_state = 'finished' and old.clock_state is distinct from 'finished')
  execute function app.matches_resolve_bracket();
