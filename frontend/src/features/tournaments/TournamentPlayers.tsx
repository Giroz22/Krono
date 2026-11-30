import { useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Pencil, Plus, Trash2, UserRound } from 'lucide-react'
import { ActionFeedback, useFeedback } from '@/components/ActionFeedback'
import { SelectField, TextField } from '@/components/FormField'
import {
  PLAYER_STATUS_LABELS,
  createPlayer,
  deletePlayer,
  playersQuery,
  playerErrorMessage,
  updatePlayer,
  type Player,
  type PlayerInput,
  type PlayerStatus,
} from './players'
import { teamsQuery, type Team } from './teams'

const STATUSES: PlayerStatus[] = ['enabled', 'suspended', 'inactive']

/**
 * Deportistas del torneo: la lista completa, ordenada por equipo, con su gorro y su rol.
 *
 * Es la vista que responde "¿quién juega y en qué equipo?" sin abrir equipo por equipo. Quien
 * administra el torneo agrega, corrige y da de baja desde acá; el servidor valida gorro único,
 * capitanías y el cupo del torneo.
 *
 * El formulario se abre en el lugar, sobre la fila que se está editando: cargar el plantel es una
 * tarea repetitiva y un diálogo por jugador sería un peaje en cada alta.
 */
export function TournamentPlayers({
  tournamentId,
  canManage,
}: {
  tournamentId: string
  canManage: boolean
}) {
  const queryClient = useQueryClient()
  const players = useQuery(playersQuery(tournamentId))
  const teams = useQuery(teamsQuery(tournamentId))
  const notice = useFeedback()
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState<string | null>(null)
  const [confirming, setConfirming] = useState<string | null>(null)

  const list = players.data ?? []
  const teamList = teams.data ?? []
  const byTeam = new Map(teamList.map((team) => [team.id, team]))

  function invalidate() {
    void queryClient.invalidateQueries({ queryKey: playersQuery(tournamentId).queryKey })
  }

  const remove = useMutation({
    mutationFn: deletePlayer,
    onSuccess: () => {
      setConfirming(null)
      invalidate()
      notice.announce({ tone: 'success', message: 'Deportista dado de baja.' })
    },
    onError: (failure) =>
      notice.announce({ tone: 'error', message: playerErrorMessage(failure) }),
  })

  if (players.isPending || players.isError) return null

  return (
    <section aria-labelledby="torneo-deportistas" className="mt-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="torneo-deportistas" className="label flex items-center gap-2">
          <UserRound aria-hidden className="icon" size={14} />
          Deportistas
          <span className="text-gold">{list.length}</span>
        </h2>
        {canManage && !adding && teamList.length > 0 ? (
          <button
            type="button"
            className="control"
            onClick={() => {
              setAdding(true)
              setEditing(null)
            }}
          >
            <Plus aria-hidden className="icon" size={14} />
            Agregar deportista
          </button>
        ) : null}
      </div>

      <hr className="rule mt-3" />

      {teamList.length === 0 ? (
        <p className="mt-4 text-sm text-frost-dim">
          Primero cargá un equipo: el plantel se arma por equipo.
        </p>
      ) : null}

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

      {teamList.length > 0 ? (
        <div className="mt-4 flex flex-col gap-5">
          {teamList.map((team) => {
            const squad = list.filter((player) => player.team_id === team.id)
            return (
              <div key={team.id}>
                <p className="label flex items-center gap-2 text-frost-dim">
                  {team.name}
                  <span className="text-gold">{squad.length}</span>
                </p>
                {squad.length === 0 ? null : (
                  <ul className="mt-1">
                    {squad.map((player) =>
                      editing === player.id ? (
                        <li key={player.id}>
                          <PlayerForm
                            tournamentId={tournamentId}
                            teams={teamList}
                            player={player}
                            onDone={() => {
                              setEditing(null)
                              invalidate()
                            }}
                            onCancel={() => setEditing(null)}
                          />
                        </li>
                      ) : (
                        <li key={player.id} className="player-row">
                          <span className="player-row__cap">{player.cap_number}</span>
                          <span className="player-row__name">
                            {player.first_name}
                            {player.last_name ? ` ${player.last_name}` : ''}
                          </span>
                          <span className="player-row__badges">
                            {player.is_captain ? <span className="player-badge">C</span> : null}
                            {player.is_vice_captain ? (
                              <span className="player-badge">V</span>
                            ) : null}
                            {player.status !== 'enabled' ? (
                              <span className="player-row__status">
                                {PLAYER_STATUS_LABELS[player.status]}
                              </span>
                            ) : null}
                          </span>
                          {canManage ? (
                            <span className="flex items-center gap-1">
                              <button
                                type="button"
                                className="icon-action"
                                aria-label={`Editar ${player.first_name}`}
                                title="Editar"
                                onClick={() => {
                                  setAdding(false)
                                  setEditing(player.id)
                                }}
                              >
                                <Pencil aria-hidden className="icon" size={16} />
                              </button>
                              {confirming === player.id ? (
                                <>
                                  <button
                                    type="button"
                                    className="link-quiet text-sm"
                                    onClick={() => remove.mutate(player.id)}
                                    disabled={remove.isPending}
                                  >
                                    Borrar
                                  </button>
                                  <button
                                    type="button"
                                    className="link-quiet text-sm"
                                    onClick={() => setConfirming(null)}
                                  >
                                    No
                                  </button>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  className="icon-action"
                                  aria-label={`Borrar ${player.first_name}`}
                                  title="Dar de baja"
                                  onClick={() => setConfirming(player.id)}
                                >
                                  <Trash2 aria-hidden className="icon" size={16} />
                                </button>
                              )}
                            </span>
                          ) : null}
                        </li>
                      ),
                    )}
                  </ul>
                )}
              </div>
            )
          })}
        </div>
      ) : null}

      {!byTeam.size && list.length > 0 ? null : null}

      <ActionFeedback feedback={notice.feedback} onDismiss={notice.clear} />
    </section>
  )
}

