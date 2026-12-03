import { useEffect } from 'react'
import { useRouterState } from '@tanstack/react-router'
import { recallScroll, rememberScroll } from '@/lib/scrollMemory'

/** ~40 cuadros (medio segundo largo) alcanzan para que llegue el contenido de una consulta. */
const RETRIES = 40

/**
 * Devuelve cada URL al punto donde se dejó.
 *
 * Montado en la raíz, escucha el cambio de URL: al salir guarda `scrollY` de la URL que se abandona
 * y al entrar la repone. Nuevo destino sin memoria arranca arriba —cambiar de pestaña en un torneo
 * no puede dejar la vista a mitad de la lista anterior—.
 *
 * Las pantallas cargan datos después de montarse, así que la reposición se reintenta unos cuadros:
 * sin eso, `scrollTo` cae sobre una página todavía corta y el navegador recorta a cero.
 */
export function ScrollMemory() {
  const href = useRouterState({ select: (state) => state.location.href })

  useEffect(() => {
    const saved = recallScroll(href)
    let frame = 0
    let tries = 0

    function settle() {
      if (saved === null) {
        window.scrollTo(0, 0)
        return
      }
      window.scrollTo(0, saved)
      tries += 1
      if (tries < RETRIES && window.scrollY !== saved) frame = requestAnimationFrame(settle)
    }

    frame = requestAnimationFrame(settle)

    return () => {
      cancelAnimationFrame(frame)
      rememberScroll(href, window.scrollY)
    }
  }, [href])

  return null
}
