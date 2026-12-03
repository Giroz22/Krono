import { useParams } from '@tanstack/react-router'
import { useSession } from '@/features/auth/session'
import { TeamScreen } from '@/features/teams/TeamScreen'

/**
 * Página del equipo en el panel (`/panel/equipos/$teamId`).
 *
 * La misma pantalla que la pública, con los controles que el rol de la persona habilita. El
 * layout del panel ya exige sesión; acá solo se pasa el id para que la vista sepa de quién es.
 */
export function PanelTeamPage() {
  const { teamId } = useParams({ from: '/panel/equipos/$teamId' })
  const session = useSession()

  return (
    <TeamScreen
      teamId={teamId}
      scope="panel"
      profileId={session.status === 'authenticated' ? session.user.id : null}
    />
  )
}
