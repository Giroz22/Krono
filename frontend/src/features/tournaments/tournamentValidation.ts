import type { Database } from '@/lib/database.types'
import { DEFAULT_TIME_ZONE } from '@/lib/timeZones'

/**
 * Validación de forma del alta de un torneo, en el cliente.
 *
 * Son funciones puras y espejan los límites que aplica `public.create_tournament` en la base:
 * nombre recortado de 3 a 120, fin no anterior al inicio y sede recortada de hasta 120. La
 * validación real sigue siendo la del servidor (RLS y la RPC no confían en esto); acá se evita el
 * viaje de ida y vuelta y se dice el error al lado del campo que lo tiene.
 */

export const TOURNAMENT_NAME_MIN = 3
export const TOURNAMENT_NAME_MAX = 120
export const TOURNAMENT_VENUE_MAX = 120

export type TournamentCategory = Database['public']['Enums']['tournament_category']
export type TournamentFormat = Database['public']['Enums']['tournament_format']

/** Lo que el formulario mantiene mientras se completa. Vacío es "sin elegir", no un valor. */
export type TournamentDraft = {
  name: string
  category: TournamentCategory | ''
  format: TournamentFormat | ''
  startsOn: string
  endsOn: string
  venue: string
  /**
   * Huso IANA de la sede. Nace con el del producto (`America/Bogota`) y se corrige en los datos del
   * torneo. No se valida acá: el servidor rechaza lo que no exista (`KR087`). Es el dato que
   * convierte la hora del calendario en un instante.
   */
  timeZone: string
}

export type TournamentField = 'name' | 'category' | 'format' | 'dates' | 'venue'

export type TournamentFieldErrors = Record<TournamentField, string | null>

export const EMPTY_DRAFT: TournamentDraft = {
  name: '',
  category: '',
  format: '',
  startsOn: '',
  endsOn: '',
  venue: '',
  // El huso del producto, no el del navegador: por ahora todos los torneos son de Bogotá.
  timeZone: DEFAULT_TIME_ZONE,
}

export function emptyFieldErrors(): TournamentFieldErrors {
  return { name: null, category: null, format: null, dates: null, venue: null }
}

/** El orden de los campos es el orden en que se corrigen: el foco va al primero inválido. */
export const TOURNAMENT_FIELD_ORDER: readonly TournamentField[] = [
  'name',
  'category',
  'format',
  'dates',
  'venue',
]

export function nameError(value: string): string | null {
  const name = value.trim()
  if (name === '') return 'El nombre es obligatorio.'
  if (name.length < TOURNAMENT_NAME_MIN) {
    return `El nombre necesita al menos ${TOURNAMENT_NAME_MIN} caracteres.`
  }
  if (name.length > TOURNAMENT_NAME_MAX) {
    return `El nombre admite hasta ${TOURNAMENT_NAME_MAX} caracteres.`
  }
  return null
}

export function categoryError(value: TournamentDraft['category']): string | null {
  return value === '' ? 'Elegí una categoría.' : null
}

export function formatError(value: TournamentDraft['format']): string | null {
  return value === '' ? 'Elegí un formato.' : null
}

/**
 * Las dos fechas son un solo dato: se comparan como fechas ISO (`aaaa-mm-dd`, que ordena igual
 * como texto) y la regla solo existe cuando están las dos. Un borrador puede nacer sin fechas o
 * con una sola.
 */
export function datesError(startsOn: string, endsOn: string): string | null {
  if (startsOn !== '' && endsOn !== '' && endsOn < startsOn) {
    return 'La fecha de fin no puede ser anterior a la fecha de inicio.'
  }
  return null
}

export function venueError(value: string): string | null {
  return value.trim().length > TOURNAMENT_VENUE_MAX
    ? `La sede admite hasta ${TOURNAMENT_VENUE_MAX} caracteres.`
    : null
}

export function validateDraft(draft: TournamentDraft): TournamentFieldErrors {
  return {
    name: nameError(draft.name),
    category: categoryError(draft.category),
    format: formatError(draft.format),
    dates: datesError(draft.startsOn, draft.endsOn),
    venue: venueError(draft.venue),
  }
}

/** Primer campo con error, en orden de lectura. `null` cuando el borrador es válido. */
export function firstInvalidField(errors: TournamentFieldErrors): TournamentField | null {
  return TOURNAMENT_FIELD_ORDER.find((field) => errors[field] !== null) ?? null
}
