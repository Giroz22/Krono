import { useEffect } from 'react'
import { useRouterState } from '@tanstack/react-router'

/** ~40 cuadros (medio segundo largo) alcanzan para que llegue el contenido de una consulta. */
const RETRIES = 40

/**
 * Cada pantalla nueva arranca arriba.
 *
 * Antes la posición se recordaba por URL y volver a un torneo devolvía al punto donde se había
 * dejado. Se quitó a propósito: cambiar de sección dejaba la vista a mitad de la lista anterior y
 * lo que se quiere es empezar a leer desde el principio. Los cambios de sección dentro de un mismo
 * torneo no pasan por acá (solo se mira el `pathname`): los resuelve la propia pantalla, que deja
 * la barra de secciones arriba.
 *
 * Las pantallas cargan datos después de montarse, así que el `scrollTo` se reintenta unos cuadros:
 * sin eso cae sobre una página todavía corta y el navegador recorta a cero.
 */
export function ScrollToTop() {
  const pathname = useRouterState({ select: (state) => state.location.pathname })

  useEffect(() => {
    let frame = 0
    let tries = 0

    function settle() {
      window.scrollTo(0, 0)
      tries += 1
      if (tries < RETRIES && window.scrollY !== 0) frame = requestAnimationFrame(settle)
    }

    frame = requestAnimationFrame(settle)
    return () => cancelAnimationFrame(frame)
  }, [pathname])

  return null
}
