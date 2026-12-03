import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { ChartColumn } from 'lucide-react'
import { StatePanel } from '@/components/StatePanel'
import { playersQuery } from './players'
import { teamsQuery } from './teams'
import {
  bestDefense,
  playerStatsQuery,
  rankPlayers,
  teamStatsQuery,
  type PlayerRankRow,
} from './stats'

/**
 * Estadísticas del torneo: los rankings que la mesa mira al final del día.
 *
 * Cuatro tablas cortas —goleadores, valla menos vencida, faltas y expulsiones— armadas en el
 * cliente a partir de las vistas de conteo. Nada se guarda: anular un evento mueve el ranking.
 */
export function TournamentStats({
  tournamentId,
  slug,
  scope = 'panel',
}: {
  tournamentId: string
  slug: string
  /**
   *Desde dónde se mira: la mesa abre la ficha del deportista (`panel`) y el público no tiene ficha
   * pública todavía, así que la fila se queda sin destino en vez de mandar a una ruta con sesión.
   */
  scope?: 'panel' | 'public'
}) {
  const players = useQuery(playersQuery(tournamentId))
  const teams = useQuery(teamsQuery(tournamentId))
  const playerStats = useQuery(playerStatsQuery(tournamentId))
  const teamStats = useQuery(teamStatsQuery(tournamentId))

  if (players.isPending || teams.isPending || playerStats.isPending || teamStats.isPending) {
    return <p className="mt-4 text-sm text-frost-dim">Cargando estadísticas…</p>
  }

  if (players.isError || teams.isError || playerStats.isError || teamStats.isError) {
    return (
      <StatePanel
        icon={ChartColumn}
        label="Error"
        title="No pudimos cargar las estadísticas."
      >
        <p>Probá de nuevo en un momento.</p>
      </StatePanel>
    )
  }

  const teamList = teams.data ?? []
  const stats = playerStats.data ?? []
  const hasPlayers = (players.data ?? []).length > 0

  const scorers = rankPlayers(players.data ?? [], stats, teamList, (row) => row.goals ?? 0)
  const foulers = rankPlayers(players.data ?? [], stats, teamList, (row) => row.fouls ?? 0)
  const expelled = rankPlayers(players.data ?? [], stats, teamList, (row) => row.expulsions ?? 0)
  const defense = bestDefense(teamList, teamStats.data ?? [])

  const empty = !hasPlayers || (scorers.length === 0 && defense.length === 0)

  if (empty) {
    return (
      <div className="mt-4">
        <StatePanel
          icon={ChartColumn}
          label="Estadísticas"
          title="Todavía no hay números."
        >
          <p>
            Aparecen solos cuando la mesa registra goles, faltas y expulsiones en los partidos.
          </p>
        </StatePanel>
      </div>
    )
  }

  return (
    <div className="mt-4 flex flex-col gap-8">
      <Ranking
        title="Goleadores"
        rows={scorers}
        unit="goles"
        slug={slug}
        scope={scope}
        format={(value) => String(value)}
      />
      <Ranking
        title="Más faltas"
        rows={foulers}
        unit="faltas"
        slug={slug}
        scope={scope}
        format={(value) => String(value)}
      />
      <Ranking
        title="Más expulsiones"
        rows={expelled}
        unit="expulsiones"
        slug={slug}
        scope={scope}
        format={(value) => String(value)}
      />

      <section aria-label="Valla menos vencida">
        <h3 className="label text-frost-dim">Valla menos vencida</h3>
        <ul className="mt-2">
          {defense.map((row) => (
            <li
              key={row.name}
              className="flex items-center justify-between gap-4 border-b border-emerald/10 py-2 text-sm last:border-b-0"
            >
              <span className="truncate text-frost">{row.name}</span>
              <span className="flex items-center gap-4 tabular-nums">
                <span className="text-frost-dim">{row.goalsFor} a favor</span>
                <span className="font-semibold text-frost">{row.against} en contra</span>
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}

/** Tabla de un ranking: nombre, equipo y número. La fila lleva a la página del deportista. */
function Ranking({
  title,
  rows,
  unit,
  slug,
  scope,
  format,
}: {
  title: string
  rows: PlayerRankRow[]
  unit: string
  slug: string
  scope: 'panel' | 'public'
  format: (value: number) => string
}) {
  return (
    <section aria-label={title}>
      <h3 className="label text-frost-dim">{title}</h3>
      {rows.length === 0 ? (
        <p className="mt-2 text-sm text-frost-dim">Sin {unit} registradas.</p>
      ) : (
        <ul className="mt-2">
          {rows.map((row) => {
            const content = (
              <>
                <span className="truncate">
                  <span className="tabular-nums text-frost-dim">#{row.player.cap_number}</span>{' '}
                  {row.player.first_name}
                  {row.player.last_name ? ` ${row.player.last_name}` : ''}
                </span>
                <span className="row-button__meta">{row.teamName}</span>
                <span className="tabular-nums font-semibold text-frost">{format(row.value)}</span>
              </>
            )

            return (
              <li key={row.player.id} className="border-b border-emerald/10 last:border-b-0">
                {scope === 'public' ? (
                  <div className="row-button row-button--static">{content}</div>
                ) : (
                  <Link
                    to="/panel/torneos/$slug/jugadores/$playerId"
                    params={{ slug, playerId: row.player.id }}
                    className="row-button"
                  >
                    {content}
                  </Link>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
