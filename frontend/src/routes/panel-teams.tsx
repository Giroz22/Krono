import { useQuery } from '@tanstack/react-query'
import { useSession } from '@/features/auth/session'
import { MyTeams } from '@/features/teams/MyTeams'
import { myTeamsQuery } from '@/features/teams/data'

/**
 * Mis equipos: el apartado donde la persona participa de un equipo (`/panel/equipos`).
 *
 * Es el otro lado del torneo: hasta acá el panel solo mostraba los torneos que alguien organiza o
 * donde trabaja como staff. El equipo propio —como delegado, capitán, vice o jugador— vive en su
 * propia lista, alimentada por `my_teams`, que ya trae el rol.
 */
export function PanelTeamsPage() {
  const session = useSession()
  // El layout ya exige sesión; esto solo le da al tipo un camino hasta `user`.
  if (session.status !== 'authenticated') return null

  return <PanelTeams profileId={session.user.id} />
}

function PanelTeams({ profileId }: { profileId: string }) {
  const query = useQuery(myTeamsQuery(profileId))
  const count = query.data?.length
  const noun = count === 1 ? 'equipo' : 'equipos'

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <h1 className="screen-title rise">
          Mis <span className="accent">equipos</span>
        </h1>
        {/* Mismo detalle dorado que *Mis torneos*: el tamaño de la lista, nunca un cero. */}
        {count !== undefined && count > 0 ? (
          <span
            className="font-display text-xs tabular-nums tracking-[0.2em] text-gold"
            aria-label={`${count} ${noun} en tu panel`}
          >
            {count} {noun}
          </span>
        ) : null}
      </div>

      <div className="mt-6">
        <MyTeams profileId={profileId} />
      </div>
    </div>
  )
}
