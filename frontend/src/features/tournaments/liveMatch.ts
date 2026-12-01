import { queryOptions } from '@tanstack/react-query'
import type { Database } from '@/lib/database.types'
import { getSupabase } from '@/lib/supabase'

/**
 * Operación en vivo del partido.
 *
 * El reloj y el marcador los calcula el servidor (`match_clock`): el cliente solo los muestra y se
 * refresca. Los eventos se registran por RPC y **no se editan**: corregir es anular con motivo.
 */

export type MatchClock = Database['public']['Functions']['match_clock']['Returns'][number]
export type MatchEvent = Database['public']['Tables']['match_events']['Row']
export type MatchEventKind = Database['public']['Enums']['match_event_kind']
export type ClockState = Database['public']['Enums']['match_clock_state']

/**
 * Mientras el partido está en juego se refresca cada segundo: el reloj lo pone el servidor. También
 * en las pausas, porque el **total** mide tiempo de pared y sigue avanzando con el partido detenido.
 */
export const matchClockQuery = (matchId: string) =>
  queryOptions({
    queryKey: ['panel', 'match-clock', matchId],
    queryFn: async (): Promise<MatchClock | null> => {
      const { data, error } = await getSupabase().rpc('match_clock', { p_match_id: matchId })
      if (error) throw error
      return data?.[0] ?? null
    },
    refetchInterval: (query) => {
      const state = query.state.data?.clock_state
      return state === 'idle' || state === 'finished' ? 5000 : 1000
    },
  })

export const matchEventsQuery = (matchId: string) =>
  queryOptions({
    queryKey: ['panel', 'match-events', matchId],
    queryFn: async (): Promise<MatchEvent[]> => {
      const { data, error } = await getSupabase()
        .from('match_events')
        .select('*')
        .eq('match_id', matchId)
        .order('created_at', { ascending: true })
      if (error) throw new Error(error.message)
      return data ?? []
    },
  })

async function control(name: 'start_match' | 'pause_match' | 'next_period' | 'finish_match', matchId: string) {
  const { error } = await getSupabase().rpc(name, { p_match_id: matchId })
  if (error) throw error
}

export const startMatch = (matchId: string) => control('start_match', matchId)
export const pauseMatch = (matchId: string) => control('pause_match', matchId)
export const nextPeriod = (matchId: string) => control('next_period', matchId)
export const finishMatch = (matchId: string) => control('finish_match', matchId)

export async function recordMatchEvent(input: {
  matchId: string
  kind: MatchEventKind
  teamId: string
  playerId: string | null
  durationMinutes: number | null
  note: string
  isPenalty?: boolean
  offenseCode?: string | null
  isExpulsion?: boolean
  expulsionMinutes?: number | null
}): Promise<void> {
  const { error } = await getSupabase().rpc('record_match_event', {
    p_match_id: input.matchId,
    p_kind: input.kind,
    p_team_id: input.teamId,
    p_player_id: input.playerId ?? undefined,
    p_duration_minutes: input.durationMinutes ?? undefined,
    p_note: input.note.trim() === '' ? undefined : input.note.trim(),
    p_is_penalty: input.isPenalty ?? false,
    p_offense_code: input.offenseCode ?? undefined,
    p_is_expulsion: input.isExpulsion ?? false,
    p_expulsion_minutes: input.expulsionMinutes ?? undefined,
  })
  if (error) throw error
}

export async function annulMatchEvent(eventId: string, reason: string): Promise<void> {
  const { error } = await getSupabase().rpc('annul_match_event', {
    p_event_id: eventId,
    p_reason: reason,
  })
  if (error) throw error
}

/** Minutos de partido a partir de milisegundos del servidor. */
export function clockLabel(ms: number): string {
  const total = Math.floor(ms / 1000)
  const minutes = Math.floor(total / 60)
  const seconds = total % 60
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}

export function liveErrorMessage(failure: unknown): string {
  const code = (failure as { code?: string })?.code
  if (code === 'KR071') return 'Ya hay otro partido con el reloj corriendo en este torneo.'
  if (code === 'KR072') return 'El reloj no está corriendo.'
  if (code === 'KR073') return 'El partido todavía no empezó.'
  if (code === 'KR074') return 'El partido ya terminó.'
  if (code === 'KR076') return 'El evento no es válido: revisá el equipo, el jugador y la duración.'
  if (code === 'KR078') return 'Ese evento ya estaba anulado.'
  if (code === 'KR080') return 'Ese equipo ya pidió su tiempo muerto en este período.'
  if (code === 'KR070') return 'Solo la mesa del torneo puede operar el partido.'
  return 'No pudimos guardar el cambio.'
}


/** Tiempo muerto de un equipo: pausa el reloj y gasta una de sus cuotas del período. */
export async function recordTimeout(matchId: string, teamId: string): Promise<void> {
  const { error } = await getSupabase().rpc('record_timeout', {
    p_match_id: matchId,
    p_team_id: teamId,
  })
  if (error) throw error
}

/**
 * Tiempo de jueces (15.3): lo pide el árbitro para consultar con los otros jueces, pausa el reloj y
 * no gasta cuota de ningún equipo. Es un cronómetro: arranca en cero y no tiene tope.
 */
export async function recordRefereeTimeout(matchId: string): Promise<void> {
  const { error } = await getSupabase().rpc('record_referee_timeout', { p_match_id: matchId })
  if (error) throw error
}

/** Entretiempo (14.2): detiene el reloj y abre la cuenta de los minutos del torneo. */
export async function startIntermission(matchId: string): Promise<void> {
  const { error } = await getSupabase().rpc('start_intermission', { p_match_id: matchId })
  if (error) throw error
}

/** Termina el tiempo de jueces y lo deja registrado con lo que duró. */
export async function endRefereeTimeout(matchId: string): Promise<void> {
  const { error } = await getSupabase().rpc('end_referee_timeout', { p_match_id: matchId })
  if (error) throw error
}

/** Cuántos tiempos muertos le quedan al equipo en el período actual. */
export function remainingTimeouts(
  events: { kind: string; team_id: string | null; period: number; annulled_at: string | null }[],
  teamId: string,
  period: number,
  limit: number,
): number {
  const used = events.filter(
    (event) =>
      event.kind === 'timeout' &&
      event.team_id === teamId &&
      event.annulled_at === null &&
      event.period === period,
  ).length
  return Math.max(0, limit - used)
}


export type Offense = { code: string; label: string; sort_order: number }

/** Catálogo de infracciones de la regla 17.7.1, cargado como semilla. */
export const offensesQuery = () =>
  queryOptions({
    queryKey: ['catalog', 'offenses'],
    queryFn: async (): Promise<Offense[]> => {
      const { data, error } = await getSupabase()
        .from('offenses')
        .select('*')
        .order('sort_order', { ascending: true })
      if (error) throw new Error(error.message)
      return data ?? []
    },
    staleTime: Infinity,
  })

/**
 * Tiempo que le falta cumplir a un expulsado.
 *
 * La expulsión se sirve en el banco **mientras corre el reloj**, así que lo cumplido es lo que
 * avanzó el reloj del partido desde que se registró la falta (si el partido está pausado, el
 * descuento se detiene, como en la piscina).
 */
export function expulsionRemainingMs(
  expulsion: { clock_ms: number; expulsion_minutes: number | null },
  elapsedMs: number,
): number {
  const total = (expulsion.expulsion_minutes ?? 0) * 60_000
  const served = Math.max(0, elapsedMs - expulsion.clock_ms)
  return Math.max(0, total - served)
}
