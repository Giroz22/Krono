import { Link, useParams } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { CalendarX, TriangleAlert } from 'lucide-react'
import { LoadingPanel, StatePanel } from '@/components/StatePanel'
import { BackToTournaments } from '@/features/tournaments/BackToTournaments'
import { TournamentForm } from '@/features/tournaments/TournamentForm'
import { TournamentSettings } from '@/features/tournaments/TournamentSettings'
import { tournamentBySlugQuery } from '@/features/tournaments/tournamentDetail'

/**
 * Edición de un torneo (`/panel/torneos/$slug/editar`).
 *
 * El formulario arranca cargado y guarda sobre el mismo torneo: el nombre y la sede se corrigen,
 * las fechas se mueven, la categoría y el formato se cambian. El slug no se toca —es la URL que ya
 * circula— y el estado tampoco: publicar no es editar datos.
 *
 * Solo administran el torneo su dueño y el staff con rol `admin`. La puerta se decide con
 * `my_role`, la misma fila que ya devuelve la vista; la base lo vuelve a decidir con la RPC, así
 * que escribir la URL a mano no alcanza para cambiar nada.
 */
export function PanelTournamentEditPage() {
  const { slug } = useParams({ from: '/panel/torneos/$slug/editar' })
  const query = useQuery(tournamentBySlugQuery(slug))

  if (query.isPending) {
    return (
      <div>
        <BackToTournaments />
        <div className="mt-4">
          <LoadingPanel label="Cargando el torneo…" />
        </div>
      </div>
    )
  }

  if (query.isError) {
    return (
      <div>
        <BackToTournaments />
        <div className="mt-4">
          <StatePanel
            icon={TriangleAlert}
            label="Error"
            title="No pudimos cargar el torneo."
            action={
              <button type="button" className="control" onClick={() => void query.refetch()}>
                Reintentar
              </button>
            }
          />
        </div>
      </div>
    )
  }

  const tournament = query.data
  const canManage = tournament?.my_role === 'owner' || tournament?.my_role === 'admin'

  if (!tournament || !canManage) {
    // Un torneo ajeno no existe para esta cuenta; uno visible pero no administrable responde lo
    // mismo que el servidor diría: solo quien lo administra puede cambiar sus datos.
    return (
      <div>
        <BackToTournaments />
        <div className="mt-4">
          <StatePanel
            icon={CalendarX}
            label="Sin permiso"
            title="No podés editar este torneo."
            action={
              <Link to="/panel" className="control-quiet">
                Volver a mis torneos
              </Link>
            }
          />
        </div>
      </div>
    )
  }

  return (
    <div>
      <BackToTournaments />

      <h1 className="screen-title rise mt-2">
        Editar <span className="accent">torneo</span>
      </h1>

      <div className="mt-6 max-w-3xl">
        <TournamentForm mode="edit" tournament={tournament} />
        <TournamentSettings tournament={tournament} />
      </div>
    </div>
  )
}
