-- Krono · el cuadro personalizado se resuelve con el reloj efectivo, no con la fila vieja
-- Alcance: las tres funciones que deciden si un agrupador terminó y la puerta que resuelve el cuadro.
-- Ninguna tabla nueva.
--
-- Normativo:
--   * docs/SCOPE-V1.md §11 — el cuadro personalizado se completa solo cuando el resultado existe; un
--     puesto que los criterios no separan no se inventa.
--   * docs/SCOPE-V1.md §4.0 — el estado del partido se deduce del reloj; la fila guarda la última
--     materialización de la mesa (`app.settle_match_clock`), pero el reloj efectivo es la verdad.
--
-- Defecto encontrado en producción (Copa Galápagos, 5/12): un partido del Grupo A había pasado el
-- tiempo reglamentario, la ficha ya lo mostraba **Finalizado** (`match_overview` usa
-- `app.match_effective`), y sin embargo el cuadro no resolvía los clasificados del grupo. La fila
-- seguía en `running` porque nadie de la mesa había vuelto a tocar el partido para materializar el
-- cierre; `custom_group_totals`, `custom_group_ranking` y `app.side_resolved_team` miraban
-- `matches.clock_state` guardado, así que el grupo parecía incompleto. El Grupo B sí resolvía porque
-- su último partido se había cerrado a mano.
--
-- Decisiones:
--   * **Una sola vara para el final**: las tres funciones usan `app.match_effective(m).clock_state`,
--     igual que la tabla, la ficha y el cronograma. Un partido que el reloj ya cerró cuenta como
--     terminado aunque la fila todavía diga `running`.
--   * **La fila se materializa al resolver**: `public.resolve_bracket` primero llama a
--     `app.settle_match_clock` para los partidos `running`/`paused` del torneo y después resuelve.
--     Así la fila, el trigger y el cuadro quedan de acuerdo; no se resuelve contra un estado que
--     después cambia solo.
--   * **El disparador no se toca**: sigue siendo `update of clock_state`; al materializar el cierre
--     se dispara solo. La puerta pública de resolución es para el organizador y para el cliente que
--     abre el fixture.
--
-- Códigos de error: los mismos de `public.resolve_bracket` (KR012, KR007, KR013). No hay códigos
-- nuevos.

-- ---------------------------------------------------------------------------
-- 1. La tabla del agrupador cuenta los partidos que el reloj ya cerró
-- ---------------------------------------------------------------------------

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
    cross join lateral app.match_effective(m) eff
    where m.tournament_id = p_tournament_id
      and m.custom_group_id = p_group_id
      -- El reloj efectivo es la verdad: un partido que ya cumplió su tiempo terminó, aunque la
      -- fila todavía no lo haya materializado.
      and eff.clock_state = 'finished'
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
  'Números de la tabla de un agrupador del canva (jugados, ganados, goles y puntos) calculados desde los goles no anulados de sus partidos, contando como terminados los que el reloj efectivo ya cerró. docs/SCOPE-V1.md §3, §4.0 y §11.';

revoke all on function app.custom_group_totals(uuid, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. La posición del agrupador, con la misma vara
-- ---------------------------------------------------------------------------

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
  cross join lateral app.match_effective(m) eff
  where m.tournament_id = p_tournament_id
    and m.custom_group_id = p_group_id
    -- Mismo criterio que los totales: el cierre efectivo del reloj alcanza.
    and eff.clock_state = 'finished'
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
  'Posiciones de un agrupador del canva: orden por los criterios del torneo, contando como terminados los partidos que el reloj efectivo ya cerró, y aviso de qué puestos quedaron decididos. docs/SCOPE-V1.md §3, §4.0 y §11.';

revoke all on function app.custom_group_ranking(uuid, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Un lado se resuelve cuando el origen está terminado de verdad
-- ---------------------------------------------------------------------------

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
    cross join lateral app.match_effective(m) eff
    where m.id = v_source_match
      and eff.clock_state = 'finished';

    if not found or v_home is null or v_away is null or v_home_goals = v_away_goals then
      return null;
    end if;

    if v_outcome = 'loser' then
      return case when v_home_goals > v_away_goals then v_away else v_home end;
    end if;

    return case when v_home_goals > v_away_goals then v_home else v_away end;
  end if;

  if v_group is not null and v_position is not null then
    -- Mientras quede un partido abierto, la tabla todavía puede moverse. El reloj efectivo dice si
    -- de verdad terminó, no la fila que todavía no materializó el cierre.
    if exists (
      select 1
      from public.matches g
      cross join lateral app.match_effective(g) eff
      where g.custom_group_id = v_group
        and eff.clock_state <> 'finished'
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
  'Equipo que resuelve un lado con origen (ganador/perdedor de un cruce terminado o posición de un agrupador terminado y decidido), usando el reloj efectivo. Nulo mientras no se sepa; nunca adivina un empate. docs/SCOPE-V1.md §4.0 y §11.';

revoke all on function app.side_resolved_team(public.matches, text)
  from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. Materializar el cierre antes de resolver
-- ---------------------------------------------------------------------------

/**
 * Materializa en la fila los cierres que el reloj ya determinó.
 *
 * Solo toca los partidos que la mesa dejó `running`/`paused`: `app.settle_match_clock` decide si el
 * tiempo ya los cerró. Es idempotente y no acepta datos del cliente; el resultado sale del reloj del
 * servidor. Devuelve cuántos partidos se procesaron.
 */
create or replace function app.settle_tournament_matches(p_tournament_id uuid)
returns int
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_match uuid;
  v_settled int := 0;
begin
  for v_match in
    select m.id
    from public.matches m
    where m.tournament_id = p_tournament_id
      and m.clock_state in ('running', 'paused')
  loop
    perform app.settle_match_clock(v_match);
    v_settled := v_settled + 1;
  end loop;

  return v_settled;
end;
$$;

comment on function app.settle_tournament_matches(uuid) is
  'Materializa el cierre de los partidos que la mesa dejó corriendo o pausados, con el reloj del servidor. Idempotente; lo llama resolve_bracket antes de resolver.';

revoke all on function app.settle_tournament_matches(uuid) from public, anon, authenticated;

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

  -- Primero se materializa lo que el reloj ya cerró; el trigger de cierre resuelve, y la pasada
  -- final completa lo que quedó pendiente. Sin esto el cuadro decide contra una fila vieja.
  perform app.settle_tournament_matches(p_tournament_id);

  return app.resolve_bracket_core(p_tournament_id);
end;
$$;

comment on function public.resolve_bracket(uuid) is
  'Materializa los cierres que el reloj ya determinó y resuelve a mano los lados pendientes del cuadro personalizado (después de anular un gol, reabrir un partido o abrir el fixture). Devuelve cuántos lados completó. Errores: KR012, KR007, KR013. docs/SCOPE-V1.md §4.0 y §11.';

revoke all on function public.resolve_bracket(uuid) from public, anon;
grant execute on function public.resolve_bracket(uuid) to authenticated;
