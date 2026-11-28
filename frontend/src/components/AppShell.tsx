import type { ReactNode } from 'react'
import { Link } from '@tanstack/react-router'
import { ArrowUpRight } from 'lucide-react'
import { ThemeToggle } from '@/components/ThemeToggle'
import { SessionEntry } from '@/features/auth/SessionEntry'
import { useSession } from '@/features/auth/session'
import { usePlatformAdminFlag } from '@/features/platformAdmin/access'

/**
 * Marco de las pantallas con sesión (`/panel`, `/admin`): la misma marca, la misma línea
 * divisoria y el mismo pie que la portada, más la navegación de la persona.
 *
 * El encabezado suma `Panel` —y `Admin` solo si la sesión es administradora— antes del nombre y
 * `Salir`. Si no corresponde, el enlace no existe en el DOM: esconderlo por CSS dejaría el destino
 * al alcance de cualquiera que lo escriba a mano, y esa ruta no está para ofrecerse.
 */
export function AppShell({ children }: { children: ReactNode }) {
  const session = useSession()
  const access = usePlatformAdminFlag(
    session.status === 'authenticated' ? session.user.id : null,
  )

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-6xl flex-col px-5 sm:px-8">
      {/* En el teléfono son dos líneas: marca y apariencia arriba, navegación y sesión abajo. En
          escritorio los cuatro elementos cuelgan de la misma línea, alineados a la derecha. */}
      <header className="py-4 sm:flex sm:flex-wrap sm:items-center sm:gap-x-5 sm:py-5">
        <div className="flex items-center justify-between gap-3 sm:contents">
          <Link
            to="/"
            aria-label="Krono, ir a la portada"
            className="flex items-center gap-3 rounded-sm sm:order-1"
          >
            <span className="font-display text-base font-bold uppercase tracking-[0.34em]">
              Krono
            </span>
            <span aria-hidden className="detail-dot" />
          </Link>
          <div className="sm:order-4">
            <ThemeToggle />
          </div>
        </div>

        <div className="mt-2 flex items-center justify-between gap-4 sm:contents">
          <nav
            aria-label="Secciones de tu cuenta"
            className="flex items-center gap-5 sm:order-2 sm:ml-auto"
          >
            <Link to="/panel" className="nav-link" activeProps={{ 'aria-current': 'page' }}>
              Panel
            </Link>
            {access.isAdmin ? (
              <Link to="/admin" className="nav-link" activeProps={{ 'aria-current': 'page' }}>
                Admin
              </Link>
            ) : null}
          </nav>

          <div className="sm:order-3">
            <SessionEntry />
          </div>
        </div>
      </header>

      <hr className="rule" />

      <main className="flex-1 pb-4">{children}</main>

      <footer className="mt-16 pb-8">
        <hr className="rule" />
        <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-frost-dim">Krono — gestión de torneos de hockey subacuático</p>
          <a
            href="https://github.com/Giroz22/Krono"
            className="link-quiet inline-flex items-center gap-1.5 text-sm"
          >
            Código fuente
            <ArrowUpRight aria-hidden className="icon" size={14} />
          </a>
        </div>
      </footer>
    </div>
  )
}
