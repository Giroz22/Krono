import { queryOptions } from '@tanstack/react-query'
import type { Database } from '@/lib/database.types'
import { getSupabase } from '@/lib/supabase'
import type { MatchOverview } from './overview'

/**
 * Tabla de posiciones.
 *
 * Los números salen de la vista `standings` (calculados desde los partidos terminados) y **no se
 * guardan**. El orden lo resuelve `rankStandings` con los criterios que el organizador puso en
 * `tournaments.standings_order`, porque el reglamento no fija un orden (`docs/SCOPE-V1.md` §3).
 *
 * El `sorteo` no lo hace el sistema: es la pregunta abierta 5 de `docs/SCOPE-V1.md`. Cuando los
 * criterios no alcanzan, el empate queda como empate y el orden que se muestra es el que dejó la
 * comparación (estable, por nombre).
 */

export type StandingRow = Database['public']['Views']['standings']['Row']

export type StandingCriterion =
  | 'points'
  | 'goal_difference'
  | 'goals_for'
  | 'goals_against'
  | 'head_to_head'
  | 'draw'

/**: Los criterios que acepta la base, con su nombre visible. */
export const STANDING_CRITERIA: { key: StandingCriterion; label: string }[] = [
  { key: 'points', label: 'Puntos' },
  { key: 'goal_difference', label: 'Diferencia de goles' },
  { key: 'goals_for', label: 'Goles a favor' },
  { key: 'goals_against', label: 'Goles en contra' },
  { key: 'head_to_head', label: 'Resultado entre empatados' },
  { key: 'draw', label: 'Sorteo' },
]

export const DEFAULT_STANDINGS_ORDER: StandingCriterion[] = [
  'points',
  'goal_difference',
  'goals_for',
  'goals_against',
  'head_to_head',
  'draw',
]

const KNOWN = new Set(STANDING_CRITERIA.map((criterion) => criterion.key))

/**
 * Lee el orden guardado y descarta lo que no entiende.
 *
 * La base ya valida al escribir; esto cubre el caso de una fila vieja o de un cliente nuevo contra
 * una base más vieja: sin criterios raros, la tabla se sigue pudiendo leer.
 */
export function parseStandingsOrder(order: string[] | null | undefined): StandingCriterion[] {
  const kept = (order ?? []).filter((criterion): criterion is StandingCriterion =>
    KNOWN.has(criterion as StandingCriterion),
  )
  return kept.length > 0 ? kept : DEFAULT_STANDINGS_ORDER
}

export type StandingPoints = { win: number; draw: number; loss: number }

export function standingsPoints(rules: {
  points_win: number
  points_draw: number
  points_loss: number
}): StandingPoints {
  return { win: rules.points_win, draw: rules.points_draw, loss: rules.points_loss }
}

/** Guarda el puntaje y el orden de desempate. La base valida el arreglo entero (KR086). */
export async function saveStandingsRules(input: {
  tournamentId: string
  points: StandingPoints
  order: StandingCriterion[]
}): Promise<void> {
  const { error } = await getSupabase().rpc('update_standings_rules', {
    p_id: input.tournamentId,
    p_points_win: input.points.win,
    p_points_draw: input.points.draw,
    p_points_loss: input.points.loss,
    p_standings_order: input.order,
  })
  if (error) throw error
}

export const standingsQuery = (tournamentId: string) =>
  queryOptions({
    queryKey: ['panel', 'standings', tournamentId],
    queryFn: async (): Promise<StandingRow[]> => {
      const { data, error } = await getSupabase()
        .from('standings')
        .select('*')
        .eq('tournament_id', tournamentId)
      if (error) throw new Error(error.message)
      return data ?? []
    },
  })

/** Un resultado cerrado, lo mínimo que necesita el head-to-head. */
export type StandingResult = {
  homeTeamId: string | null
  awayTeamId: string | null
  homeScore: number
  awayScore: number
}

/** Resultados que cuentan para la tabla: partidos terminados con los dos equipos definidos. */
export function finishedResults(matches: MatchOverview[]): StandingResult[] {
  return matches
    .filter(
      (match) =>
        match.clock_state === 'finished' && match.home_team_id !== null && match.away_team_id !== null,
    )
    .map((match) => ({
      homeTeamId: match.home_team_id,
      awayTeamId: match.away_team_id,
      homeScore: match.home_score ?? 0,
      awayScore: match.away_score ?? 0,
    }))
}

export type StandingsGroup = { group: string | null; entries: StandingRow[] }

