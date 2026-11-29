import { useEffect, useState } from 'react'

/**
 * Media query observada desde React.
 *
 * La dirección visual se resuelve en CSS; esto existe solo para los casos en que el
 * comportamiento —no el estilo— cambia con el ancho: un riel lateral en escritorio es
 * navegación; en pantalla angosta es un diálogo modal con trampa de foco y scrim.
 *
 * Sin `matchMedia` (jsdom no lo implementa) se devuelve `fallback`, que es el estado de
 * escritorio: los tests que necesitan el caso angosto lo simulan con un stub explícito en vez de
 * depender del entorno.
 */
export function useMediaQuery(query: string, fallback = true): boolean {
  const [matches, setMatches] = useState(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return fallback
    return window.matchMedia(query).matches
  })

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
    const list = window.matchMedia(query)
    setMatches(list.matches)
    const onChange = (event: MediaQueryListEvent) => setMatches(event.matches)
    list.addEventListener('change', onChange)
    return () => list.removeEventListener('change', onChange)
  }, [query])

  return matches
}

/**
 * Punto de corte del área privada. Tiene que coincidir con el `@media (min-width: 1024px)` de
 * `styles.css`: ahí el riel corre el contenido; acá, deja de ser modal.
 */
export const WIDE_VIEWPORT_QUERY = '(min-width: 1024px)'

export function useWideViewport(): boolean {
  return useMediaQuery(WIDE_VIEWPORT_QUERY)
}
