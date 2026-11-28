import { useEffect } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { PlugZap } from 'lucide-react'
import { AppShell } from '@/components/AppShell'
import { LoadingPanel, StatePanel } from '@/components/StatePanel'
import { useSession } from '@/features/auth/session'
import { isSupabaseConfigured } from '@/lib/supabase'
import { PROFILE_SECTION_ID, scrollToSection } from '@/lib/anchors'
import { MyTournaments } from '@/features/panel/MyTournaments'
import { ProfilePanel } from '@/features/panel/ProfilePanel'
import { myTournamentsQuery } from '@/features/panel/data'

/**
 * Panel del usuario (docs/SCOPE-V1.md §9): los torneos propios y el perfil.
 *
 * Sin sesión no hay nada que mostrar acá, así que se manda a entrar y se vuelve a esta misma
 * ruta. El destino se normaliza al leerlo en `/login`, nunca se usa crudo.
 */
export function PanelPage() {
  const session = useSession()
  const navigate = useNavigate()

  useEffect(() => {
    if (!isSupabaseConfigured) return
    if (session.status !== 'anonymous') return
    void navigate({ to: '/login', search: { redirect: '/panel' }, replace: true })
  }, [session.status, navigate])

  // El menú de cuenta enlaza a `/panel#mi-perfil`: con enrutado del lado del cliente el hash
  // solo no dispara el salto nativo, así que se busca la sección cuando el contenido ya existe.
  useEffect(() => {
    if (session.status !== 'authenticated') return
    if (window.location.hash === `#${PROFILE_SECTION_ID}`) scrollToSection(PROFILE_SECTION_ID)
  }, [session.status])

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

  const name = session.user.displayName ?? session.user.email ?? 'tu cuenta'

  return (
    <AppShell>
      <div className="pt-8 sm:pt-10">
        <p className="label">Tu cuenta</p>
        <h1 className="screen-title rise mt-2" aria-label={`Hola, ${name}`}>
          <span aria-hidden>Hola, </span>
          <span aria-hidden className="accent break-words">
            {name}
          </span>
        </h1>
        <p
          className="rise mt-4 max-w-[56ch] text-sm leading-relaxed text-frost-dim"
          style={{ animationDelay: '90ms' }}
        >
          Acá están los torneos en los que participás como organizador o como staff, y los datos
          de tu cuenta.
        </p>

        <hr className="rule mt-8" />

        <section aria-labelledby="mis-torneos" className="mt-10">
          <div className="flex items-end justify-between gap-4 pb-3">
            <h2 id="mis-torneos" className="label">
              Mis torneos
            </h2>
            <TournamentCounter profileId={session.user.id} />
          </div>
          <hr className="rule" />
          <div className="mt-6">
            <MyTournaments profileId={session.user.id} />
          </div>
        </section>

        <section id={PROFILE_SECTION_ID} aria-labelledby="mi-perfil" className="mt-14 scroll-mt-8">
          <div className="flex items-end justify-between gap-4 pb-3">
            <h2 id="mi-perfil" className="label">
              Mi perfil
            </h2>
          </div>
          <hr className="rule" />
          <div className="mt-6">
            <ProfilePanel profileId={session.user.id} />
          </div>
        </section>
      </div>
    </AppShell>
  )
}

/**
 * Único detalle en dorado de la pantalla. Cuando el dato todavía no está, una raya: un cero
 * mentiría.
 */
function TournamentCounter({ profileId }: { profileId: string }) {
  const query = useQuery(myTournamentsQuery(profileId))
  const value = query.data ? String(query.data.length) : '—'

  return (
    <span
      className="font-display text-xs tabular-nums tracking-[0.2em] text-gold"
      aria-label={`${value} torneos en tu panel`}
    >
      {value}
    </span>
  )
}
