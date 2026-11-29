import { useEffect, useRef } from 'react'
import { Outlet, useNavigate, useRouterState } from '@tanstack/react-router'
import { PlugZap } from 'lucide-react'
import { AppShell } from '@/components/AppShell'
import { PanelFrame } from '@/components/PanelFrame'
import { LoadingPanel, StatePanel } from '@/components/StatePanel'
import { useSession } from '@/features/auth/session'
import { usePlatformAdminFlag } from '@/features/platformAdmin/access'
import { isSupabaseConfigured } from '@/lib/supabase'

/**
 * Layout del área privada: la barra lateral y el guard de sesión, una sola vez.
 *
 * `/panel` y `/panel/ajustes` son hijas de esta ruta, así que heredan el guard y el marco, y
 * pasar de una a otra no desmonta la barra. El guard vive acá y en ningún otro lado.
 *
 * Sin sesión no hay nada que mostrar: se manda a entrar conservando **la ruta pedida** en
 * `?redirect=`, que `/login` normaliza al leerla. Nunca se usa cruda.
 */
export function PanelLayout() {
  const session = useSession()
  const navigate = useNavigate()
  // Ruta interna (sin el base path de Pages): es la que viaja en `?redirect=`. Se captura al
  // montar porque el layout sigue montado el instante en que pide la navegación: releerla ahí
  // mandaría `/login` como destino de sí mismo.
  const pathname = useRouterState({ select: (state) => state.location.pathname })
  const requested = useRef(pathname)
  const access = usePlatformAdminFlag(
    session.status === 'authenticated' ? session.user.id : null,
  )

  useEffect(() => {
    if (!isSupabaseConfigured) return
    if (session.status !== 'anonymous') return
    void navigate({ to: '/login', search: { redirect: requested.current }, replace: true })
  }, [session.status, navigate])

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

  if (session.status !== 'authenticated') {
    // Sesión en viaje (o anónima a punto de salir hacia /login): se reserva el alto del bloque.
    return (
      <AppShell>
        <div className="pt-8 sm:pt-10">
          <LoadingPanel label="Cargando tu panel…" />
        </div>
      </AppShell>
    )
  }

  return (
    <PanelFrame isAdmin={access.isAdmin}>
      <Outlet />
    </PanelFrame>
  )
}
