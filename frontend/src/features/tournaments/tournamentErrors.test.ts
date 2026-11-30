import { describe, expect, it } from 'vitest'
import { translateCreateTournamentError } from './tournamentErrors'

/**
 * Los errores de la RPC se traducen por **código**. Ni el código ni el mensaje de Postgres
 * llegan a la pantalla, y el código decide además en qué campo se marca el error.
 */

function failure(code: string, message = 'raw postgres text') {
  return translateCreateTournamentError({ code, message })
}

describe('traducción de errores de create_tournament', () => {
  it('marca el nombre y no repite el código crudo', () => {
    const result = failure('KR009', 'tournament_name_invalid')

    expect(result.field).toBe('name')
    expect(result.code).toBe('KR009')
    expect(result.message).toContain('3')
    expect(result.message).toContain('120')
    expect(result.message).not.toContain('KR009')
    expect(result.message).not.toContain('tournament_name_invalid')
  })

  it('marca las fechas cuando el fin es anterior al inicio', () => {
    const result = failure('KR010', 'tournament_dates_invalid')

    expect(result.field).toBe('dates')
    expect(result.message).toBe('La fecha de fin no puede ser anterior a la fecha de inicio.')
  })

  it('marca la sede cuando supera el límite', () => {
    const result = failure('KR011', 'tournament_venue_too_long')

    expect(result.field).toBe('venue')
    expect(result.message).toContain('120')
  })

  it('sin sesión no hay campo: se dice en el aviso del envío', () => {
    const result = failure('KR012', 'not_authenticated')

    expect(result.field).toBeNull()
    expect(result.message).toContain('sesión')
    expect(result.message).not.toContain('KR012')
  })

  it('sin privilegio sobre la RPC se cuenta como sesión vencida', () => {
    expect(failure('42501', 'permission denied for function create_tournament').field).toBeNull()
    expect(failure('42501', 'permission denied for function create_tournament').message).toContain(
      'sesión',
    )
    expect(translateCreateTournamentError({ message: 'JWT expired' }).message).toContain('sesión')
  })

  it('una caída de red se nombra como tal', () => {
    const result = translateCreateTournamentError({ message: 'Failed to fetch' })

    expect(result.field).toBeNull()
    expect(result.message).toContain('conexión')
  })

  it('cualquier otra cosa no revela el mensaje original', () => {
    const result = failure('XX000', 'duplicate key value violates unique constraint')

    expect(result.field).toBeNull()
    expect(result.message).toBe('No pudimos crear el torneo. Probá de nuevo.')
    expect(result.message).not.toContain('duplicate key')
  })

  it('un error que no es objeto tampoco rompe la traducción', () => {
    expect(translateCreateTournamentError('boom').field).toBeNull()
    expect(translateCreateTournamentError(null).message).toContain('Probá de nuevo')
  })
})
