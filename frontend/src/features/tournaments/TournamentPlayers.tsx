import { useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { Pencil, Plus, Trash2, UserRound } from 'lucide-react'
import { ActionFeedback, useFeedback } from '@/components/ActionFeedback'
import { Avatar } from '@/components/Avatar'
import { Dialog } from '@/components/Dialog'
import { SelectField, TextField } from '@/components/FormField'
import { MEDIA_BUCKETS } from '@/lib/media'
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
import { PLAYER_CATEGORIES } from './playerCategories'
import { teamsQuery, type Team } from './teams'
import { inviteErrorMessage, invitePlayerByEmail } from '@/features/teams/invitations'

const STATUSES: PlayerStatus[] = ['enabled', 'suspended', 'inactive']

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
                      path={player.photo_path}
                      bucket={MEDIA_BUCKETS.playerPhoto}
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

/** La tabla llama a la persona igual que la ventana: un solo formato del nombre completo. */
function playerName(player: Player): string {
  return `${player.first_name}${player.last_name ? ` ${player.last_name}` : ''}`
}

/** Rol en una palabra: la capitanía se lee de un golpe y dice quién habla con la mesa. */
function roleLabel(player: Player): string {
  if (player.is_captain) return 'Capitán'
  if (player.is_vice_captain) return 'Vicecapitán'
  return 'Jugador'
}

/** Ventana del deportista: sus datos, la edición y la baja. */
function PlayerDialog({
  tournamentId,
  player,
  teams,
  canManage,
  busy,
  onDelete,
  onSaved,
  onClose,
}: {
  tournamentId: string
  player: Player
  teams: Team[]
  canManage: boolean
  busy: boolean
  onDelete: () => void
  onSaved: () => void
  onClose: () => void
}) {
  const [editing, setEditing] = useState(false)
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const name = playerName(player)

  return (
    <Dialog title={name} onClose={onClose}>
      {editing && canManage ? (
        <PlayerForm
          tournamentId={tournamentId}
          teams={teams}
          player={player}
          onDone={onSaved}
          onCancel={() => setEditing(false)}
        />
      ) : (
        <>
          <dl className="flex flex-col gap-2 text-sm">
            <div className="flex justify-between gap-4">
              <dt className="text-frost-dim">Categoría</dt>
              <dd className="text-frost">{player.category ?? 'Sin categoría'}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-frost-dim">Gorro</dt>
              <dd className="text-frost">{player.cap_number ?? '—'}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-frost-dim">Equipo</dt>
              <dd className="text-frost">
                {teams.find((team) => team.id === player.team_id)?.name ?? 'Sin equipo'}
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-frost-dim">Rol</dt>
              <dd className="text-frost">{roleLabel(player)}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-frost-dim">Estado</dt>
              <dd className="text-frost">{PLAYER_STATUS_LABELS[player.status]}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-frost-dim">Cuenta</dt>
              <dd className="text-frost">
                {player.user_id ? 'Vinculada' : 'Invitado, sin cuenta'}
              </dd>
            </div>
          </dl>

          {canManage && !player.user_id ? (
            <InvitePlayer player={player} />
          ) : null}

          {canManage ? (
            <>
              <hr className="rule my-4" />
              <div className="flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  className="control"
                  data-tone="edit"
                  onClick={() => setEditing(true)}
                >
                  <Pencil aria-hidden className="icon" size={16} />
                  Editar deportista
                </button>
                {confirmingDelete ? (
                  <span className="flex items-center gap-3">
                    <button
                      type="button"
                      className="link-quiet text-action text-sm"
                      onClick={onDelete}
                      disabled={busy}
                    >
                      <Trash2 aria-hidden className="icon" size={16} />
                      Confirmar baja
                    </button>
                    <button
                      type="button"
                      className="link-quiet text-action text-sm"
                      onClick={() => setConfirmingDelete(false)}
                    >
                      No
                    </button>
                  </span>
                ) : (
                  <button
                    type="button"
                    className="link-quiet text-action text-sm"
                    data-tone="danger"
                    onClick={() => setConfirmingDelete(true)}
                  >
                    <Trash2 aria-hidden className="icon" size={16} />
                    Eliminar del torneo
                  </button>
                )}
              </div>
            </>
          ) : null}
        </>
      )}
    </Dialog>
  )
}

/**
 * Invitación por correo desde el plantel: el camino para que una fila de invitado pase a tener
 * cuenta. No vincula a nadie: crea la invitación y la persona decide en su bandeja (SCOPE-V1 §10).
 */
function InvitePlayer({ player }: { player: Player }) {
  const [email, setEmail] = useState('')
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null)

  const invite = useMutation({
    mutationFn: () => invitePlayerByEmail(player.id, email),
    onSuccess: () => {
      setEmail('')
      setMessage({
        tone: 'success',
        text: 'Invitación enviada. La persona la decide en su bandeja.',
      })
    },
    onError: (failure) =>
      setMessage({ tone: 'error', text: inviteErrorMessage(failure) }),
  })

  return (
    <form
      className="mt-4 flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault()
        setMessage(null)
        if (!email.includes('@')) {
          setMessage({ tone: 'error', text: 'Escribí el correo de la cuenta.' })
          return
        }
        invite.mutate()
      }}
    >
      <hr className="rule" />
      <TextField
        label="Vincular con una cuenta"
        type="email"
        value={email}
        onChange={setEmail}
        placeholder="persona@correo.com"
        disabled={invite.isPending}
      />
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          className="control"
          disabled={invite.isPending}
          aria-busy={invite.isPending}
        >
          {invite.isPending ? 'Invitando…' : 'Invitar'}
        </button>
        {message ? (
          <p
            role={message.tone === 'error' ? 'alert' : 'status'}
            className={message.tone === 'error' ? 'field-error' : 'note'}
          >
            {message.text}
          </p>
        ) : null}
      </div>
    </form>
  )
}

