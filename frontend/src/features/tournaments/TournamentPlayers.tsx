import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { Pencil, Plus, UserRound } from 'lucide-react'
import { ActionFeedback, useFeedback } from '@/components/ActionFeedback'
import { Avatar } from '@/components/Avatar'
import { ListFilters } from '@/components/ListFilters'
import { matchesSearch } from '@/lib/search'
import {
  PLAYER_STATUS_LABELS,
  deletePlayer,
  playersQuery,
  playerErrorMessage,
} from './players'
import { PlayerDialog, PlayerForm, playerName, roleLabel } from './PlayerEditor'
import { playerPhoto } from './players'
import { tournamentStaffQuery, type StaffRole } from './staff'
import { teamsQuery } from './teams'

/**
 * Deportistas del torneo: **una tabla de todos**, con el equipo al lado.
 *
 * Cada columna dice qué dato se está mirando —foto, deportista, equipo, gorro, roles y estado—: leer
 * el plantel es comparar esos datos entre filas, no adivinar qué es cada cosa. El nombre es el
 * enlace a la ficha (foto y cifras necesitan una pantalla) y todo lo demás —corrección y baja—
 * vive en la **ventana centrada** que abre el lápiz de la fila. Así la tabla se lee de corrido y la
 * edición aparece solo cuando se pide.
 */
