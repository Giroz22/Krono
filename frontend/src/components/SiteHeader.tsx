import type { ReactNode } from 'react'
import { Link } from '@tanstack/react-router'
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
 * En pantalla angosta el control va delante de la marca, no después: ahí es la primera parada
 * del teclado y el único acceso al riel, que está fuera de pantalla. En escritorio no hay control
 * en el encabezado: el riel minimizado lo lleva adentro y junto al rótulo.
 *
 * Las pantallas de acceso (AuthShell) quedan fuera: ahí el encabezado compite con el formulario,
 * que es la única tarea de esas rutas.
 */
export function SiteHeader({ navToggle }: { navToggle?: ReactNode }) {
  return (
    <header className="site-header">
      {navToggle}

      <Link to="/" aria-label="Krono, ir a la portada" className="site-brand">
        <span className="font-display text-base font-bold uppercase tracking-[0.34em]">Krono</span>
        <span aria-hidden className="detail-dot" />
      </Link>

      <div className="site-header__end">
        <ThemeToggle />
        <SessionEntry />
      </div>
    </header>
  )
}