/**
 * Ordena la tabla por grupo con los criterios del torneo.
 *
 * Se aplica un criterio por vez y se vuelve a empezar con los siguientes dentro de cada bloque que
 * quedó igual: así el desempate es por bloques y no un filtro único. El head-to-head arma una mini
 * tabla con **solo** los partidos entre los equipos del bloque, que es lo que dice el reglamento
 * cuando habla de «resultado entre los equipos empatados».
 */
export function rankStandings(
  rows: StandingRow[],
  order: StandingCriterion[],
  points: StandingPoints,
  results: StandingResult[],
): StandingsGroup[] {
  const byGroup = new Map<string | null, StandingRow[]>()
  for (const row of rows) {
    const key = row.group_name ?? null
    byGroup.set(key, [...(byGroup.get(key) ?? []), row])
  }

  return [...byGroup.entries()]
    // Los grupos con nombre primero; la tabla única (sin grupo) queda al final.
    .sort(([left], [right]) => {
      if (left === null) return right === null ? 0 : 1
      if (right === null) return -1
      return left.localeCompare(right)
    })
    .map(([group, groupRows]) => ({
      group,
      entries: orderBlock(groupRows, order, points, results),
    }))
}

function orderBlock(
  block: StandingRow[],
  order: StandingCriterion[],
  points: StandingPoints,
  results: StandingResult[],
): StandingRow[] {
  // Un bloque de uno, o sin criterios, ya está en su orden: no hay nada que decidir.
  if (block.length < 2 || order.length === 0) return block

  const criterion = order[0]
  if (criterion === undefined) return block
  const rest = order.slice(1)

  // El sorteo no se sortea: deja el bloque como está y sigue con lo que venga.
  if (criterion === 'draw') return orderBlock(block, rest, points, results)

  const keyed =
    criterion === 'head_to_head'
      ? headToHeadKeys(block, points, results)
      : new Map(block.map((row) => [row.team_id, [numberOf(row, criterion)] as number[]]))

  const sorted = [...block].sort((left, right) => {
    const a = keyed.get(left.team_id) ?? [0]
    const b = keyed.get(right.team_id) ?? [0]
    for (let index = 0; index < Math.max(a.length, b.length); index += 1) {
      const difference = (b[index] ?? 0) - (a[index] ?? 0)
      if (difference !== 0) return difference
    }
    return left.team_id.localeCompare(right.team_id)
  })

  return runs(sorted, (row) => JSON.stringify(keyed.get(row.team_id) ?? [0])).flatMap((run) =>
    run.length > 1 ? orderBlock(run, rest, points, results) : run,
  )
}

/** Corta el arreglo en bloques consecutivos que comparten la misma clave. */
function runs<T>(items: T[], key: (item: T) => string): T[][] {
  const result: T[][] = []
  for (const item of items) {
    const last = result.at(-1)
    if (last && key(last[0]!) === key(item)) {
      last.push(item)
    } else {
      result.push([item])
    }
  }
  return result
}

function numberOf(row: StandingRow, criterion: Exclude<StandingCriterion, 'draw' | 'head_to_head'>) {
  return row[criterion] ?? 0
}

/**
 * Mini tabla de los partidos jugados **entre** los equipos del bloque.
 *
 * Devuelve puntos, diferencia y goles a favor en ese orden: con eso se ordena el bloque y, si sigue
 * igual, continúa el criterio siguiente de la lista del torneo.
 */
function headToHeadKeys(
  block: StandingRow[],
  points: StandingPoints,
  results: StandingResult[],
): Map<string, number[]> {
  const ids = new Set(block.map((row) => row.team_id))
  const table = new Map<string, [number, number, number]>(
    [...ids].map((id) => [id, [0, 0, 0]] as [string, [number, number, number]]),
  )

  for (const result of results) {
    if (!result.homeTeamId || !result.awayTeamId) continue
    if (!ids.has(result.homeTeamId) || !ids.has(result.awayTeamId)) continue

    applyResult(table, result.homeTeamId, result.homeScore, result.awayScore, points)
    applyResult(table, result.awayTeamId, result.awayScore, result.homeScore, points)
  }

  return new Map([...table.entries()].map(([id, totals]) => [id, [...totals]]))
}

function applyResult(
  table: Map<string, [number, number, number]>,
  teamId: string,
  scored: number,
  conceded: number,
  points: StandingPoints,
) {
  const current = table.get(teamId) ?? [0, 0, 0]
  const earned = scored > conceded ? points.win : scored === conceded ? points.draw : points.loss
  table.set(teamId, [
    current[0] + earned,
    current[1] + (scored - conceded),
    current[2] + scored,
  ])
}
