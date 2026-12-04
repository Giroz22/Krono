import { describe, expect, it } from 'vitest'
import { canTransition, nextStatuses, visibilityHint, visibilityWord } from './status'

describe('ciclo de vida del torneo', () => {
  it('el borrador sólo se publica o se cancela', () => {
    expect(nextStatuses('draft')).toEqual(['published', 'cancelled'])
    expect(canTransition('draft', 'published')).toBe(true)
    expect(canTransition('draft', 'cancelled')).toBe(true)
    expect(canTransition('draft', 'in_progress')).toBe(false)
    expect(canTransition('draft', 'finished')).toBe(false)
  })

  it('el torneo publicado se retira, arranca o se cancela', () => {
    expect(nextStatuses('published')).toEqual(['draft', 'in_progress', 'cancelled'])
    expect(canTransition('published', 'finished')).toBe(false)
  })

  it('en curso termina o se cancela, y no vuelve a borrador', () => {
    expect(nextStatuses('in_progress')).toEqual(['finished', 'cancelled'])
    expect(canTransition('in_progress', 'draft')).toBe(false)
    expect(canTransition('in_progress', 'published')).toBe(false)
  })

  it('finalizado se reabre para corregir y cancelado se reactiva', () => {
    expect(nextStatuses('finished')).toEqual(['in_progress'])
    expect(nextStatuses('cancelled')).toEqual(['draft'])
  })

  it('repetir el estado actual es un no-op válido', () => {
    expect(canTransition('draft', 'draft')).toBe(true)
    expect(canTransition('cancelled', 'cancelled')).toBe(true)
  })
})

describe('visibilidad según el estado', () => {
  it('en borrador promete, no afirma: todavía no se anunció', () => {
    expect(visibilityWord('draft', true)).toBe('Será público')
    expect(visibilityWord('draft', false)).toBe('Será privado')
  })

  it('publicado dice lo que es', () => {
    expect(visibilityWord('published', true)).toBe('Público')
    expect(visibilityWord('published', false)).toBe('Privado')
    expect(visibilityWord('in_progress', false)).toBe('Privado')
  })

  it('privado lo ven las personas invitadas, no cualquiera', () => {
    expect(visibilityHint('published', false)).toBe('Solo lo ven las personas invitadas.')
    expect(visibilityHint('draft', true)).toBe('Cualquiera lo verá cuando lo publiques.')
  })
})