export function TournamentPlayers({
  tournamentId,
  slug,
  canManage,
  canAssignRoles,
}: {
  tournamentId: string
  slug: string
  canManage: boolean
  /** Solo el organizador y la administración de plataforma reparten roles. */
  canAssignRoles: boolean
}) {
  const queryClient = useQueryClient()
  const players = useQuery(playersQuery(tournamentId))
  const teams = useQuery(teamsQuery(tournamentId))
  const staff = useQuery(tournamentStaffQuery(tournamentId))
  const notice = useFeedback()
  const [adding, setAdding] = useState(false)
  const [openPlayerId, setOpenPlayerId] = useState<string | null>(null)
  // Búsqueda y filtros: se aplican sobre lo que ya está en pantalla, sin volver a consultar.
  const [search, setSearch] = useState('')
  const [teamFilter, setTeamFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState('')

  const list = players.data ?? []
  const teamList = teams.data ?? []
  const teamName = new Map(teamList.map((team) => [team.id, team.name]))
  // Los roles de staff viven por cuenta; la fila del plantel se une por `user_id`.
  const staffByUser = new Map<string, StaffRole[]>(
    (staff.data ?? []).map((member) => [member.profileId, member.roles]),
  )
  const staffRolesOf = (player: (typeof list)[number]): StaffRole[] =>
    player.user_id ? (staffByUser.get(player.user_id) ?? []) : []
  const openPlayer = list.find((player) => player.id === openPlayerId) ?? null

  function invalidate() {
    void queryClient.invalidateQueries({ queryKey: playersQuery(tournamentId).queryKey })
    void queryClient.invalidateQueries({ queryKey: tournamentStaffQuery(tournamentId).queryKey })
  }

  const remove = useMutation({
    mutationFn: deletePlayer,
    onSuccess: () => {
      setOpenPlayerId(null)
      invalidate()
      notice.announce({ tone: 'success', message: 'Deportista dado de baja.' })
    },
    onError: (failure) =>
      notice.announce({ tone: 'error', message: playerErrorMessage(failure) }),
  })

  // `useMemo` va **antes** de cualquier salida temprana: si el primer render vuelve acá sin pasar
  // por el hook y el segundo sí lo llama, React cambia el orden de los hooks y deja de pintar.
  const sorted = useMemo(
    () =>
      [...list].sort((a, b) =>
        `${a.first_name} ${a.last_name ?? ''}`.localeCompare(
          `${b.first_name} ${b.last_name ?? ''}`,
        ),
      ),
    [list],
  )

  // «Sin equipo» es un filtro, no la ausencia de filtro: la lista de equipos no incluye a quien
  // todavía no tiene equipo y esas filas también se buscan.
  const filtered = sorted.filter(
    (player) =>
      matchesSearch(search, player.first_name, player.last_name, player.nickname) &&
      (teamFilter === '' ||
        (teamFilter === 'none' ? !player.team_id : player.team_id === teamFilter)) &&
      (statusFilter === '' || player.status === statusFilter),
  )

  function clearFilters() {
    setSearch('')
    setTeamFilter('')
    setStatusFilter('')
  }

  // Sin datos no hay tabla que dibujar, pero los hooks ya se ejecutaron.
  if (players.isPending || players.isError) return null

  return (
    <section aria-labelledby="torneo-deportistas" className="mt-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="torneo-deportistas" className="label flex items-center gap-2">
          <UserRound aria-hidden className="icon" size={14} />
          Deportistas
          <span className="text-gold" aria-label={`${filtered.length} de ${list.length}`}>
            {filtered.length}
          </span>
        </h2>
        {canManage && !adding ? (
          <button
            type="button"
            className="control"
            onClick={() => {
              setAdding(true)
              setOpenPlayerId(null)
            }}
          >
            <Plus aria-hidden className="icon" size={14} />
            Agregar deportista
          </button>
        ) : null}
      </div>

      <hr className="rule mt-3" />

      {adding && canManage ? (
        <PlayerForm
          tournamentId={tournamentId}
          teams={teamList}
          onDone={() => {
            setAdding(false)
            invalidate()
          }}
          onCancel={() => setAdding(false)}
        />
      ) : null}

      {list.length === 0 && !adding ? (
        <p className="mt-4 text-sm text-frost-dim">Todavía no hay deportistas cargados.</p>
      ) : (
        <>
          <ListFilters
            search={search}
            onSearch={setSearch}
            label="Buscar deportista"
            results={filtered.length}
            total={list.length}
            filters={[
              {
                label: 'Equipo',
                value: teamFilter,
                emptyLabel: 'Todos los equipos',
                options: [
                  ...teamList.map((team) => ({ value: team.id, label: team.name })),
                  { value: 'none', label: 'Sin equipo' },
                ],
                onChange: setTeamFilter,
              },
              {
                label: 'Estado',
                value: statusFilter,
                emptyLabel: 'Todos los estados',
                options: (Object.keys(PLAYER_STATUS_LABELS) as (keyof typeof PLAYER_STATUS_LABELS)[]).map(
                  (status) => ({ value: status, label: PLAYER_STATUS_LABELS[status] }),
                ),
                onChange: setStatusFilter,
              },
            ]}
          />

          {filtered.length === 0 ? (
            <p className="mt-4 text-sm text-frost-dim">
              Ningún deportista coincide con la búsqueda.{' '}
              <button
                type="button"
                className="link-quiet text-action text-sm"
                onClick={clearFilters}
              >
                Limpiar filtros
              </button>
            </p>
          ) : (
            <div className="panel mt-3 overflow-hidden">
              <table className="data-table data-table--stack data-table--center">
                <caption className="sr-only">
                  Deportistas del torneo con su foto, categoría, equipo, gorro, roles y estado
                </caption>
                <thead>
                  <tr>
                    <th scope="col" className="w-14">
                      Foto
                    </th>
                    <th scope="col" className="cell-lead">
                      Deportista
                    </th>
                    <th scope="col">Categoría</th>
                    <th scope="col">Equipo</th>
                    <th scope="col" className="cell-num cell-end">
                      Gorro
                    </th>
                    <th scope="col">Roles</th>
                    <th scope="col">Estado</th>
                    {canManage ? (
                      <th scope="col" className="cell-end">
                        Editar
                      </th>
                    ) : null}
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((player) => (
                    <tr key={player.id}>
                      {/* La foto va en su columna: cae a las iniciales y no pide una pantalla. */}
                      <td data-label="Foto">
                        <Avatar
                          name={playerName(player)}
                          path={playerPhoto(player)?.path}
                          bucket={playerPhoto(player)?.bucket}
                          alt=""
                        />
                      </td>
                      <th scope="row" className="cell-lead">
                        {/* La fila lleva a la ficha: foto y estadísticas necesitan una pantalla. */}
                        <Link
                          to="/panel/torneos/$slug/jugadores/$playerId"
                          params={{ slug, playerId: player.id }}
                          className="table-lead-link row-link"
                        >
                          {playerName(player)}
                        </Link>
                        {player.nickname ? (
                          <span className="ms-2 text-xs text-frost-dim">«{player.nickname}»</span>
                        ) : null}
                      </th>
                      <td data-label="Categoría">{player.category ?? '—'}</td>
                      <td data-label="Equipo">
                        {player.team_id ? (teamName.get(player.team_id) ?? 'Sin equipo') : 'Sin equipo'}
                      </td>
                      <td data-label="Gorro" className="cell-num cell-end">
                        {player.cap_number ?? '—'}
                      </td>
                      <td data-label="Roles">{roleLabel(player, staffRolesOf(player))}</td>
                      {/* El estado se dice con la palabra y, cuando no es el normal, con el tono: una
                          lista larga no puede pedir que se lea «Habilitado» once veces para encontrar
                          al suspendido. */}
                      <td data-label="Estado">
                        {player.status === 'enabled' ? (
                          <span className="text-frost">Habilitado</span>
                        ) : player.status === 'suspended' ? (
                          <span className="text-danger">Suspendido</span>
                        ) : (
                          <span className="text-frost-dim">{PLAYER_STATUS_LABELS[player.status]}</span>
                        )}
                      </td>
                      {canManage ? (
                        <td data-label="Editar" className="cell-end">
                          <button
                            type="button"
                            className="icon-action row-link-raise"
                            aria-label={`Editar ${player.first_name}`}
                            title="Editar"
                            onClick={() => setOpenPlayerId(player.id)}
                          >
                            <Pencil aria-hidden className="icon" size={14} />
                          </button>
                        </td>
                      ) : null}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {openPlayer ? (
        <PlayerDialog
          tournamentId={tournamentId}
          player={openPlayer}
          teams={teamList}
          canManage={canManage}
          busy={remove.isPending}
          staffRoles={staffRolesOf(openPlayer)}
          canAssignRoles={canAssignRoles}
          onDelete={() => remove.mutate(openPlayer.id)}
          onSaved={() => {
            setOpenPlayerId(null)
            invalidate()
          }}
          onClose={() => setOpenPlayerId(null)}
        />
      ) : null}

      <ActionFeedback feedback={notice.feedback} onDismiss={notice.clear} />
    </section>
  )
}
