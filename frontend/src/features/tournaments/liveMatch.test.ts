import { describe, expect, it } from 'vitest'
import {
  expulsionRemainingMs,
  liveElapsedMs,
  livePeriodMs,
  liveTotalMs,
  nextClockChangeMs,
  type MatchClock,
} from './liveMatch'

/**
 * Muestra del servidor con los valores por defecto de un partido recién arrancado.
 *
 * El generador de tipos marca como no nulos los sellos de tiempo que la RPC puede devolver en nulo
 * (los que existen solo mientras hay una cuenta en curso); el valor real sí es nulo.
 */
function clock(patch: Partial<MatchClock> = {}): MatchClock {
  return {
    clock_state: 'running',
    period: 1,
    elapsed_ms: 0,
    period_ms: 0,
    period_minutes: 15,
    home_score: 0,
    away_score: 0,
    started_at: '2027-03-14T09:00:00Z',
    timeout_ends_at: null,
    timeout_team_id: null,
    referee_timeout_started_at: null,
    intermission_ends_at: null,
    total_ms: 0,
    capacity_ms: 1_800_000,
    ...patch,
  } as MatchClock
}

describe('expulsionRemainingMs', () => {
  it('descuenta el tiempo de juego corrido desde la falta', () => {
    const expulsion = { clock_ms: 60_000, expulsion_minutes: 5 }
    expect(expulsionRemainingMs(expulsion, 60_000)).toBe(300_000)
    expect(expulsionRemainingMs(expulsion, 180_000)).toBe(180_000)
  })

  it('no se pasa de cero cuando ya cumplió', () => {
    const expulsion = { clock_ms: 0, expulsion_minutes: 2 }
    expect(expulsionRemainingMs(expulsion, 900_000)).toBe(0)
  })

  it('con el reloj pausado el descuento no avanza', () => {
    const expulsion = { clock_ms: 120_000, expulsion_minutes: 2 }
    expect(expulsionRemainingMs(expulsion, 150_000)).toBe(90_000)
    // El partido sigue pausado: el reloj del servidor devuelve el mismo total.
    expect(expulsionRemainingMs(expulsion, 150_000)).toBe(90_000)
  })

  it('una expulsión sin minutos no tiene saldo', () => {
    expect(expulsionRemainingMs({ clock_ms: 0, expulsion_minutes: null }, 0)).toBe(0)
  })
})

describe('el reloj no pasa del tiempo reglamentario', () => {
  it('el tiempo de juego se clava en la duración del partido', () => {
    const sample = clock({ elapsed_ms: 1_795_000, period: 2, period_ms: 895_000 })
    // Treinta segundos de pared después de la muestra no agregan medio minuto de juego.
    expect(liveElapsedMs(sample, 1_000, 31_000)).toBe(1_800_000)
  })

  it('el período no muestra más que su duración, aunque la muestra sea vieja', () => {
    const sample = clock({ elapsed_ms: 890_000, period_ms: 890_000 })
    expect(livePeriodMs(sample, 1_000, 61_000)).toBe(900_000)
  })

  it('la duración del partido se sella al cumplirse el tiempo, no cuando alguien lo cierra', () => {
    // Muestra a los 29 minutos de juego: 31 de pared (entretiempo adentro). Falta un minuto de juego.
    const sample = clock({
      period: 2,
      elapsed_ms: 1_740_000,
      period_ms: 840_000,
      total_ms: 1_860_000,
    })
    // Tres minutos de pared después, el partido ya terminó: la duración no sigue subiendo.
    expect(liveTotalMs(sample, 1_000, 181_000)).toBe(1_920_000)
    // El servidor ya lo devuelve terminado: manda su cifra, sin interpolar.
    const finished = clock({ ...sample, clock_state: 'finished', total_ms: 1_920_000 })
    expect(liveTotalMs(finished, 1_000, 999_000)).toBe(1_920_000)
  })

  it('con el reloj pausado la duración sigue, porque el partido todavía está en juego', () => {
    const sample = clock({ clock_state: 'paused', elapsed_ms: 300_000, total_ms: 420_000 })
    expect(liveTotalMs(sample, 1_000, 61_000)).toBe(480_000)
  })
})

describe('nextClockChangeMs', () => {
  it('avisa cuándo se cumple el período en curso', () => {
    const sample = clock({ period_ms: 840_000 })
    expect(nextClockChangeMs(sample, 1_000, 11_000)).toBe(50_000)
  })

  it('avisa cuándo termina el entretiempo o un tiempo muerto', () => {
    const intermission = clock({
      clock_state: 'paused',
      intermission_ends_at: '2027-03-14T09:18:00Z',
    })
    expect(nextClockChangeMs(intermission, 0, Date.parse('2027-03-14T09:17:00Z'))).toBe(60_000)

    const timeout = clock({ clock_state: 'paused', timeout_ends_at: '2027-03-14T09:18:00Z' })
    expect(nextClockChangeMs(timeout, 0, Date.parse('2027-03-14T09:17:30Z'))).toBe(30_000)
  })

  it('sin nada por delante no hay nada que pedir', () => {
    expect(nextClockChangeMs(clock({ clock_state: 'idle' }), 0, 0)).toBeNull()
    expect(nextClockChangeMs(null, 0, 0)).toBeNull()
  })
})
