import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { ChartColumn, Goal, ShieldCheck, Whistle } from 'lucide-react'
import { Avatar } from '@/components/Avatar'
import { StatePanel } from '@/components/StatePanel'
import { MEDIA_BUCKETS } from '@/lib/media'
import { playersQuery, playerPhoto, type Player } from './players'
import { teamsQuery } from './teams'
import {
  bestDefense,
  playerStatsQuery,
  rankDiscipline,
  rankPlayers,
  teamStatsQuery,
} from './stats'
import { TournamentTabList, TournamentTabPanel, type TournamentTab } from './TournamentTabs'

/**
 * Estadísticas del torneo: los rankings que la mesa mira al final del día.
 *
 * Tres apartados —goleadores, faltas y expulsiones, valla menos vencida— armados en el cliente a
 * partir de las vistas de conteo. Nada se guarda: anular un evento mueve el ranking.
 *
 * **Faltas y expulsiones comparten tabla** porque son el mismo hecho con distinta gravedad: dos
 * rankings casi idénticos obligaban a comparar de memoria. La sub-barra dice en qué apartado estás
 * —con icono y palabra— y la estadística abierta viaja en la URL
 * (`?seccion=estadisticas&estadistica=disciplina`), igual que la pestaña del torneo.
 */
export function TournamentStats({
  tournamentId,
  slug,
  scope = 'panel',
  section,
  onSection,
}: {
  tournamentId: string
  slug: string
  /**
   *Desde dónde se mira: la mesa abre la ficha del deportista (`panel`) y el público no tiene ficha
   * pública todavía, así que la fila se queda sin destino en vez de mandar a una ruta con sesión.
   */
  scope?: 'panel' | 'public'
  /** Apartado abierto, tal como vino en la URL. Si no es uno de los tres, gana el primero. */
  section?: string
  onSection: (id: string) => void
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
  const teamPhoto = new Map(teamList.map((team) => [team.id, team.photo_path]))
  const stats = playerStats.data ?? []
  const hasPlayers = (players.data ?? []).length > 0

  const scorers = rankPlayers(players.data ?? [], stats, teamList, (row) => row.goals ?? 0)
  const discipline = rankDiscipline(players.data ?? [], stats, teamList)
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

  const tabs: TournamentTab[] = [
    {
      id: 'goleadores',
      label: 'Goleadores',
      icon: Goal,
      content: (
        <PlayerTable
          caption="Goleadores del torneo con su equipo, su gorro y sus goles"
          emptyLabel="Sin goles registrados."
          columns={['Goles']}
          rows={scorers.map((row) => ({
            player: row.player,
            teamName: row.teamName,
            values: [row.value],
          }))}
          slug={slug}
          scope={scope}
        />
      ),
    },
    {
      id: 'disciplina',
      label: 'Faltas y expulsiones',
      icon: Whistle,
      content: (
        <PlayerTable
          caption="Faltas y expulsiones del torneo por deportista"
          emptyLabel="Sin faltas ni expulsiones registradas."
          columns={['Faltas', 'Expulsiones']}
          rows={discipline.map((row) => ({
            player: row.player,
            teamName: row.teamName,
            values: [row.fouls, row.expulsions],
          }))}
          slug={slug}
          scope={scope}
        />
      ),
    },
    {
      id: 'valla',
      label: 'Valla menos vencida',
      icon: ShieldCheck,
      content: (
        <DefenseTable rows={defense} teamPhoto={teamPhoto} slug={slug} scope={scope} />
      ),
    },
  ]

  const active = tabs.some((tab) => tab.id === section) ? section! : tabs[0]!.id
  const baseId = `torneo-stats-${tournamentId}`

  return (
    <div>
      <TournamentTabList
        tabs={tabs}
        active={active}
        onSelect={onSection}
        baseId={baseId}
        label="Estadísticas del torneo"
        variant="segmented"
      />
      <TournamentTabPanel tabs={tabs} active={active} baseId={baseId} />
    </div>
  )
}

/** Una fila de la tabla: el deportista y los números que la ordenan, uno por columna. */
type PlayerValuesRow = { player: Player; teamName: string; values: number[] }

/**
 * Tabla de un ranking de deportistas: foto, nombre, equipo, gorro y los números.
 *
 * Es una sola pieza para goleadores y disciplina: lo único que cambia son las columnas del final.
 * La fila no repite el orden —la tabla ya está ordenada— y el último número va en primer plano,
 * que es el que se viene a ver.
 */
function PlayerTable({
  caption,
  columns,
  rows,
  emptyLabel,
  slug,
  scope,
}: {
  caption: string
  /** Encabezados de las columnas numéricas: `['Goles']` o `['Faltas', 'Expulsiones']`. */
  columns: string[]
  rows: PlayerValuesRow[]
  emptyLabel: string
  slug: string
  scope: 'panel' | 'public'
}) {
  if (rows.length === 0) return <p className="text-sm text-frost-dim">{emptyLabel}</p>

  return (
    <div className="panel overflow-hidden">
      <table className="data-table data-table--stack data-table--center">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            <th scope="col" className="w-14">
              Foto
            </th>
            <th scope="col" className="cell-lead">
              Deportista
            </th>
            <th scope="col">Equipo</th>
            <th scope="col" className="cell-num cell-end">
              Gorro
            </th>
            {columns.map((column) => (
              <th key={column} scope="col" className="cell-num cell-end">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const name = playerName(row.player)
            return (
              <tr key={row.player.id}>
                <td data-label="Foto">
                  <Avatar
                    name={name}
                    path={playerPhoto(row.player)?.path}
                    bucket={playerPhoto(row.player)?.bucket}
                    alt=""
                  />
                </td>
                <th scope="row" className="cell-lead">
                  {scope === 'public' ? (
                    <span className="table-lead-link table-lead-link--static">{name}</span>
                  ) : (
                    <Link
                      to="/panel/torneos/$slug/jugadores/$playerId"
                      params={{ slug, playerId: row.player.id }}
                      className="table-lead-link row-link"
                    >
                      {name}
                    </Link>
                  )}
                </th>
                <td data-label="Equipo">{row.teamName}</td>
                <td data-label="Gorro" className="cell-num cell-end">
                  {row.player.cap_number}
                </td>
                {row.values.map((value, index) => (
                  <td
                    key={columns[index] ?? index}
                    data-label={columns[index]}
                    className="cell-num cell-end"
                  >
                    {index === row.values.length - 1 ? (
                      <span className="font-semibold text-frost">{value}</span>
                    ) : (
                      value
                    )}
                  </td>
                ))}
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

/** Valla menos vencida: los goles que recibió cada equipo y los que convirtió, en su orden. */
function DefenseTable({
  rows,
  teamPhoto,
  slug,
  scope,
}: {
  rows: { id: string; name: string; against: number; goalsFor: number }[]
  teamPhoto: Map<string, string | null>
  slug: string
  scope: 'panel' | 'public'
}) {
  if (rows.length === 0) {
    return <p className="text-sm text-frost-dim">Todavía no hay equipos con resultados.</p>
  }

  return (
    <div className="panel overflow-hidden">
      <table className="data-table data-table--stack data-table--center">
        <caption className="sr-only">
          Valla menos vencida: goles a favor y en contra de cada equipo
        </caption>
        <thead>
          <tr>
            <th scope="col" className="w-14">
              Foto
            </th>
            <th scope="col" className="cell-lead">
              Equipo
            </th>
            <th scope="col" className="cell-num cell-end">
              A favor
            </th>
            <th scope="col" className="cell-num cell-end">
              En contra
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              <td data-label="Foto">
                <Avatar
                  name={row.name}
                  path={teamPhoto.get(row.id) ?? null}
                  bucket={MEDIA_BUCKETS.teamPhoto}
                  alt=""
                  className="rounded-lg"
                />
              </td>
              <th scope="row" className="cell-lead">
                {/* La fila abre el equipo: es el mismo destino que en la tabla de Equipos. */}
                {scope === 'panel' ? (
                  <Link
                    to="/panel/equipos/$teamId"
                    params={{ teamId: row.id }}
                    className="table-lead-link row-link"
                  >
                    {row.name}
                  </Link>
                ) : (
                  <Link
                    to="/torneos/$slug/equipos/$teamId"
                    params={{ slug, teamId: row.id }}
                    className="table-lead-link row-link"
                  >
                    {row.name}
                  </Link>
                )}
              </th>
              <td data-label="A favor" className="cell-num cell-end">
                {row.goalsFor}
              </td>
              <td data-label="En contra" className="cell-num cell-end">
                <span className="font-semibold text-frost">{row.against}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** El nombre completo, igual que lo dicen las demás tablas del torneo. */
function playerName(player: Player): string {
  return `${player.first_name}${player.last_name ? ` ${player.last_name}` : ''}`
}
