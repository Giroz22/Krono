import type { ReactNode } from 'react'
import { Brand } from '@/components/Brand'
import { ThemeToggle } from '@/components/ThemeToggle'
import { SessionEntry } from '@/features/auth/SessionEntry'

/**
 * Único encabezado de la aplicación: portada, `/panel` y `/admin` usan este.
 *
 * Dos zonas y nada más. A la izquierda el control del riel —solo en las rutas con sesión y solo
 * en pantalla angosta, donde el riel cerrado no tiene dónde poner el suyo— y la marca (KRONO con
 * el punto dorado, como enlace a la portada); a la derecha el selector de apariencia y el destino
 * de la persona, que es `Entrar` sin sesión y la entrada de cuenta con sesión. Los enlaces sueltos
 * a `Panel` y `Admin` ya no viven acá: con una sola puerta de cuenta no se duplica la navegación,
 * y la sección activa se marca en el riel y en el contenido.
 *
 * En el área privada de escritorio el encabezado **no existe**: la marca, el control del riel, la
 * apariencia y la cuenta viven en el riel. Abajo de 1024 px vuelve, reducido al control y la
 * marca (`brand`, `end={false}`): el riel está fuera de pantalla y alguien tiene que abrirlo, y
 * lo que se elige o se administra cabe en el riel.
 *
 * Las pantallas de acceso (AuthShell) quedan fuera: ahí el encabezado compite con el formulario,
 * que es la única tarea de esas rutas.
 */
export function SiteHeader({
  navToggle,
  brand = true,
  end = true,
}: {
  navToggle?: ReactNode
  /** Con el riel expandido o minimizado la marca vive en el riel, no acá. */
  brand?: boolean
  /** Falso en el área privada de pantalla angosta: la apariencia y la cuenta viven en el riel. */
  end?: boolean
}) {
  return (
    <header className="site-header">
      {navToggle}

      {brand ? <Brand /> : null}

      {end ? (
        <div className="site-header__end">
          <ThemeToggle />
          <SessionEntry />
        </div>
      ) : null}
    </header>
  )
}
