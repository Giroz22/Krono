import { useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { ChevronRight, Pencil, Plus, Trash2, UserRound } from 'lucide-react'
import { ActionFeedback, useFeedback } from '@/components/ActionFeedback'
import { Dialog } from '@/components/Dialog'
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
import { inviteErrorMessage, invitePlayerByEmail } from '@/features/teams/invitations'

const STATUSES: PlayerStatus[] = ['enabled', 'suspended', 'inactive']

/**
 * Deportistas del torneo: **una lista de todos**, con el equipo al lado.
 *
 * La fila dice lo mínimo para reconocer a la persona —nombre y equipo—. Todo lo demás (gorro,
 * capitanías, estado, corrección y baja) vive en una **ventana centrada** que se abre al tocar la
 * fila. Así la lista se lee de corrido y el detalle aparece solo cuando se pide.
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
        {canManage && !adding && teamList.length > 0 ? (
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

      {list.length === 0 && !adding ? (
        <p className="mt-4 text-sm text-frost-dim">Todavía no hay deportistas cargados.</p>
      ) : (
        <ul className="mt-2">
          {sorted.map((player) => (
            <li key={player.id} className="border-b border-emerald/10 last:border-b-0">
              <div className="flex items-center gap-1">
                {/* La fila lleva a la ficha: foto y estadísticas necesitan una pantalla. */}
                <Link
                  to="/panel/torneos/$slug/jugadores/$playerId"
                  params={{ slug, playerId: player.id }}
                  className="row-button"
                >
                  <span className="truncate">
                    {player.first_name}
                    {player.last_name ? ` ${player.last_name}` : ''}
                  </span>
                  <span className="row-button__meta">
                    {teamName.get(player.team_id) ?? 'Sin equipo'}
                  </span>
                  <ChevronRight aria-hidden className="icon row-button__chevron" size={16} />
                </Link>
                {canManage ? (
                  <button
                    type="button"
                    className="icon-action"
                    aria-label={`Editar ${player.first_name}`}
                    title="Editar"
                    onClick={() => setOpenPlayerId(player.id)}
                  >
                    <Pencil aria-hidden className="icon" size={14} />
                  </button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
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
  const name = `${player.first_name}${player.last_name ? ` ${player.last_name}` : ''}`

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
              <dt className="text-frost-dim">Gorro</dt>
              <dd className="text-frost">{player.cap_number}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-frost-dim">Equipo</dt>
              <dd className="text-frost">
                {teams.find((team) => team.id === player.team_id)?.name ?? 'Sin equipo'}
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-frost-dim">Rol</dt>
              <dd className="text-frost">
                {player.is_captain
                  ? 'Capitán'
                  : player.is_vice_captain
                    ? 'Vicecapitán'
                    : 'Jugador'}
              </dd>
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
    teamId: player?.team_id ?? teams[0]?.id ?? '',
    firstName: player?.first_name ?? '',
    lastName: player?.last_name ?? '',
    capNumber: player?.cap_number ?? 1,
    isCaptain: player?.is_captain ?? false,
    isViceCaptain: player?.is_vice_captain ?? false,
    status: player?.status ?? 'enabled',
  })
  const [error, setError] = useState<string | null>(null)
  const capRef = useRef<HTMLInputElement>(null)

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
