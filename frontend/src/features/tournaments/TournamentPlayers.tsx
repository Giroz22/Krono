import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { Pencil, Plus, UserRound } from 'lucide-react'
import { ActionFeedback, useFeedback } from '@/components/ActionFeedback'
import { Avatar } from '@/components/Avatar'
import {
  PLAYER_STATUS_LABELS,
  deletePlayer,
  playersQuery,
  playerErrorMessage,
} from './players'
import { PlayerDialog, PlayerForm, playerName, roleLabel } from './PlayerEditor'
import { playerPhoto } from './players'
import { teamsQuery } from './teams'

/**
 * Deportistas del torneo: **una tabla de todos**, con el equipo al lado.
 *
 * Cada columna dice qué dato se está mirando —foto, deportista, equipo, gorro, rol y estado—: leer
 * el plantel es comparar esos datos entre filas, no adivinar qué es cada cosa. El nombre es el
 * enlace a la ficha (foto y cifras necesitan una pantalla) y todo lo demás —corrección y baja—
 * vive en la **ventana centrada** que abre el lápiz de la fila. Así la tabla se lee de corrido y la
 * edición aparece solo cuando se pide.
 */
export function TournamentPlayers({
  tournamentId,
  slug,
  canManage,
}: {
  tournamentId: string
  slug: string
  canManage: boolean
}) {
  const queryClient = useQueryClient()
  const players = useQuery(playersQuery(tournamentId))
  const teams = useQuery(teamsQuery(tournamentId))
  const notice = useFeedback()
  const [adding, setAdding] = useState(false)
  const [openPlayerId, setOpenPlayerId] = useState<string | null>(null)

  const list = players.data ?? []
  const teamList = teams.data ?? []
  const teamName = new Map(teamList.map((team) => [team.id, team.name]))
  const openPlayer = list.find((player) => player.id === openPlayerId) ?? null

  function invalidate() {
    void queryClient.invalidateQueries({ queryKey: playersQuery(tournamentId).queryKey })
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

  if (players.isPending || players.isError) return null

  const sorted = [...list].sort((a, b) =>
    `${a.first_name} ${a.last_name ?? ''}`.localeCompare(`${b.first_name} ${b.last_name ?? ''}`),
  )

  return (
    <section aria-labelledby="torneo-deportistas" className="mt-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="torneo-deportistas" className="label flex items-center gap-2">
          <UserRound aria-hidden className="icon" size={14} />
          Deportistas
          <span className="text-gold">{list.length}</span>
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
        <div className="panel mt-3 overflow-hidden">
          <table className="data-table data-table--stack data-table--center">
            <caption className="sr-only">
              Deportistas del torneo con su foto, categoría, equipo, gorro, rol y estado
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
                <th scope="col">Rol</th>
                <th scope="col">Estado</th>
                {canManage ? (
                  <th scope="col" className="cell-end">
                    Editar
                  </th>
                ) : null}
              </tr>
            </thead>
            <tbody>
              {sorted.map((player) => (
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
                  <td data-label="Rol">{roleLabel(player)}</td>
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

      {openPlayer ? (
        <PlayerDialog
          tournamentId={tournamentId}
          player={openPlayer}
          teams={teamList}
          canManage={canManage}
          busy={remove.isPending}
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
