import type { ReactNode } from 'react'
import { Brand } from '@/components/Brand'
import { SessionEntry } from '@/features/auth/SessionEntry'

/**
 * Único encabezado del sitio público: portada sin sesión, ficha de torneo, partido y equipo.
 *
 * La portada lo usa **sólo sin sesión**: con la sesión abierta se dibuja adentro del área privada,
 * con la barra y el riel del panel (`HomePage` decide el marco).
 *
 * Tres zonas en el sitio público. A la izquierda el control del riel —solo en las rutas con sesión
 * y solo en pantalla angosta, donde el riel cerrado no tiene dónde poner el suyo— y la marca
 * (KRONO con el punto dorado, como enlace a la portada); en el medio la navegación de torneos
 * publicados, que es cómo se elige qué mirar; a la derecha el destino de la persona, que es
 * `Entrar` sin sesión y la entrada de cuenta con sesión (con la apariencia adentro). Los enlaces sueltos
 * a `Panel` y `Admin` ya no viven acá: con una sola puerta de cuenta no se duplica la navegación,
 * y la sección activa se marca en el riel y en el contenido.
 *
 * En el área privada este encabezado **no se dibuja en ningún ancho**: ahí la barra de arriba la
 * pone `PanelTopBar`, que en pantalla angosta junta el control del riel, la marca y la persona en
 * una sola fila. `brand` y `end` quedan como variantes de la pieza para cuando un área necesite
 * esconder una de sus zonas.
 *
 * Las pantallas de acceso (AuthShell) quedan fuera: ahí el encabezado compite con el formulario,
 * que es la única tarea de esas rutas.
 */
export function SiteHeader({
  navToggle,
  nav,
  brand = true,
  end = true,
}: {
  navToggle?: ReactNode
  /**
   * Navegación del sitio público: la lista de torneos publicados, entre la marca y la cuenta.
   * Solo la pasan las pantallas públicas (portada, torneo y partido). El área privada navega
   * con el riel y su encabezado mínimo no lleva navegación.
   */
  nav?: ReactNode
  /** Con el riel expandido o minimizado la marca vive en el riel, no acá. */
  brand?: boolean
  /** Falso cuando la apariencia y la cuenta viven en otra pieza (la barra del área privada). */
  end?: boolean
}) {
  return (
    <header className="site-header">
      {navToggle}

      {brand ? <Brand /> : null}

      {nav}

      {end ? (
        <div className="site-header__end">
          <SessionEntry />
        </div>
      ) : null}
    </header>
  )
}
