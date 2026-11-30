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
 * En el área privada de escritorio la marca **se omite** (`brand={false}`): ya está en la parte
 * superior del riel, y dos veces la misma palabra a la misma altura es ruido. La zona derecha no
 * se corre por eso —el bloque final crece y se alinea a la derecha—, así el encabezado conserva su
 * fila de 72 px.
 *
 * En pantalla angosta el control va delante de la marca, no después: ahí es la primera parada del
 * teclado y el único acceso al riel, que está fuera de pantalla.
 *
 * Las pantallas de acceso (AuthShell) quedan fuera: ahí el encabezado compite con el formulario,
 * que es la única tarea de esas rutas.
 */
export function SiteHeader({
  navToggle,
  brand = true,
}: {
  navToggle?: ReactNode
  /** Con el riel expandido o minimizado la marca vive en el riel, no acá. */
  brand?: boolean
}) {
  return (
    <header className="site-header">
      {navToggle}

      {brand ? <Brand /> : null}

      <div className="site-header__end">
        <ThemeToggle />
        <SessionEntry />
      </div>
    </header>
  )
}
