import { useQuery } from '@tanstack/react-query'
import { PlugZap, TriangleAlert } from 'lucide-react'
import { AppShell } from '@/components/AppShell'
import { PanelFrame } from '@/components/PanelFrame'
import { LoadingPanel, StatePanel } from '@/components/StatePanel'
import { useSession } from '@/features/auth/session'
import { usePlatformAdminFlag } from '@/features/platformAdmin/access'
import { AdminAccounts } from '@/features/platformAdmin/AdminAccounts'
import { AdminAudit } from '@/features/platformAdmin/AdminAudit'
import { AdminTournaments } from '@/features/platformAdmin/AdminTournaments'
import { platformAccountsQuery } from '@/features/platformAdmin/data'
import { isSupabaseConfigured } from '@/lib/supabase'
import { NotFoundPage } from './not-found'

/**
 * Panel de plataforma (docs/SCOPE-V1.md §9).
 *
 * Para quien no es administrador **no existe**: se renderiza el mismo 404 del router y no queda
 * ningún rastro en la interfaz (ni enlace en el encabezado). Esconder no es proteger —cada acción
 * la autoriza la base—, pero tampoco se anuncia una puerta que no corresponde.
 *
 * Monta el mismo `PanelFrame` que `/panel`: la navegación del área privada es una sola, y pasar
 * de un apartado a otro no cambia el lugar de la barra. El 404 es del router y se dibuja fuera
 * del marco, sin barra: no es un cartel adentro de la navegación.
 */
export function AdminPage() {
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
        auditoría. No impersona cuentas, no borra torneos y no edita resultados.
      </p>

      <hr className="rule mt-8" />

      <nav aria-label="Bloques del panel" className="mt-4 flex flex-wrap items-center gap-x-6">
        <a href="#torneos" className="nav-link">
          Torneos
        </a>
        <a href="#cuentas" className="nav-link">
          Cuentas
        </a>
        <a href="#auditoria" className="nav-link">
          Auditoría
        </a>
      </nav>

      <section id="torneos" aria-labelledby="torneos-titulo" className="mt-8 scroll-mt-6">
        <div className="flex items-end justify-between gap-4 pb-3">
          <h2 id="torneos-titulo" className="label">
            Torneos
          </h2>
          <span className="note">Incluye borradores y privados</span>
        </div>
        <hr className="rule" />
        <div className="mt-6">
          <AdminTournaments />
        </div>
      </section>

      <section id="cuentas" aria-labelledby="cuentas-titulo" className="mt-14 scroll-mt-6">
        <div className="flex items-end justify-between gap-4 pb-3">
          <h2 id="cuentas-titulo" className="label">
            Cuentas
          </h2>
          <AccountCounter />
        </div>
        <hr className="rule" />
        <div className="mt-6">
          <AdminAccounts currentProfileId={session.user.id} />
        </div>
      </section>

      <section id="auditoria" aria-labelledby="auditoria-titulo" className="mt-14 scroll-mt-6">
        <div className="flex items-end justify-between gap-4 pb-3">
          <h2 id="auditoria-titulo" className="label">
            Auditoría
          </h2>
          <span className="note">Últimas 50 acciones</span>
        </div>
        <hr className="rule" />
        <div className="mt-6">
          <AdminAudit />
        </div>
      </section>
    </PanelFrame>
  )
}

/** Único detalle en dorado de la pantalla: cuántas cuentas hay. */
function AccountCounter() {
  const query = useQuery(platformAccountsQuery)
  const value = query.data ? String(query.data.length) : '—'

  return (
    <span
      className="font-display text-xs tabular-nums tracking-[0.2em] text-gold"
      aria-label={`${value} cuentas registradas`}
    >
      {value}
    </span>
  )
}
