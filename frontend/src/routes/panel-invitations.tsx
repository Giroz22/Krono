import { useSession } from '@/features/auth/session'
import { MyInvitations } from '@/features/teams/Invitations'

/**
 * Invitaciones: la bandeja de la persona (`/panel/invitaciones`).
 *
 * Cada fila del plantel que alguien invitó a esta cuenta espera acá su decisión. Es un apartado
 * propio porque la decisión es de la persona y no del torneo donde la invitaron.
 */
export function PanelInvitationsPage() {
  const session = useSession()
  // El layout ya exige sesión; esto solo le da al tipo un camino hasta `user`.
  if (session.status !== 'authenticated') return null

  return (
    <div>
      <h1 className="screen-title rise">Invitaciones</h1>

      <p
        className="rise mt-4 max-w-[58ch] text-sm leading-relaxed text-frost-dim"
        style={{ animationDelay: '90ms' }}
      >
        Cuando alguien te invita a sumarte a un equipo, la invitación aparece acá y la decisión es
        tuya.
      </p>

      <hr className="rule mt-8" />

      <div className="mt-6">
        <MyInvitations profileId={session.user.id} />
      </div>
    </div>
  )
}