/** Alta o edición en el lugar: equipo, nombre, gorro, capitanías y estado. */
function PlayerForm({
  tournamentId,
  teams,
  player,
  onDone,
  onCancel,
}: {
  tournamentId: string
  teams: Team[]
  player?: Player
  onDone: () => void
  onCancel: () => void
}) {
  const [draft, setDraft] = useState<PlayerInput & { status: PlayerStatus }>({
    teamId: player?.team_id ?? teams[0]?.id ?? '',
    firstName: player?.first_name ?? '',
    lastName: player?.last_name ?? '',
    capNumber: player?.cap_number ?? 1,
    isCaptain: player?.is_captain ?? false,
    isViceCaptain: player?.is_vice_captain ?? false,
    status: player?.status ?? 'enabled',
  })
  const [error, setError] = useState<string | null>(null)
  const nameRef = useRef<HTMLInputElement>(null)

  const mutation = useMutation({
    mutationFn: () =>
      player
        ? updatePlayer(player.id, { ...draft, status: draft.status })
        : createPlayer(tournamentId, draft),
    onSuccess: onDone,
    onError: (failure) => setError(playerErrorMessage(failure)),
  })

  const busy = mutation.isPending

  return (
    <form
      className="panel mt-3 flex flex-col gap-4 px-4 py-4"
      onSubmit={(event) => {
        event.preventDefault()
        setError(null)
        if (draft.firstName.trim().length < 2) {
          setError('El nombre necesita entre 2 y 40 caracteres.')
          nameRef.current?.focus()
          return
        }
        mutation.mutate()
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField
          label="Equipo"
          value={draft.teamId}
          onChange={(value) => setDraft((current) => ({ ...current, teamId: value }))}
          options={teams.map((team) => ({ value: team.id, label: team.name }))}
          placeholder="Elegí un equipo"
          disabled={busy}
        />
        <TextField
          label="Gorro"
          type="text"
          value={String(draft.capNumber)}
          onChange={(value) =>
            setDraft((current) => ({
              ...current,
              capNumber: Number(value.replace(/\D/g, '').slice(0, 2)) || 0,
            }))
          }
          error={error}
          inputMode="numeric"
          disabled={busy}
          inputRef={nameRef}
        />
        <TextField
          label="Nombre"
          value={draft.firstName}
          onChange={(value) => setDraft((current) => ({ ...current, firstName: value }))}
          placeholder="Ana"
          disabled={busy}
        />
        <TextField
          label="Apellido"
          value={draft.lastName}
          onChange={(value) => setDraft((current) => ({ ...current, lastName: value }))}
          placeholder="Gómez"
          disabled={busy}
        />
        {player ? (
          <SelectField
            label="Estado"
            value={draft.status}
            onChange={(value) =>
              setDraft((current) => ({ ...current, status: value as PlayerStatus }))
            }
            options={STATUSES.map((status) => ({
              value: status,
              label: PLAYER_STATUS_LABELS[status],
            }))}
            placeholder="Elegí un estado"
            disabled={busy}
          />
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-4">
        <label className="flex items-center gap-2 text-sm text-frost">
          <input
            type="checkbox"
            checked={draft.isCaptain}
            disabled={busy || draft.isViceCaptain}
            onChange={(event) =>
              setDraft((current) => ({ ...current, isCaptain: event.target.checked }))
            }
          />
          Capitán
        </label>
        <label className="flex items-center gap-2 text-sm text-frost">
          <input
            type="checkbox"
            checked={draft.isViceCaptain}
            disabled={busy || draft.isCaptain}
            onChange={(event) =>
              setDraft((current) => ({ ...current, isViceCaptain: event.target.checked }))
            }
          />
          Vicecapitán
        </label>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <button type="submit" className="control-primary" disabled={busy} aria-busy={busy}>
          {busy ? 'Guardando…' : player ? 'Guardar' : 'Agregar'}
        </button>
        <button type="button" className="control-quiet" onClick={onCancel}>
          Cancelar
        </button>
      </div>
    </form>
  )
}
