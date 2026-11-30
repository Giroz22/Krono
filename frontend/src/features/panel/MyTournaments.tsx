import { useQuery } from '@tanstack/react-query'
import { CalendarRange, TriangleAlert } from 'lucide-react'
import { Link } from '@tanstack/react-router'
import { LoadingPanel, StatePanel } from '@/components/StatePanel'
import { StatusChip } from '@/components/StatusChip'
import { categoryLabel, dateRangeLabel, myRoleLabel } from '@/lib/labels'
import { CreateTournamentLink } from './CreateTournamentLink'
import { myTournamentsQuery } from './data'

/**
 * Mis torneos: los que organizo y los que opero como staff.
 *
 * Es una tabla, no una grilla de tarjetas: son datos que se comparan (estado, fechas, rol) y una
 * tarjeta por torneo obliga a leer de a uno. En el teléfono la tabla se apila con sus rótulos.
 *
 * El nombre es el enlace al detalle del torneo: la tabla sigue siendo una tabla y cada fila tiene
 * una sola salida, no un botón por columna.
 */
export function MyTournaments({ profileId }: { profileId: string }) {
  const query = useQuery(myTournamentsQuery(profileId))

  if (query.isPending) return <LoadingPanel label="Cargando tus torneos…" />

  if (query.isError) {
    return (
      <StatePanel
        icon={TriangleAlert}
        label="Error de conexión"
        title="No pudimos cargar tus torneos."
        action={
          <button type="button" className="control" onClick={() => void query.refetch()}>
            Reintentar
          </button>
        }
      >
        La consulta a la base falló. Tus torneos siguen guardados: esto es un problema de
        conexión, no una pérdida de datos.
      </StatePanel>
    )
  }

  if (query.data.length === 0) {
    return (
      <StatePanel
        icon={CalendarRange}
        label="Sin actividad"
        title="Todavía no tenés torneos."
        action={
          <div className="flex flex-wrap items-center gap-3">
            <CreateTournamentLink />
            <Link to="/" className="control-quiet">
              Ver torneos publicados
            </Link>
          </div>
        }
      >
        Acá van a aparecer los torneos que organices y aquellos donde trabajes como staff, con su
        estado y sus fechas. El alta lleva un minuto: nombre, categoría y formato alcanzan para
        empezar, y el torneo queda en borrador.
      </StatePanel>
    )
  }

  return (
    <div className="panel overflow-hidden">
      <table className="data-table data-table--stack">
        <caption className="sr-only">Torneos que organizás o donde trabajás como staff</caption>
        <thead>
          <tr>
            <th scope="col">Torneo</th>
            <th scope="col">Categoría</th>
            <th scope="col">Estado</th>
            <th scope="col">Fechas</th>
            <th scope="col" className="cell-end">
              Tu rol
            </th>
          </tr>
        </thead>
        <tbody>
          {query.data.map((tournament) => (
            <tr key={tournament.id}>
              <th scope="row" className="cell-lead">
                <Link
                  to="/panel/torneos/$slug"
                  params={{ slug: tournament.slug }}
                  className="inline-flex min-h-[44px] items-center font-display text-base font-semibold leading-tight text-frost underline-offset-4 hover:text-neon hover:underline"
                >
                  {tournament.name}
                </Link>
                {tournament.venue ? (
                  <span className="note mt-1 block">
                    {tournament.venue}
                  </span>
                ) : null}
              </th>
              <td data-label="Categoría">{categoryLabel(tournament.category)}</td>
              <td data-label="Estado">
                <StatusChip status={tournament.status} />
              </td>
              <td data-label="Fechas" className="cell-num">
                {dateRangeLabel(tournament.starts_on, tournament.ends_on)}
              </td>
              <td data-label="Tu rol" className="cell-end">
                {myRoleLabel(tournament.my_role)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
