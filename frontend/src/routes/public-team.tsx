import { useParams } from '@tanstack/react-router'
import { useSession } from '@/features/auth/session'
import { TriangleAlert } from 'lucide-react'
import { AppShell } from '@/components/AppShell'
import { StatePanel } from '@/components/StatePanel'
import { PublicTournamentsMenu } from '@/features/tournaments/PublicTournamentsMenu'
import { TeamScreen } from '@/features/teams/TeamScreen'
import { isSupabaseConfigured } from '@/lib/supabase'

/**
 * Página pública del equipo (`/torneos/$slug/equipos/$teamId`).
 *
 * El equipo se abre desde la pestaña *Equipos* de la ficha del torneo, igual que una ficha de
 * partido. Sin sesión no hay controles y la RLS decide qué equipo existe: si el torneo no es
 * público, esta pantalla dice que no lo encontró, sin confirmar que existe.
 *
 * Con sesión, la misma pantalla deja de ser solo lectura: el organizador, el delegado, el capitán
 * y el vice ven los controles que la base les permite. Antes había que adivinar que el mismo equipo
 * se editaba entrando por el panel; la ficha pública es la puerta que la gente usa.
 */
export function PublicTeamPage() {
  const { teamId } = useParams({ from: '/torneos/$slug/equipos/$teamId' })
  const session = useSession()
  const profileId = session.status === 'authenticated' ? session.user.id : null

  return (
    <AppShell headerNav={<PublicTournamentsMenu />}>
      <main className="mx-auto w-full max-w-5xl px-5 py-10 sm:px-8">
        {isSupabaseConfigured ? (
          <TeamScreen
            teamId={teamId}
            scope={profileId ? 'panel' : 'public'}
            profileId={profileId}
          />
        ) : (
          <StatePanel
            icon={TriangleAlert}
            label="Configuración"
            title="Este sitio todavía no está conectado a su base de datos."
          />
        )}
      </main>
    </AppShell>
  )
}
