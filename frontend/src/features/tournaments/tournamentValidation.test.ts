import { describe, expect, it } from 'vitest'
import {
  EMPTY_DRAFT,
  TOURNAMENT_NAME_MAX,
  TOURNAMENT_VENUE_MAX,
  categoryError,
  datesError,
  firstInvalidField,
  formatError,
  nameError,
  validateDraft,
  venueError,
  type TournamentDraft,
} from './tournamentValidation'

/**
 * Validación de forma del alta: los mismos límites que aplica `create_tournament` en la base,
 * sobre el valor ya recortado. Un borrador válido es el que puede viajar.
 */

const valid: TournamentDraft = {
  name: 'Copa Primavera',
  category: 'mixed',
  format: 'round_robin',
  startsOn: '2026-03-14',
  endsOn: '2026-03-15',
  venue: 'Pileta del Club',
  timeZone: 'America/Argentina/Buenos_Aires',
}

describe('nombre del torneo', () => {
  it('es obligatorio', () => {
    expect(nameError('')).toBe('El nombre es obligatorio.')
    expect(nameError('   ')).toBe('El nombre es obligatorio.')
  })

  it('exige al menos 3 caracteres, contando el nombre recortado', () => {
    expect(nameError('ab')).toBe('El nombre necesita al menos 3 caracteres.')
    expect(nameError('  ab  ')).toBe('El nombre necesita al menos 3 caracteres.')
    expect(nameError('abc')).toBeNull()
    expect(nameError('  abc  ')).toBeNull()
  })

  it('admite hasta 120 caracteres', () => {
    expect(nameError('a'.repeat(TOURNAMENT_NAME_MAX))).toBeNull()
    expect(nameError('a'.repeat(TOURNAMENT_NAME_MAX + 1))).toBe(
      `El nombre admite hasta ${TOURNAMENT_NAME_MAX} caracteres.`,
    )
  })
})

describe('categoría y formato', () => {
  it('se eligen: vacío no es una respuesta', () => {
    expect(categoryError('')).toBe('Elegí una categoría.')
    expect(categoryError('mixed')).toBeNull()
    expect(formatError('')).toBe('Elegí un formato.')
    expect(formatError('groups_playoff')).toBeNull()
  })
})

describe('fechas', () => {
  it('la regla solo existe cuando están las dos', () => {
    expect(datesError('', '')).toBeNull()
    expect(datesError('2026-03-14', '')).toBeNull()
    expect(datesError('', '2026-03-14')).toBeNull()
  })

  it('el fin no puede ser anterior al inicio', () => {
    expect(datesError('2026-03-15', '2026-03-14')).toBe(
      'La fecha de fin no puede ser anterior a la fecha de inicio.',
    )
    expect(datesError('2026-03-14', '2026-03-14')).toBeNull()
    expect(datesError('2026-03-14', '2026-03-15')).toBeNull()
  })
})

describe('sede', () => {
  it('es opcional y admite hasta 120 caracteres recortados', () => {
    expect(venueError('')).toBeNull()
    expect(venueError('a'.repeat(TOURNAMENT_VENUE_MAX))).toBeNull()
    expect(venueError(` ${'a'.repeat(TOURNAMENT_VENUE_MAX)} `)).toBeNull()
    expect(venueError('a'.repeat(TOURNAMENT_VENUE_MAX + 1))).toBe(
      `La sede admite hasta ${TOURNAMENT_VENUE_MAX} caracteres.`,
    )
  })
})

describe('validateDraft', () => {
  it('un borrador completo y en orden no tiene errores', () => {
    expect(validateDraft(valid)).toEqual({
      name: null,
      category: null,
      format: null,
      dates: null,
      venue: null,
    })
  })

  it('el vacío exige nombre, categoría y formato, y deja fechas y sede como opcionales', () => {
    const errors = validateDraft(EMPTY_DRAFT)
    expect(errors.name).not.toBeNull()
    expect(errors.category).not.toBeNull()
    expect(errors.format).not.toBeNull()
    expect(errors.dates).toBeNull()
    expect(errors.venue).toBeNull()
  })

  it('el primer inválido va en orden de lectura: nombre, categoría, formato, fechas, sede', () => {
    expect(firstInvalidField(validateDraft(EMPTY_DRAFT))).toBe('name')
    expect(firstInvalidField(validateDraft({ ...EMPTY_DRAFT, name: 'Copa' }))).toBe('category')
    expect(firstInvalidField(validateDraft({ ...valid, endsOn: '2026-03-01' }))).toBe('dates')
    expect(firstInvalidField(validateDraft(valid))).toBeNull()
  })
})
