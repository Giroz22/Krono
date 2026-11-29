import type { ReactNode } from 'react'
import { Link } from '@tanstack/react-router'
import { PanelNav } from '@/components/PanelNav'

/**
 * Marco del área privada: una sola navegación para `/panel`, `/panel/ajustes` y `/admin`.
 *
 * La barra mantiene su ancho y su lugar entre rutas, así el contenido no salta al cambiar de
 * apartado. El encabezado y el pie siguen siendo los de `AppShell`; esto vive dentro del ancho
 * de contenido.
 *
 * Oculta es oculta: el `aside` sale del árbol visual (`hidden`) y la grilla vuelve a una sola
 * columna, sin franja vacía ni riel de iconos. El `nav` sigue en el DOM para que `aria-controls`
 * resuelva; el botón del encabezado es lo que lo trae de vuelta. Como la barra acompaña el flujo
 * de la página —no está fija—, ocultarla no deja ningún control flotando sobre el contenido.
 *
 * El guard de sesión **no** está acá: lo resuelve la ruta de layout (`PanelLayout`), que es la
 * única puerta. `/admin` reutiliza el marco pero tiene su propio guard de rol.
 */
export function PanelShell({
  isAdmin,
  navOpen,
  navId,
  children,
}: {
  isAdmin: boolean
  navOpen: boolean
  navId: string
  children: ReactNode
}) {
  return (
    <div className="panel-layout" data-nav={navOpen ? 'open' : 'closed'}>
      <div className="panel-layout__aside" hidden={!navOpen}>
        <PanelNav isAdmin={isAdmin} navId={navId} />
      </div>

      <main className="panel-layout__main">
        {children}

        {/* Con la barra oculta el contenido no pierde la salida: la portada también se ofrece
            acá, sin repetir el enlace cuando la barra ya lo tiene. */}
        {navOpen ? null : (
          <p className="panel-layout__foot">
            <Link to="/" className="link-quiet">
              Volver a la portada
            </Link>
          </p>
        )}
      </main>
    </div>
  )
}
