import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  clearQueue,
  enqueueEvent,
  flushOfflineEvents,
  isOfflineError,
  newEventId,
  queueForMatch,
  queuedEventError,
  readQueue,
  removeQueuedEvent,
  type QueuedEvent,
} from './offlineQueue'

/**
 * La cola de jugadas sin conexión.
 *
 * Lo que importa: nada se pierde, el orden se respeta y un rechazo del servidor no se reintenta
 * para siempre ni bloquea a las jugadas que vienen detrás.
 */

function queue(input: { matchId?: string; kind?: 'goal' | 'foul' } = {}) {
  return enqueueEvent({
    id: newEventId(),
    matchId: input.matchId ?? 'm1',
    tournamentId: 'tour-1',
    input: {
      kind: input.kind ?? 'goal',
      teamId: 't1',
      playerId: null,
      durationMinutes: null,
      note: '',
    },
    clockMs: 60_000,
    period: 1,
  })
}

const networkError = { message: 'Failed to fetch', code: '', details: 'TypeError: Failed to fetch' }
const rejection = { message: 'event_invalid', code: 'KR076', details: null }

const originalOnline = navigator.onLine

beforeEach(() => {
  clearQueue()
})

afterEach(() => {
  clearQueue()
  Object.defineProperty(navigator, 'onLine', { value: originalOnline, configurable: true })
})

describe('guardar y leer', () => {
  it('arranca vacía y guarda la jugada con su hora', () => {
    expect(readQueue()).toEqual([])

    queue()
    const [entry] = readQueue()
    expect(entry).toMatchObject({ matchId: 'm1', clockMs: 60_000, period: 1, error: null })
    expect(entry?.input.kind).toBe('goal')
    expect(entry?.queuedAt).toEqual(expect.any(String))
  })

  it('separa la cola por partido', () => {
    queue({ matchId: 'm1' })
    queue({ matchId: 'm2' })

    expect(queueForMatch('m1')).toHaveLength(1)
    expect(queueForMatch('m2')).toHaveLength(1)
    expect(queueForMatch('m3')).toHaveLength(0)
  })

  it('un almacenamiento roto no rompe la pantalla', () => {
    localStorage.setItem('krono:offline-events:v1', '{no es json')
    expect(readQueue()).toEqual([])
  })

  it('descartar una jugada la saca de la cola', () => {
    queue()
    const [entry] = readQueue()
    removeQueuedEvent(entry?.id ?? '')
    expect(readQueue()).toEqual([])
  })
})

describe('reenviar', () => {
  it('manda en el orden en que se anotó y vacía la cola', async () => {
    queue({ kind: 'goal' })
    queue({ kind: 'foul' })

    const sent: QueuedEvent[] = []
    const result = await flushOfflineEvents(async (event) => {
      sent.push(event)
    })

    expect(sent.map((event) => event.input.kind)).toEqual(['goal', 'foul'])
    expect(result).toMatchObject({ sent: 2, failed: 0, pending: 0 })
    expect(readQueue()).toEqual([])
  })

  it('sin red se corta y no se pierde nada', async () => {
    queue({ kind: 'goal' })
    queue({ kind: 'foul' })

    const result = await flushOfflineEvents(async () => {
      throw networkError
    })

    expect(result.sent).toBe(0)
    expect(readQueue()).toHaveLength(2)
    expect(readQueue().every((event) => event.error === null)).toBe(true)
  })

  it('un rechazo del servidor se marca y no frena a las demás', async () => {
    queue({ kind: 'goal' })
    queue({ kind: 'foul' })

    const result = await flushOfflineEvents(async (event) => {
      if (event.input.kind === 'goal') throw rejection
    })

    expect(result).toMatchObject({ sent: 1, failed: 1 })
    const [rejected] = readQueue()
    expect(rejected?.input.kind).toBe('goal')
    expect(rejected?.error).toContain('event_invalid')
  })

  it('una jugada rechazada no se reintenta sola', async () => {
    queue()
    await flushOfflineEvents(async () => {
      throw rejection
    })

    let attempts = 0
    await flushOfflineEvents(async () => {
      attempts += 1
    })
    expect(attempts).toBe(0)
  })
})

describe('¿es un problema de red o el servidor dijo que no?', () => {
  it('reconoce el navegador sin conexión', () => {
    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true })
    expect(isOfflineError(new Error('cualquier cosa'))).toBe(true)
  })

  it('reconoce los fallos de transporte de supabase', () => {
    expect(isOfflineError(networkError)).toBe(true)
    expect(isOfflineError({ message: 'NetworkError when attempting to fetch resource.' })).toBe(true)
    expect(isOfflineError({ message: 'TypeError: Load failed' })).toBe(true)
  })

  it('no confunde un rechazo de la base con un corte de red', () => {
    expect(isOfflineError(rejection)).toBe(false)
    expect(isOfflineError({ message: 'match_finished', code: 'KR074' })).toBe(false)
  })

  it('el motivo que ve la mesa es el que dio el servidor', () => {
    expect(queuedEventError(rejection)).toBe('event_invalid')
    expect(queuedEventError(null)).toBe('No se pudo guardar la jugada.')
  })
})
