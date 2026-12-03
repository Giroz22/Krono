import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { forgetScroll, recallScroll, rememberScroll } from '@/lib/scrollMemory'

/**
 * Memoria de scroll por URL: la posición de cada pantalla visitada se guarda en la sesión del
 * navegador y se recupera al volver. Es lo que hace que retroceder desde una ficha devuelva al
 * mismo renglón, no al principio de la página.
 */

describe('memoria de scroll', () => {
  beforeEach(forgetScroll)
  afterEach(forgetScroll)

  it('guarda y devuelve la posición de una URL', () => {
    rememberScroll('/panel/torneos/copa?seccion=deportistas', 640)

    expect(recallScroll('/panel/torneos/copa?seccion=deportistas')).toBe(640)
  })

  it('cada pestaña tiene su propia posición', () => {
    rememberScroll('/panel/torneos/copa?seccion=deportistas', 640)
    rememberScroll('/panel/torneos/copa?seccion=fixture', 120)

    expect(recallScroll('/panel/torneos/copa?seccion=deportistas')).toBe(640)
    expect(recallScroll('/panel/torneos/copa?seccion=fixture')).toBe(120)
    expect(recallScroll('/panel/torneos/copa')).toBeNull()
  })

  it('la última visita manda sobre la anterior', () => {
    rememberScroll('/panel', 900)
    rememberScroll('/panel', 30)

    expect(recallScroll('/panel')).toBe(30)
  })

  it('una URL que nunca se visitó no tiene posición', () => {
    expect(recallScroll('/panel/ajustes')).toBeNull()
  })

  it('no acumula una entrada por visita', () => {
    for (let visit = 0; visit < 200; visit += 1) rememberScroll('/panel', visit)

    // Se guarda una sola clave por URL: 200 visitas no son 200 entradas.
    const stored = JSON.parse(window.sessionStorage.getItem('krono.scroll.positions') ?? '{}')
    expect(Object.keys(stored)).toHaveLength(1)
    expect(stored['/panel']).toBe(199)
  })
})
