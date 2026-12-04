import { afterEach, describe, expect, it } from 'vitest'
import { lockScroll } from './scrollLock'

/**
 * El bloqueo del fondo se prueba por lo que se ve en el documento: `body.style.overflow`. El
 * caso que importa es el que rompía la aplicación —dos bloqueos solapados cerrando en el orden
 * inverso al que se abrieron— porque dejaba el `body` en `hidden` y la página sin scroll hasta
 * recargar.
 */
function overflow() {
  return document.body.style.overflow
}

afterEach(() => {
  document.body.style.overflow = ''
  document.body.style.paddingInlineEnd = ''
})

describe('lockScroll', () => {
  it('bloquea al entrar y devuelve el valor original al salir', () => {
    const release = lockScroll()
    expect(overflow()).toBe('hidden')
    release()
    expect(overflow()).toBe('')
  })

  it('devuelve lo que había, no un valor fijo', () => {
    document.body.style.overflow = 'auto'
    const release = lockScroll()
    expect(overflow()).toBe('hidden')
    release()
    expect(overflow()).toBe('auto')
  })

  it('cierra en el orden inverso: el último que sale es el que destraba', () => {
    const first = lockScroll()
    const second = lockScroll()

    second()
    // El primero sigue abierto: el fondo tiene que seguir bloqueado.
    expect(overflow()).toBe('hidden')

    first()
    expect(overflow()).toBe('')
  })

  it('cierra en el mismo orden en que abrió: no se queda trabado', () => {
    const first = lockScroll()
    const second = lockScroll()

    first()
    expect(overflow()).toBe('hidden')

    second()
    // Esta es la combinación que dejaba el `body` en `hidden` para siempre.
    expect(overflow()).toBe('')
  })

  it('liberar dos veces no descuenta de más', () => {
    const first = lockScroll()
    const second = lockScroll()

    first()
    first()
    expect(overflow()).toBe('hidden')

    second()
    expect(overflow()).toBe('')
  })

  it('compensa el ancho de la barra una sola vez y lo devuelve al salir', () => {
    document.body.style.paddingInlineEnd = '4px'

    const railLock = lockScroll({ compensateScrollbar: true })
    const dialogLock = lockScroll({ compensateScrollbar: true })

    dialogLock()
    railLock()
    expect(document.body.style.paddingInlineEnd).toBe('4px')
  })
})
