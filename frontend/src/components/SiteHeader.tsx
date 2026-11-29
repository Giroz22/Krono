import type { ReactNode } from 'react'
import { Link } from '@tanstack/react-router'
import { ThemeToggle } from '@/components/ThemeToggle'
import { SessionEntry } from '@/features/auth/SessionEntry'

/**
 * Único encabezado de la aplicación: portada, `/panel` y `/admin` usan este.
 *
 * Dos zonas y nada más. A la izquierda la marca; a la derecha el selector de apariencia y el
 * destino de la persona, que es `Entrar` sin sesión y la entrada de cuenta con sesión. Los
 * enlaces sueltos a `Panel` y `Admin` ya no viven acá: con una sola puerta de cuenta no se
 * duplica la navegación, y la sección activa se marca en el contenido de cada pantalla.
 *
 * Las pantallas de acceso (AuthShell) quedan fuera: ahí el encabezado compite con el formulario,
 * que es la única tarea de esas rutas.
 */
export function SiteHeader({ navToggle }: { navToggle?: ReactNode }) {
  return (
    <header className="site-header">
      <Link to="/" aria-label="Krono, ir a la portada" className="site-brand">
        <span className="font-display text-base font-bold uppercase tracking-[0.34em]">Krono</span>
        <span aria-hidden className="detail-dot" />
      </Link>

      <div className="site-header__end">
        {navToggle}
        <ThemeToggle />
        <SessionEntry />
      </div>
    </header>
  )
}
