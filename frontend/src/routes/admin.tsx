import { Link, Outlet, redirect } from '@tanstack/react-router'
import { PlugZap, TriangleAlert } from 'lucide-react'
import { AppShell } from '@/components/AppShell'
import { PanelFrame } from '@/components/PanelFrame'
import { LoadingPanel, StatePanel } from '@/components/StatePanel'
import { useSession } from '@/features/auth/session'
import { usePlatformAdminFlag } from '@/features/platformAdmin/access'
import { isSupabaseConfigured } from '@/lib/supabase'
import { NotFoundPage } from './not-found'

/**
 * Panel de plataforma (docs/SCOPE-V1.md §9): el marco de sus tres apartados.
 *
 * *Torneos*, *Cuentas* y *Auditoría* son **páginas distintas** —cada una con su dirección— y esta
 * ruta es el layout que comparten: el guard, el marco del área privada, el titular y la barra que
 * las une. Cambiar de apartado no desmonta nada de eso: la barra se queda donde está y sólo cambia
 * el contenido de abajo. Y como cada apartado es su propia página, recargar en `/admin/auditoria`
 * deja la auditoría abierta.
 *
 * Para quien no es administrador **no existe**: se renderiza el mismo 404 del router y no queda
 * ningún rastro en la interfaz (ni enlace en el encabezado). Esconder no es proteger —cada acción
 * la autoriza la base—, pero tampoco se anuncia una puerta que no corresponde. El 404 se dibuja
 * fuera del marco, sin barra: no es un cartel adentro de la navegación.
 */
export function AdminLayout() {
  const session = useSession()
  const access = usePlatformAdminFlag(
    session.status === 'authenticated' ? session.user.id : null,
  )

  if (!isSupabaseConfigured) {
    return (
      <AppShell>
        <div className="pt-8 sm:pt-10">
          <StatePanel
            icon={PlugZap}
            label="Configuración"
            title="Este sitio todavía no está conectado a su base de datos."
          >
            Falta cargar la URL y la clave pública de Supabase en el build. Es un paso de
            despliegue, no un problema de tu conexión.
          </StatePanel>
        </div>
      </AppShell>
    )
  }

  // Mientras la sesión o el rol están en viaje no se adelanta una respuesta: un 404 apurado sería
  // una mentira para quien sí es administrador.
  if (session.status === 'loading' || (session.status === 'authenticated' && access.status === 'loading')) {
    return (
      <AppShell>
        <div className="pt-8 sm:pt-10">
          <LoadingPanel label="Verificando el acceso al panel…" />
        </div>
      </AppShell>
    )
  }

  // Un corte de red no convierte a nadie en una persona sin permisos: se dice qué pasó y se
  // ofrece reintentar.
  if (session.status === 'authenticated' && access.status === 'error') {
    return (
      <AppShell>
        <div className="pt-8 sm:pt-10">
          <StatePanel
            icon={TriangleAlert}
            label="Error de conexión"
            title="No pudimos verificar tu acceso al panel."
            action={
              <button type="button" className="control" onClick={access.refetch}>
                Reintentar
              </button>
            }
          >
            La consulta a la base falló. Si tu rol sigue siendo el de administrador, volvé a
            intentar; no se cambió ningún permiso.
          </StatePanel>
        </div>
      </AppShell>
    )
  }

  if (session.status !== 'authenticated' || !access.isAdmin) return <NotFoundPage />

  return (
    <PanelFrame isAdmin>
      <h1 className="screen-title rise" aria-label="Administración de plataforma">
        <span aria-hidden>Administración </span>
        <span aria-hidden className="accent">
          de plataforma
        </span>
      </h1>
      <p
        className="rise mt-4 max-w-[58ch] text-sm leading-relaxed text-frost-dim"
        style={{ animationDelay: '90ms' }}
      >
        Todo lo que este rol puede hacer está acá, y cada acción queda registrada en la
        auditoría. No impersona cuentas, no edita resultados y no cambia correos ni contraseñas.
      </p>

      <hr className="rule mt-8" />

      <AdminSectionNav />

      <Outlet />
    </PanelFrame>
  )
}

/**
 * `/admin` es el marco, no un apartado: su índice manda a *Torneos* con un reemplazo, así el
 * botón atrás no vuelve a caer en el mismo redirect. Los links viejos a `/admin` —el riel y el
 * menú de cuenta— siguen sirviendo sin cambiar de destino.
 */
export function redirectAdminIndex(): never {
  throw redirect({ to: '/admin/torneos', replace: true })
}

/**
 * Los tres apartados, como **links a páginas**, no como pestañas: cada uno tiene su dirección y
 * entrar a uno es navegar, no cambiar de vista dentro de la misma pantalla. Por eso son `<Link>`
 * con `aria-current` y no un `role="tablist"` —el patrón de pestañas del detalle del torneo es
 * otro: ahí las vistas comparten página y viajan en `?seccion=`.
 *
 * La barra vive en el layout y no en cada apartado: al cambiar de sección no se vuelve a dibujar,
 * el foco queda donde estaba y el lugar no se mueve.
 */
function AdminSectionNav() {
  return (
    <nav aria-label="Apartados del panel" className="mt-4 flex flex-wrap items-center gap-x-6">
      {/* Sin `exact`: si un apartado gana una página propia más abajo, la barra sigue marcando el
          apartado al que pertenece. */}
      <Link to="/admin/torneos" className="nav-link">
        Torneos
      </Link>
      <Link to="/admin/cuentas" className="nav-link">
        Cuentas
      </Link>
      <Link to="/admin/auditoria" className="nav-link">
        Auditoría
      </Link>
    </nav>
  )
}
