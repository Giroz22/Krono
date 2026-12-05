import { describe, expect, it } from 'vitest'
import { matchesSearch, normalizeSearch } from '@/lib/search'

/**
 * La búsqueda de listas: sin mayúsculas y sin acentos, y sin adivinar.
 *
 * Lo que se prueba es la promesa que la persona ve: escribir «munoz» encuentra a Muñoz y una
 * búsqueda que no está en la fila no la deja pasar.
 */
describe('búsqueda de listas', () => {
  it('normaliza mayúsculas, acentos y espacios de los extremos', () => {
    expect(normalizeSearch('  Muñoz  ')).toBe('munoz')
    expect(normalizeSearch('PÉREZ')).toBe('perez')
    expect(normalizeSearch('Sub 19')).toBe('sub 19')
  })

  it('sin búsqueda entra todo', () => {
    expect(matchesSearch('', 'lo que sea')).toBe(true)
    expect(matchesSearch('   ', 'lo que sea')).toBe(true)
  })

  it('encuentra sin acentos ni mayúsculas, en cualquiera de los campos', () => {
    expect(matchesSearch('munoz', 'Ana', 'Muñoz')).toBe(true)
    expect(matchesSearch('ANA', 'ana', null)).toBe(true)
    expect(matchesSearch('perez', 'José', 'Pérez')).toBe(true)
    expect(matchesSearch('focas', 'Focas', 'Orcas')).toBe(true)
  })

  it('no encuentra lo que la fila no dice', () => {
    expect(matchesSearch('tiburones', 'Focas', 'Orcas')).toBe(false)
  })

  it('saltea los campos vacíos sin romper', () => {
    expect(matchesSearch('ana', null, undefined, 'Ana Lucía')).toBe(true)
    expect(matchesSearch('ana', null, undefined)).toBe(false)
  })
})
