import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { TriangleAlert, Users } from 'lucide-react'
import { LoadingPanel, StatePanel } from '@/components/StatePanel'
import { StatusChip } from '@/components/StatusChip'
import { Avatar } from '@/components/Avatar'
import { teamRoleLabel } from '@/lib/labels'
import { mediaUrl, MEDIA_BUCKETS } from '@/lib/media'
import { myTeamsQuery } from './data'

/**
 * Equipos: los equipos donde la persona participa, con su rol.
 *
 * Sale de `public.my_teams`, que ya filtra por RLS. Es una tabla y no una grilla de tarjetas por el
 * mismo motivo que *Torneos*: son datos que se comparan. La foto del equipo —cuando existe—
 * es la única imagen de la fila y ayuda a reconocerlo de un vistazo.
 */
export function MyTeams({ profileId }: { profileId: string }) {
  const query = useQuery(myTeamsQuery(profileId))

  if (query.isPending) return <LoadingPanel label="Cargando tus equipos…" />

  if (query.isError) {
    return (
      <StatePanel
        icon={TriangleAlert}
        label="Error"
        title="No pudimos cargar tus equipos."
        action={
          <button type="button" className="control" onClick={() => void query.refetch()}>
            Reintentar
          </button>
        }
      />
    )
  }

  if (query.data.length === 0) {
    return (
      <div className="panel flex flex-wrap items-center justify-between gap-x-6 gap-y-4 px-5 py-5 sm:px-6">
        <div className="flex items-center gap-3">
          <Users aria-hidden className="icon text-emerald" size={20} />
          <p className="font-display text-lg font-semibold text-frost">
            Todavía no estás en ningún equipo.
          </p>
        </div>
        <Link to="/panel" className="link-quiet text-sm">
          Ver torneos
        </Link>
      </div>
    )
  }

  return (
    <div className="panel overflow-hidden">
      <table className="data-table data-table--stack">
        <caption className="sr-only">Equipos donde participás, con tu rol</caption>
        <thead>
          <tr>
            <th scope="col">Equipo</th>
            <th scope="col">Torneo</th>
            <th scope="col">Estado</th>
          </tr>
        </thead>
        <tbody>
          {query.data.map((team) => {
            const photo = mediaUrl(MEDIA_BUCKETS.teamPhoto, team.photo_path)
            return (
              <tr key={team.id}>
                <th scope="row" className="cell-lead">
                  <span className="flex items-center gap-3">
                    {photo ? (
                      <img
                        src={photo}
                        alt=""
                        aria-hidden
                        className="h-8 w-8 flex-none rounded-lg object-cover"
                      />
                    ) : (
                      <Avatar name={team.name} path={null} size={32} alt={`Foto de ${team.name}`} />
                    )}
                    <span className="min-w-0">
                      <Link
                        to="/panel/equipos/$teamId"
                        params={{ teamId: team.id }}
                        className="row-link inline-flex min-h-[24px] items-center font-display text-base font-semibold leading-tight text-frost underline-offset-4 hover:text-neon hover:underline"
                      >
                        {team.name}
                      </Link>
                      <span className="note mt-1 block">{teamRoleLabel(team.my_role)}</span>
                    </span>
                  </span>
                </th>
                <td data-label="Torneo">
                  <Link
                    to="/panel/torneos/$slug"
                    params={{ slug: team.tournament_slug }}
                    search={{ seccion: 'equipos' }}
                    className="row-link-raise link-quiet"
                  >
                    {team.tournament_name}
                  </Link>
                </td>
                <td data-label="Estado">
                  <StatusChip status={team.tournament_status} />
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
