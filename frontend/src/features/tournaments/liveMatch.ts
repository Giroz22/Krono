import { queryOptions } from '@tanstack/react-query'
import type { Database } from '@/lib/database.types'
import { getSupabase } from '@/lib/supabase'

/**
 * Operación en vivo del partido.
 *
 * El reloj y el marcador los calcula el servidor (`match_clock`): el cliente solo los muestra y se
 * refresca. Los eventos se registran por RPC y **no se editan**: corregir es anular con motivo y,
 * cuando el partido ya cerró, **agregar** la jugada que faltó declarando período y minuto.
 */

export type MatchClock = Database['public']['Functions']['match_clock']['Returns'][number]
export type MatchEvent = Database['public']['Tables']['match_events']['Row']
export type MatchEventKind = Database['public']['Enums']['match_event_kind']
export type ClockState = Database['public']['Enums']['match_clock_state']

/**
 * El reloj lo pone el servidor, pero no hace falta pedirlo cada segundo: Realtime avisa cuando el
 * partido cambia (ver `useMatchRealtime`) y entre aviso y aviso el cliente **interpola** sobre la
 * última muestra. El `refetchInterval` queda como latido: si Realtime falla o una pausa no llega, la
 * verdad vuelve en pocos segundos.
 */
export const matchClockQuery = (matchId: string) =>
  queryOptions({
    queryKey: ['panel', 'match-clock', matchId],
    queryFn: async (): Promise<MatchClock | null> => {
      const { data, error } = await getSupabase().rpc('match_clock', { p_match_id: matchId })
      if (error) throw error
      return data?.[0] ?? null
    },
    // Latido: red de seguridad detrás de Realtime, no la fuente del reloj.
    refetchInterval: (query) => (query.state.data?.clock_state === 'running' ? 15_000 : 30_000),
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

async function control(name: 'start_match' | 'pause_match' | 'finish_match', matchId: string) {
  const { error } = await getSupabase().rpc(name, { p_match_id: matchId })
  if (error) throw error
}

/**
 * La mesa **arranca, pausa y cierra**. El fin de período, el entretiempo, el período siguiente y el
 * final por tiempo los deduce el servidor del tiempo (`match_clock`), así que no hay botón que
 * apretar para que el reloj cierre bien. El cierre anticipado —se corta por lluvia, se abandona, lo
 * decide el árbitro— sí es una decisión de la mesa: `finish_match` liquida el reloj y sella el
 * marcador con los goles que haya, aunque falte tiempo reglamentario.
 */
export const startMatch = (matchId: string) => control('start_match', matchId)
export const pauseMatch = (matchId: string) => control('pause_match', matchId)

/** Cierra el partido antes de tiempo. No hay RPC para reabrirlo: desde la interfaz es definitivo. */
export const finishMatch = (matchId: string) => control('finish_match', matchId)

/**
 * Registra una jugada.
 *
 * `eventId`, `clockMs` y `period` sellan la jugada con el tiempo de partido que vio la mesa, en dos
 * casos que son el mismo: la **cola sin conexión** —el navegador propone el id, así reenviar no
 * duplica, y guarda la hora porque el reloj del servidor siguió corriendo sin red— y la
 * **corrección de un partido terminado** —el reloj ya no corre, así que la jugada no se puede sellar
 * con «ahora»: declara el período y el minuto en que pasó, y el servidor la acota al tiempo jugado
 * sellado (`elapsed_ms`)—. En un partido en curso y con red no se mandan: el servidor estampa.
 */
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
  eventId?: string
  clockMs?: number
  period?: number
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
    p_event_id: input.eventId ?? undefined,
    p_clock_ms: input.clockMs ?? undefined,
    p_period: input.period ?? undefined,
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

/**
 * Tiempo de juego transcurrido entre dos muestras del servidor.
 *
 * `elapsed_ms` es tiempo de juego: el servidor lo congela en las pausas y las expulsiones se
 * descuentan aparte con la misma vara. Por eso, mientras el estado es `running`, lo único que hay que
 * sumar es el tiempo de pared que pasó desde que llegó la muestra. Con el partido detenido, la cifra
 * del servidor es la definitiva.
 */
export function liveElapsedMs(
  clock: MatchClock | null | undefined,
  sampledAt: number,
  now: number,
): number {
  if (!clock) return 0
  if (clock.clock_state !== 'running') return clock.elapsed_ms
  // El tiempo reglamentario es un techo: entre muestra y muestra el reloj no puede pasarse, aunque
  // el cierre real lo decida el servidor en la muestra siguiente.
  return Math.min(clock.elapsed_ms + Math.max(0, now - sampledAt), clock.capacity_ms)
}

/**
 * Tiempo jugado del período en curso.
 *
 * El servidor manda `period_ms` y `elapsed_ms`: el arranque del período es su diferencia. Se
 * reconstruye ese ancla para que el período y el total avancen juntos, sin dos relojes que se
 * separen a la vista.
 */
export function livePeriodMs(
  clock: MatchClock | null | undefined,
  sampledAt: number,
  now: number,
): number {
  if (!clock) return 0
  const period = Math.max(0, liveElapsedMs(clock, sampledAt, now) - (clock.elapsed_ms - clock.period_ms))
  // Un período nunca muestra más que su duración: cumplido el tiempo, el servidor lo cierra.
  return Math.min(period, clock.period_minutes * 60_000)
}

/**
 * Duración real del partido: tiempo de pared desde que arrancó, con pausas y entretiempos adentro.
 *
 * El servidor la calcula contra `clock_timestamp()`. Entre muestras avanza como un cronómetro, pero
 * **se detiene al cumplirse el tiempo reglamentario**: el partido dura lo que dura el juego, no lo
 * que tarda alguien en cerrarlo. Ese instante es `capacity_ms − elapsed_ms` de pared, porque con el
 * reloj corriendo el tiempo de juego avanza 1:1.
 */
export function liveTotalMs(
  clock: MatchClock | null | undefined,
  sampledAt: number,
  now: number,
): number {
  if (!clock || clock.started_at === null) return 0
  if (clock.clock_state === 'finished') return clock.total_ms

  const wallSinceSample = Math.max(0, now - sampledAt)
  // Pausado, la duración sigue: el partido todavía está en juego, aunque el reloj de juego no corra.
  if (clock.clock_state !== 'running') return clock.total_ms + wallSinceSample

  const untilEnd = Math.max(0, clock.capacity_ms - Math.max(0, clock.elapsed_ms))
  return clock.total_ms + Math.min(wallSinceSample, untilEnd)
}

/**
 * Cuánto falta para que el reloj cambie de estado solo.
 *
 * Fin de período, fin del partido, fin del entretiempo, fin de un tiempo muerto: todos son instantes
 * que el servidor deduce del tiempo. Pedir la muestra justo ahí evita mostrar «corriendo» unos
 * segundos de más y no depende de que el latido caiga cerca.
 */
export function nextClockChangeMs(
  clock: MatchClock | null | undefined,
  sampledAt: number,
  now: number,
): number | null {
  if (!clock) return null

  const wallSinceSample = Math.max(0, now - sampledAt)
  const candidates: number[] = []

  if (clock.clock_state === 'running') {
    candidates.push(clock.period_minutes * 60_000 - clock.period_ms - wallSinceSample)
  } else if (clock.clock_state === 'paused') {
    if (clock.intermission_ends_at !== null) {
      candidates.push(Date.parse(clock.intermission_ends_at) - now)
    }
    if (clock.timeout_ends_at !== null) candidates.push(Date.parse(clock.timeout_ends_at) - now)
  }

  const upcoming = candidates.filter((ms) => Number.isFinite(ms))
  if (upcoming.length === 0) return null
  return Math.max(0, Math.min(...upcoming))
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
  if (code === 'KR071') return 'Ya hay otro partido con el reloj corriendo en esta cancha.'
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
