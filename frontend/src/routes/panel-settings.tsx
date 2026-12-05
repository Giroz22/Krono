import { useState } from 'react'
import { Link, useNavigate } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { KeyRound, LogOut } from 'lucide-react'
import { BackButton } from '@/components/BackButton'
import { BannerHeader } from '@/components/BannerHeader'
import { signOutCurrentUser, useSession } from '@/features/auth/session'
import { myProfileQuery } from '@/features/panel/data'
import { ProfilePanel } from '@/features/panel/ProfilePanel'
import { MEDIA_BUCKETS } from '@/lib/media'

/**
 * Ajustes de cuenta: el segundo apartado del panel (`/panel/ajustes`).
 *
 * Es lo editable de la cuenta en la v1 —foto, nombre visible e idioma— más el email de solo
 * lectura y la salida. Los torneos no aparecen acá: cada apartado tiene una tarea.
 */
export function PanelSettingsPage() {
  const session = useSession()
  // El layout ya exige sesión; esto solo le da al tipo un camino hasta `user`.
  if (session.status !== 'authenticated') return null

  return <PanelSettings profileId={session.user.id} email={session.user.email} />
}

function PanelSettings({ profileId, email }: { profileId: string; email: string | null }) {
  // La misma consulta que usa el panel del perfil: no hay un pedido extra por el banner.
  const profile = useQuery(myProfileQuery(profileId))

  return (
    <div>
      {/* El banner personal encabeza la pantalla; se cambia desde *Mi perfil*, un poco más abajo.
          La vuelta va en su borde superior, como en toda pantalla hija del panel. */}
      <BannerHeader
        bucket={MEDIA_BUCKETS.profileBanner}
        path={profile.data?.banner_path}
        top={<BackButton fallback={{ to: '/panel' }} />}
      >
        <h1 className="screen-title rise">Ajustes</h1>

        <p
          className="rise mt-4 max-w-[58ch] text-sm leading-relaxed text-frost-dim"
          style={{ animationDelay: '90ms' }}
        >
          Acá se cambia tu foto, el nombre con el que te ven y el idioma de tu cuenta. Se aplica en
          cuanto guardás, sin volver a entrar.
        </p>
      </BannerHeader>

      <hr className="rule mt-8" />

      <div className="mt-6">
        <ProfilePanel profileId={profileId} />
      </div>

      <section aria-labelledby="cuenta-y-sesion" className="mt-12">
        <h2 id="cuenta-y-sesion" className="label">
          Cuenta y sesión
        </h2>
        <hr className="rule mt-3" />
        <div className="mt-6">
          <AccountSession email={email} />
        </div>
      </section>
    </div>
  )
}

/**
 * Email de la cuenta y salida.
 *
 * El email es de solo lectura: es la identidad con la que se entra y cambiarlo no es una edición
 * de perfil. `Salir` es la acción secundaria de la pantalla —el guardar del perfil ya es la
 * dominante— y por eso va con línea y sin neón.
 */
function AccountSession({ email }: { email: string | null }) {
  const navigate = useNavigate()
  const [leaving, setLeaving] = useState(false)

  async function handleSignOut() {
    setLeaving(true)
    // Primero se sale del área privada y después se cierra la sesión: al revés, el guard del
    // layout manda a `/login` con un redirect a una pantalla que ya no corresponde.
    await navigate({ to: '/', replace: true })
    void signOutCurrentUser()
  }

  return (
    <div className="panel px-5 py-6 sm:px-7">
      <div className="field">
        <p className="label" id="cuenta-email">
          Email
        </p>
        <p className="text-sm leading-relaxed break-words text-frost" aria-describedby="cuenta-email-hint">
          {email ?? '—'}
        </p>
        <p className="field-hint" id="cuenta-email-hint">
          Tu email no se edita desde acá: es el que usás para entrar.
        </p>
      </div>

      <hr className="rule my-6" />

      <div className="flex flex-wrap items-center gap-4">
        <Link to="/panel/cambiar-contrasena" className="control-quiet">
          <KeyRound aria-hidden className="icon" size={16} />
          Cambiar contraseña
        </Link>
        <button
          type="button"
          className="control-quiet"
          onClick={() => void handleSignOut()}
          disabled={leaving}
          aria-busy={leaving}
        >
          <LogOut aria-hidden className="icon" size={16} />
          {leaving ? 'Saliendo…' : 'Salir'}
        </button>
        <span className="note">Podés volver a entrar cuando quieras con la misma cuenta.</span>
      </div>
    </div>
  )
}
