import { describe, expect, it } from 'vitest'
import { personSummary, type PersonTournament } from '@/features/people/data'

/**
 * El resumen de la persona: cuántos torneos jugó y con qué gorro.
 *
 * El gorro habitual se cuenta en el cliente sobre las filas del plantel que la tabla ya muestra;
 * el total cuenta torneos distintos, porque alguien puede haber jugado dos equipos del mismo
 * torneo y eso no son dos torneos.
 */
function row(tournamentId: string, capNumber: number | null, playerId = `${tournamentId}-${capNumber}`): PersonTournament {
  return {
    playerId,
    nickname: null,
    capNumber,
    teamName: 'Tiburones',
    tournamentId,
    tournamentName: 'Copa',
    tournamentSlug: 'copa',
    tournamentStatus: 'published',
  }
}

describe('personSummary', () => {
  it('sin filas no inventa gorro y cuenta cero torneos', () => {
    expect(personSummary([])).toEqual({ tournaments: 0, cap: null })
  })

  it('elige el gorro que más repite', () => {
    const summary = personSummary([row('t1', 7), row('t2', 9), row('t3', 9)])
    expect(summary.cap).toEqual({ number: 9, count: 2 })
    expect(summary.tournaments).toBe(3)
  })

  it('a igualdad de usos gana el número más bajo, no el último leído', () => {
    const summary = personSummary([row('t1', 11), row('t2', 4), row('t3', 11), row('t4', 4)])
    expect(summary.cap).toEqual({ number: 4, count: 2 })
  })

  it('una fila sin gorro no inventa un número', () => {
    const summary = personSummary([row('t1', null), row('t2', 7)])
    expect(summary.cap).toEqual({ number: 7, count: 1 })
    expect(summary.tournaments).toBe(2)
  })

  it('sin ningún gorro, el resumen no inventa uno', () => {
    const summary = personSummary([row('t1', null), row('t2', null, 'fila-2')])
    expect(summary.cap).toBeNull()
    expect(summary.tournaments).toBe(2)
  })

  it('los torneos se cuentan distintos: dos equipos del mismo torneo son uno', () => {
    const summary = personSummary([row('t1', 7), row('t1', 7, 'otra-fila')])
    expect(summary.tournaments).toBe(1)
    expect(summary.cap).toEqual({ number: 7, count: 2 })
  })
})
