import { Link, useRouter, type LinkProps } from '@tanstack/react-router'
import { ChevronLeft } from 'lucide-react'

/**
 * La vuelta de una pantalla hija: una flecha sola, sin texto.
 *
 * Vuelve a la página anterior cuando hay historial —es lo que la flecha promete— y, si no lo hay
 * (link compartido, pestaña nueva, recarga), va al destino de respaldo que cada pantalla declara.
 * El historial lo sabe el router (`history.canGoBack()`, que lee el índice del estado), no un
 * contador propio: un `history.back()` a ciegas en la primera página sacaría a la persona del sitio.
 *
 * Es un enlace de verdad —no un botón— porque siempre tiene un destino: con historial se
 * intercepta el clic para hacerlo retroceder; sin él, el enlace navega al respaldo. Abrir en otra
 * pestaña o con modificador se respeta tal cual.
 *
 * Dos variantes: `banner` (sobre la foto de una cabecera, con el tratamiento claro que
 * `.banner-header__top` ya le da al enlace discreto) y `page` (suelta sobre la página, con la
 * misma pieza de 44 px que el resto de los controles de icono). El nombre accesible viaja en
 * `aria-label`; nunca hay texto visible.
 */
export function BackButton({
  fallback,
  variant = 'banner',
}: {
  /** Destino cuando no hay historial. Es un `Link` completo, con lo que la ruta necesite. */
  fallback: LinkProps
  variant?: 'banner' | 'page'
}) {
  const router = useRouter()

  return (
    <Link
      {...fallback}
      aria-label="Volver"
      title="Volver"
      /* El respaldo no es la página en la que se está: sin esto, el router marca la vuelta con
         `aria-current="page"` por prefijo y el lector anuncia que esa flecha «es» la página. */
      activeOptions={{ exact: true }}
      className={
        variant === 'banner'
          ? 'link-quiet inline-flex size-11 flex-none items-center justify-center'
          : 'icon-action'
      }
      onClick={(event) => {
        if (event.defaultPrevented) return
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
        // Sin historial previo, el enlace hace lo que dice: el respaldo de la pantalla.
        if (!router.history.canGoBack()) return
        event.preventDefault()
        router.history.back()
      }}
    >
      <ChevronLeft aria-hidden className="icon" size={20} />
    </Link>
  )
}
