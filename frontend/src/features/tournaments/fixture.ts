import { queryOptions } from '@tanstack/react-query'
import type { Database } from '@/lib/database.types'
import { getSupabase } from '@/lib/supabase'

/**
 * Fixture del torneo: los cruces generados.
 *
 * Se leen de la tabla porque la RLS ya decide qué partidos existen para quien mira. La generación
 * es una RPC: el cuadro lo arma el servidor, no el cliente.
 */

export type Match = Database['public']['Tables']['matches']['Row']

export const matchesQuery = (tournamentId: string) =>
  queryOptions({
    queryKey: ['panel', 'matches', tournamentId],
    queryFn: async (): Promise<Match[]> => {
      const { data, error } = await getSupabase()
        .from('matches')
        .select('*')
        .eq('tournament_id', tournamentId)
        .order('phase', { ascending: true })
        .order('round', { ascending: true })
        .order('slot', { ascending: true })

      if (error) throw new Error(error.message)
      return data ?? []
    },
  })

export async function generateFixture(tournamentId: string, replace = false): Promise<number> {
  const { data, error } = await getSupabase().rpc('generate_fixture', {
    p_tournament_id: tournamentId,
    p_replace: replace,
  })
  if (error) throw error
  return data ?? 0
}

/** Traducción de los códigos de `generate_fixture`; nunca se muestra el código. */
export function fixtureErrorMessage(failure: unknown): string {
  const code = (failure as { code?: string })?.code
  if (code === 'KR040') return 'Necesitás al menos dos equipos para generar el fixture.'
  if (code === 'KR043') return 'Este torneo es personalizado: el cuadro se arma a mano.'
  if (code === 'KR041') return 'El torneo ya tiene fixture. Regenerarlo lo reemplaza.'
  if (code === 'KR042') return 'Hay resultados cargados: el fixture ya no se puede regenerar.'
  if (code === 'KR013') return 'Solo quien administra el torneo puede generar el fixture.'
  return 'No pudimos generar el fixture. Probá de nuevo.'
}

export type MatchSide = 'home' | 'away'

/**
 * Intercambia un equipo entre dos casillas del mismo torneo.
 *
 * El intercambio es atómico en el servidor: si el arrastre sale mal, nadie desaparece del cuadro.
 * Los lados derivados —siembras y ganadores de otro partido— los rechaza la RPC.
 */
export async function swapMatchTeams(
  fromMatch: string,
  fromSide: MatchSide,
  toMatch: string,
  toSide: MatchSide,
): Promise<void> {
  const { error } = await getSupabase().rpc('swap_match_teams', {
    p_from_match: fromMatch,
    p_from_side: fromSide,
    p_to_match: toMatch,
    p_to_side: toSide,
  })
  if (error) throw error
}

/**
 * Un cruce personalizado: lo que el organizador escribe en el mapa.
 *
 * Es un partido de verdad —fase `custom`, con fecha—, así que comparte con el resto la mesa, el
 * reloj, la programación y la tabla. Lo único que cambia es que no lo dibuja un algoritmo: lo
 * ubica una persona, con nombre propio si quiere. La cancha y el horario son opcionales porque el
 * cuadro se arma antes de saber cuándo se juega.
 */
export type CustomMatchInput = {
  /** Fecha del torneo, 1..99. */
  round: number
  homeTeamId: string
  awayTeamId: string
  /** Nombre del nodo; vacío deja `Fecha N`. */
  title?: string
  courtId?: string
  /** Hora de pared de la sede, tal como se escribe en el calendario. */
  scheduledAt?: string
}

/** Los parámetros opcionales se omiten, no se mandan vacíos: el servidor ya los trata como nulos. */
function customMatchArgs(input: CustomMatchInput) {
  const title = input.title?.trim()
  return {
    p_round: input.round,
    p_home_team_id: input.homeTeamId,
    p_away_team_id: input.awayTeamId,
    ...(title ? { p_title: title } : {}),
    ...(input.courtId ? { p_court_id: input.courtId } : {}),
    ...(input.scheduledAt ? { p_scheduled_at: input.scheduledAt } : {}),
  }
}

export async function createCustomMatch(
  tournamentId: string,
  input: CustomMatchInput,
): Promise<string> {
  const { data, error } = await getSupabase().rpc('create_custom_match', {
    p_tournament_id: tournamentId,
    ...customMatchArgs(input),
  })
  if (error) throw error
  if (!data) throw new Error('create_custom_match_no_row')
  return data
}

export async function updateCustomMatch(
  matchId: string,
  input: CustomMatchInput,
): Promise<void> {
  const { error } = await getSupabase().rpc('update_custom_match', {
    p_match_id: matchId,
    ...customMatchArgs(input),
  })
  if (error) throw error
}

export async function deleteCustomMatch(matchId: string): Promise<void> {
  const { error } = await getSupabase().rpc('delete_custom_match', { p_match_id: matchId })
  if (error) throw error
}

/**
 * Traducción de los rechazos de las tres RPCs del cuadro personalizado. Nunca se muestra el código.
 *
 * Los invariantes que importan están acá porque son la respuesta a una pregunta real: *¿por qué no
 * entra este cruce?* La frase dice el motivo y, cuando lo hay, la salida.
 */
export function customMatchErrorMessage(
  failure: unknown,
  fallback = 'No pudimos guardar el cruce. Probá de nuevo.',
): string {
  const code = (failure as { code?: string })?.code
  switch (code) {
    case 'KR043':
      return 'En un torneo personalizado el cuadro se arma a mano, no se genera.'
    case 'KR044':
      return 'Este torneo no es de formato personalizado: sus cruces se arman con el fixture.'
    case 'KR045':
      return 'Ese partido no es un cruce personalizado.'
    case 'KR046':
      return 'La fecha del cruce va de 1 a 99.'
    case 'KR047':
      return 'El nombre del cruce admite hasta 60 caracteres.'
    case 'KR050':
      return 'Ese cruce ya no existe. Puede que lo hayan borrado.'
    case 'KR051':
      return 'El partido ya se jugó o el reloj está andando: no se puede editar ni borrar.'
    case 'KR052':
      return 'Uno de los equipos ya juega a esa hora. Cambiá el horario o el equipo.'
    case 'KR053':
      return 'Un equipo no puede jugar contra sí mismo.'
    case 'KR057':
      return 'Los dos equipos tienen que ser de este torneo.'
    case 'KR058':
      return 'Esa cancha no es de este torneo o está inactiva.'
    case 'KR059':
      return 'La cancha ya está ocupada a esa hora. Probá otra cancha u otro horario.'
    default:
      return fallback
  }
}

/** Guarda en lote dónde quedó cada nodo del mapa (coordenadas dentro del lienzo). */
export async function saveMatchPositions(
  tournamentId: string,
  batch: { id: string; x: number; y: number }[],
): Promise<number> {
  if (batch.length === 0) return 0
  const { data, error } = await getSupabase().rpc('save_match_positions', {
    p_tournament_id: tournamentId,
    p_positions: batch,
  })
  if (error) throw error
  return data ?? 0
}
