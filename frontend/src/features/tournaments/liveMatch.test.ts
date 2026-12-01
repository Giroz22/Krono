import { describe, expect, it } from 'vitest'
import { expulsionRemainingMs } from './liveMatch'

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
