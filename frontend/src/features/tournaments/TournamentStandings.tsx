import { useQuery } from '@tanstack/react-query'
import { Table2 } from 'lucide-react'
import { StatePanel } from '@/components/StatePanel'
import { matchesOverviewQuery } from './overview'
import { teamsQuery } from './teams'
import {
  finishedResults,
  parseStandingsOrder,
  rankStandings,
  standingsPoints,
  standingsQuery,
  type StandingsGroup,
} from './standings'

/**
 * Tabla de posiciones del torneo, por grupo.
 *
 * Se muestra igual en el panel y en la consulta pública: los mismos números, el mismo orden. Lo que
 * cambia es el marco, no la tabla. Solo aparece cuando hay fase regular con equipos; una eliminación
 * directa no tiene tabla y decirlo es mejor que mostrar una vacía.
 */
export function TournamentStandings({
  tournamentId,
  order,
  points,
}: {
  tournamentId: string
  /** `tournaments.standings_order`: criterios del torneo, en orden de prioridad. */
  order: string[] | null
  /** Puntaje configurado por el torneo. */
  points: { points_win: number; points_draw: number; points_loss: number }
}) {
  const standings = useQuery(standingsQuery(tournamentId))
  const matches = useQuery(matchesOverviewQuery(tournamentId))
  const teams = useQuery(teamsQuery(tournamentId))

  if (standings.isPending || matches.isPending || teams.isPending) {
    return <p className="mt-4 text-sm text-frost-dim">Cargando la tabla…</p>
  }

  if (standings.isError || matches.isError || teams.isError) {
    return (
      <StatePanel icon={Table2} label="Error" title="No pudimos cargar la tabla de posiciones.">
        <p>Probá de nuevo en un momento.</p>
      </StatePanel>
    )
  }

  const groups = rankStandings(
    standings.data ?? [],
    parseStandingsOrder(order),
    standingsPoints(points),
    finishedResults(matches.data ?? []),
  )

  if (groups.length === 0) {
    return (
      <StatePanel icon={Table2} label="Posiciones" title="Este torneo todavía no tiene tabla.">
        <p>
          Aparece cuando el fixture tiene fase de grupos o todos contra todos. La eliminación directa
          se define en el cuadro, no en una tabla.
        </p>
      </StatePanel>
    )
  }

  const names = new Map((teams.data ?? []).map((team) => [team.id, team.name]))

  return (
    <div className="flex flex-col gap-8">
      {groups.map((group) => (
        <StandingsTable
          key={group.group ?? 'unica'}
          group={group}
          name={(teamId) => names.get(teamId) ?? 'Equipo'}
        />
      ))}
    </div>
  )
}

function StandingsTable({
  group,
  name,
}: {
  group: StandingsGroup
  name: (teamId: string) => string
}) {
  const title = group.group ? `Grupo ${group.group}` : 'Tabla'

  return (
    <section aria-label={title}>
      <h3 className="label text-frost-dim">{title}</h3>
      <table className="data-table mt-2">
        <caption className="sr-only">Posiciones de {title.toLowerCase()}</caption>
        <thead>
          <tr>
            <th scope="col" className="cell-num w-8">
              #
            </th>
            <th scope="col" className="cell-lead">
              Equipo
            </th>
            <th scope="col" className="cell-num cell-end">
              PJ
            </th>
            <th scope="col" className="cell-num cell-end hidden sm:table-cell">
              G
            </th>
            <th scope="col" className="cell-num cell-end hidden sm:table-cell">
              E
            </th>
            <th scope="col" className="cell-num cell-end hidden sm:table-cell">
              P
            </th>
            <th scope="col" className="cell-num cell-end hidden sm:table-cell">
              GF
            </th>
            <th scope="col" className="cell-num cell-end hidden sm:table-cell">
              GC
            </th>
            <th scope="col" className="cell-num cell-end">
              DG
            </th>
            <th scope="col" className="cell-num cell-end">
              Pts
            </th>
          </tr>
        </thead>
        <tbody>
          {group.entries.map((entry, index) => (
            <tr key={entry.team_id}>
              <td className="cell-num text-frost-dim">{index + 1}</td>
              <th scope="row" className="truncate text-frost">
                {name(entry.team_id)}
              </th>
              <td className="cell-num cell-end">{entry.played ?? 0}</td>
              <td className="cell-num cell-end hidden sm:table-cell">{entry.won ?? 0}</td>
              <td className="cell-num cell-end hidden sm:table-cell">{entry.drawn ?? 0}</td>
              <td className="cell-num cell-end hidden sm:table-cell">{entry.lost ?? 0}</td>
              <td className="cell-num cell-end hidden sm:table-cell">{entry.goals_for ?? 0}</td>
              <td className="cell-num cell-end hidden sm:table-cell">{entry.goals_against ?? 0}</td>
              <td className="cell-num cell-end">{signed(entry.goal_difference ?? 0)}</td>
              <td className="cell-num cell-end font-semibold text-frost">{entry.points ?? 0}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}

/** La diferencia de goles se lee con su signo: `+2` y `−1` dicen más que `2` y `-1`. */
function signed(value: number): string {
  if (value > 0) return `+${value}`
  return String(value)
}