/** Alta o edición: equipo, gorro, nombre, capitanías y estado. */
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
    teamId: player?.team_id ?? '',
    firstName: player?.first_name ?? '',
    lastName: player?.last_name ?? '',
    capNumber: player?.cap_number ?? null,
    category: player?.category ?? '',
    isCaptain: player?.is_captain ?? false,
    isViceCaptain: player?.is_vice_captain ?? false,
    status: player?.status ?? 'enabled',
  })
  const [error, setError] = useState<string | null>(null)
  const capRef = useRef<HTMLInputElement>(null)

  const mutation = useMutation({
    mutationFn: () => {
      const teamId = draft.teamId ? draft.teamId : null
      // Sin equipo no hay gorro ni capitanía: se asignan cuando el equipo esté definido.
      const input: PlayerInput = {
        ...draft,
        teamId,
        capNumber: teamId ? draft.capNumber : null,
        isCaptain: teamId ? draft.isCaptain : false,
        isViceCaptain: teamId ? draft.isViceCaptain : false,
      }
      return player
        ? updatePlayer(player.id, { ...input, status: draft.status })
        : createPlayer(tournamentId, input)
    },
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
          return
        }
        if (!draft.category.trim()) {
          setError('Elegí la categoría del deportista.')
          return
        }
        mutation.mutate()
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField
          label="Equipo"
          value={draft.teamId ?? ''}
          onChange={(value) =>
            setDraft((current) => ({
              ...current,
              teamId: value,
              // Al quedarse sin equipo, el gorro y las capitanías dejan de tener sentido.
              capNumber: value ? current.capNumber : null,
              isCaptain: value ? current.isCaptain : false,
              isViceCaptain: value ? current.isViceCaptain : false,
            }))
          }
          options={teams.map((team) => ({ value: team.id, label: team.name }))}
          placeholder="Sin equipo"
          hint="Se puede asignar más adelante, cuando los equipos estén definidos."
          disabled={busy}
        />
        <SelectField
          label="Categoría"
          value={draft.category}
          onChange={(value) => setDraft((current) => ({ ...current, category: value }))}
          options={PLAYER_CATEGORIES.map((category) => ({ value: category, label: category }))}
          placeholder="Elegí una categoría"
          disabled={busy}
        />
        <TextField
          label="Gorro"
          type="text"
          value={draft.capNumber === null ? '' : String(draft.capNumber)}
          onChange={(value) =>
            setDraft((current) => ({
              ...current,
              capNumber: Number(value.replace(/\D/g, '').slice(0, 2)) || null,
            }))
          }
          error={error}
          hint={draft.teamId ? undefined : 'Se asigna cuando el deportista tenga equipo.'}
          inputMode="numeric"
          disabled={busy || !draft.teamId}
          inputRef={capRef}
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
            disabled={busy || !draft.teamId || draft.isViceCaptain}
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
