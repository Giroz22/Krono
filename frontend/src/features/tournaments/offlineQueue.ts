import { useCallback, useEffect, useRef, useState } from 'react'
import type { MatchEventKind } from './liveMatch'
import { useOnline } from '@/lib/useOnline'

/**
 * Jugadas registradas sin conexión.
 *
 * En la pileta el wifi se cae. La mesa no puede dejar de anotar —un gol que no se registra es un
 * resultado que no existe—, así que lo que se anota mientras no hay red se guarda **en este
 * navegador** y se manda solo cuando vuelve la conexión.
 *
 * Decisiones:
 *   * **El `id` lo pone el navegador.** Es la llave del reenvío: si el servidor recibió la jugada
 *     pero se perdió la respuesta, el reintento devuelve la fila que ya está en vez de duplicar el
 *     gol (`record_match_event` con `p_event_id` es idempotente).
 *   * **Se guarda la hora del partido que vio la mesa.** El reloj del servidor sigue corriendo sin
 *     nosotros: sin esto, un gol al 07:30 entraría sellado al minuto en que volvió el wifi.
 *   * **Se reintenta en orden.** Un gol antes de una falta no se puede mandar al revés: el orden de
 *     la cola es el orden en que pasaron las cosas.
 *   * **Solo jugadas.** Iniciar, pausar, tiempos muertos y tiempo de jueces mueven el reloj
 *     autoritativo y no se pueden reconstruir a posteriori: esos controles piden conexión.
 */

const STORAGE_KEY = 'krono:offline-events:v1'

export type QueuedEventInput = {
  kind: MatchEventKind
  teamId: string
  playerId: string | null
  durationMinutes: number | null
  note: string
  isPenalty?: boolean
  offenseCode?: string | null
  isExpulsion?: boolean
  expulsionMinutes?: number | null
}

export type QueuedEvent = {
  /** Id del evento en la base: lo propone este navegador y se reusa en cada reintento. */
  id: string
  matchId: string
  tournamentId: string
  input: QueuedEventInput
  /** Tiempo de juego que la mesa vio al anotarla. */
  clockMs: number
  period: number
  queuedAt: string
  /** Motivo por el que el servidor la rechazó. Una jugada rechazada no se reintenta sola. */
  error: string | null
}

/** Id del evento. `randomUUID` no existe fuera de un contexto seguro; el respaldo mantiene la forma. */
export function newEventId(): string {
  const cryptoApi = globalThis.crypto as Crypto | undefined
  if (cryptoApi?.randomUUID) return cryptoApi.randomUUID()

  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (character) => {
    const random = Math.floor(Math.random() * 16)
    const value = character === 'x' ? random : (random & 0x3) | 0x8
    return value.toString(16)
  })
}

/**
 * ¿El fallo es «no hay red» y no «el servidor dijo que no»?
 *
 * La distinción decide el destino de la jugada: sin red se guarda y se reintenta; si el servidor la
 * rechazó (KR0xx), reintentarla daría el mismo error y hay que decirle a la mesa qué pasó.
 */
export function isOfflineError(failure: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true

  const record = failure as { message?: unknown; details?: unknown; code?: unknown } | null
  const text = [record?.message, record?.details]
    .filter((part): part is string => typeof part === 'string')
    .join(' ')
    .toLowerCase()

  if (text.includes('offline')) return true
  if (text.includes('failed to fetch')) return true
  if (text.includes('networkerror') || text.includes('network request failed')) return true
  if (text.includes('load failed') || text.includes('fetch failed')) return true

  // Un error de PostgREST siempre trae código; un fallo de transporte llega sin él.
  return typeof record?.code === 'string' && record.code === '' && text !== ''
}

/** Texto para la mesa a partir del fallo del servidor o del navegador. */
export function queuedEventError(failure: unknown): string {
  const record = failure as { message?: unknown } | null
  const message = typeof record?.message === 'string' ? record.message : ''
  if (message !== '') return message
  return 'No se pudo guardar la jugada.'
}

// ---------------------------------------------------------------------------
// Persistencia
// ---------------------------------------------------------------------------

const listeners = new Set<() => void>()

function notify() {
  for (const listener of listeners) listener()
}

function isQueuedEvent(value: unknown): value is QueuedEvent {
  const record = value as QueuedEvent | null
  return (
    typeof record?.id === 'string' &&
    typeof record.matchId === 'string' &&
    typeof record.tournamentId === 'string' &&
    typeof record.clockMs === 'number' &&
    typeof record.period === 'number' &&
    typeof record.input === 'object' &&
    record.input !== null
  )
}

