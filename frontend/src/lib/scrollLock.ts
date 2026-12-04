/**
 * Bloqueo del scroll del fondo, con contador y un solo dueño del `body`.
 *
 * Tres piezas lo necesitan —la ventana centrada, el riel en overlay y el fixture a pantalla
 * completa— y ninguna sabe de las otras. Mientras cada una guardaba y devolvía su propio
 * `body.style.overflow`, había un orden que dejaba el cuerpo bloqueado **para siempre**: la que
 * cerraba último devolvía el `hidden` que había visto al abrirse. Y como el documento no se
 * remonta al navegar, la pantalla se quedaba sin scroll en cualquier parte de la aplicación hasta
 * recargar: el síntoma es «no me deja seguir bajando» sin ninguna razón visible.
 *
 * Acá el estilo original se guarda una sola vez —cuando el contador pasa de 0 a 1— y se devuelve
 * una sola vez, cuando vuelve a 0. El orden de cierre deja de importar.
 *
 * Devuelve su función de liberación; llamarla dos veces no hace nada.
 */
type Saved = {
  overflow: string
  paddingInlineEnd: string
  compensated: boolean
}

let locks = 0
let saved: Saved | null = null

export function lockScroll({ compensateScrollbar = false } = {}): () => void {
  if (locks === 0) {
    const { body } = document
    saved = {
      overflow: body.style.overflow,
      paddingInlineEnd: body.style.paddingInlineEnd,
      compensated: false,
    }
    body.style.overflow = 'hidden'
  }

  locks += 1

  // La compensación del ancho de la barra la pide el riel, que es la única que corre el contenido
  // cuando aparece su overlay. Se aplica una sola vez aunque se pida dos veces.
  if (compensateScrollbar && saved && !saved.compensated) {
    const { body, documentElement } = document
    const scrollbar = window.innerWidth - documentElement.clientWidth
    if (scrollbar > 0) body.style.paddingInlineEnd = `${scrollbar}px`
    saved.compensated = true
  }

  let released = false
  return () => {
    if (released) return
    released = true
    locks -= 1
    if (locks > 0 || !saved) return

    const { body } = document
    body.style.overflow = saved.overflow
    body.style.paddingInlineEnd = saved.paddingInlineEnd
    saved = null
  }
}