/** La cola completa, en el orden en que se anotó. Un almacenamiento roto no rompe la pantalla. */
export function readQueue(): QueuedEvent[] {
  try {
    const raw = globalThis.localStorage?.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter(isQueuedEvent).map((event) => ({ ...event, error: event.error ?? null }))
  } catch {
    return []
  }
}

function writeQueue(events: QueuedEvent[]) {
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(events))
  } catch {
    // Sin almacenamiento (modo privado, cuota llena) la jugada vive en memoria hasta recargar.
  }
  notify()
}

export function queueForMatch(matchId: string): QueuedEvent[] {
  return readQueue().filter((event) => event.matchId === matchId)
}

export function enqueueEvent(event: Omit<QueuedEvent, 'queuedAt' | 'error'>): QueuedEvent[] {
  const queue = readQueue()
  const entry: QueuedEvent = { ...event, queuedAt: new Date().toISOString(), error: null }
  writeQueue([...queue, entry])
  return queueForMatch(event.matchId)
}

export function removeQueuedEvent(id: string) {
  writeQueue(readQueue().filter((event) => event.id !== id))
}

function markFailed(id: string, error: string) {
  writeQueue(readQueue().map((event) => (event.id === id ? { ...event, error } : event)))
}

export function subscribeQueue(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Solo para tests: deja la cola vacía. */
export function clearQueue() {
  writeQueue([])
}

// ---------------------------------------------------------------------------
// Reenvío
// ---------------------------------------------------------------------------

/**
 * Manda la cola en orden.
 *
 * - Éxito: la jugada sale de la cola.
 * - Sin red: se corta y se reintenta más tarde (lo que sigue tampoco va a entrar).
 * - Rechazo del servidor: se marca con el motivo y **no** se reintenta sola; la mesa decide.
 */
export async function flushOfflineEvents(
  deliver: (event: QueuedEvent) => Promise<void>,
): Promise<{ sent: number; failed: number; pending: number }> {
  let sent = 0
  let failed = 0

  for (const event of readQueue()) {
    if (event.error) {
      failed += 1
      continue
    }

    try {
      await deliver(event)
      removeQueuedEvent(event.id)
      sent += 1
    } catch (failure) {
      if (isOfflineError(failure)) break
      markFailed(event.id, queuedEventError(failure))
      failed += 1
    }
  }

  return { sent, failed, pending: readQueue().filter((event) => !event.error).length }
}

/**
 * La cola de un partido, con su reenvío automático.
 *
 * Reintenta al montar, cuando el navegador avisa que volvió la conexión y cada cinco segundos
 * mientras quede algo pendiente. `deliver` es de quien llama: acá no se sabe qué es un gol.
 */
export function useOfflineEvents(
  matchId: string,
  deliver: (event: QueuedEvent) => Promise<void>,
  onDelivered?: (event: QueuedEvent) => void,
) {
  const [events, setEvents] = useState<QueuedEvent[]>(() => queueForMatch(matchId))
  const online = useOnline()

  const deliverRef = useRef(deliver)
  deliverRef.current = deliver
  const deliveredRef = useRef(onDelivered)
  deliveredRef.current = onDelivered

  useEffect(() => {
    setEvents(queueForMatch(matchId))
    return subscribeQueue(() => setEvents(queueForMatch(matchId)))
  }, [matchId])

  const flush = useCallback(async () => {
    if (readQueue().length === 0) return
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return

    await flushOfflineEvents(async (event) => {
      await deliverRef.current(event)
      deliveredRef.current?.(event)
    })
    setEvents(queueForMatch(matchId))
  }, [matchId])

  // Al volver la conexión (o al abrir la pantalla con algo guardado).
  useEffect(() => {
    if (!online) return
    void flush()
  }, [online, flush])

  // Reintento mientras el navegador dice que hay red y la cola no está vacía: a veces el aviso de
  // «online» llega antes de que el wifi sirva de verdad.
  const pending = events.filter((event) => !event.error).length
  useEffect(() => {
    if (!online || pending === 0) return
    const timer = setInterval(() => void flush(), 5_000)
    return () => clearInterval(timer)
  }, [online, pending, flush])

  return {
    events,
    pending: events.filter((event) => !event.error),
    failed: events.filter((event) => event.error),
    enqueue: (event: Omit<QueuedEvent, 'queuedAt' | 'error'>) => setEvents(enqueueEvent(event)),
    dismiss: (id: string) => {
      removeQueuedEvent(id)
      setEvents(queueForMatch(matchId))
    },
    flush,
  }
}
