import { useRef, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { Pencil, Trash2 } from 'lucide-react'
import { Dialog } from '@/components/Dialog'
import { SelectField, TextField } from '@/components/FormField'
import { inviteErrorMessage, invitePlayerByEmail } from '@/features/teams/invitations'
import {
  PLAYER_STATUS_LABELS,
  createPlayer,
  playerErrorMessage,
  setPlayerStaffRoles,
  updatePlayer,
  updateTeamPlayer,
  type Player,
  type PlayerInput,
  type PlayerStatus,
} from './players'
import { staffRoleLabel } from '@/lib/labels'
import { PLAYER_CATEGORIES } from './playerCategories'
import type { StaffRole } from './staff'
import type { Team } from './teams'

const STATUSES: PlayerStatus[] = ['enabled', 'suspended', 'inactive']

/** Los roles de staff, en el orden en que se ofrecen. */
const STAFF_ROLES: StaffRole[] = ['admin', 'scorer', 'registrar']

/**
 * Edición del deportista: el alta, la corrección y la baja, en una sola pieza.
 *
 * Vive aparte de las dos tablas que la abren —la pestaña *Deportistas* del torneo y el plantel de
 * la página del equipo— porque es la misma función: los mismos datos, las mismas reglas del
 * servidor y los mismos errores traducidos. Lo que cambia es dónde se pide, no qué se pide.
 */

/** La persona se nombra igual en la tabla y en la ventana: un solo formato del nombre completo. */
export function playerName(player: Player): string {
  return `${player.first_name}${player.last_name ? ` ${player.last_name}` : ''}`
}

/**
 * Roles de la persona en el torneo, en una línea.
 *
 * La capitanía ya implica jugar, así que no se repite «Jugador» al lado; el staff se suma con su
 * palabra completa para que la lista diga qué puede hacer cada uno.
 */
export function roleLabel(player: Player, staffRoles: StaffRole[] = []): string {
  const roles: string[] = []
  if (player.is_captain) roles.push('Capitán')
  else if (player.is_vice_captain) roles.push('Vicecapitán')
  else if (player.is_participant) roles.push('Jugador')
  for (const role of staffRoles) roles.push(staffRoleLabel(role))
  return roles.length > 0 ? roles.join(' · ') : 'Sin rol'
}

/** Ventana del deportista: sus datos, la edición y la baja. */
export function PlayerDialog({
  tournamentId,
  player,
  teams,
  canManage,
  busy,
  mode,
  allowDelete,
  staffRoles = [],
  canAssignRoles = false,
  onDelete,
  onSaved,
  onClose,
}: {
  tournamentId: string
  player: Player
  teams: Team[]
  canManage: boolean
  busy: boolean
  /** `team` esconde la baja: el capitán, el vice y el delegado corrigen, no dan de baja. */
  mode?: 'tournament' | 'team'
  allowDelete?: boolean
  /** Roles de staff que la persona ya tiene, leídos de `tournament_staff`. */
  staffRoles?: StaffRole[]
  /** Solo el organizador y la administración de plataforma reparten roles. */
  canAssignRoles?: boolean
  onDelete: () => void
  onSaved: () => void
  onClose: () => void
}) {
  const scope = mode ?? 'tournament'
  const canDeletePlayer = allowDelete ?? true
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
          mode={scope}
          staffRoles={staffRoles}
          canAssignRoles={canAssignRoles}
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
              <dt className="text-frost-dim">Roles</dt>
              <dd className="text-right text-frost">{roleLabel(player, staffRoles)}</dd>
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
                {!canDeletePlayer ? null : confirmingDelete ? (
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

/**
 * Alta o edición: roles en el torneo, equipo, gorro, nombre, capitanías y estado.
 *
 * Los roles se editan en la pestaña *Deportistas* del torneo: jugador, capitanías y staff, todos
 * acumulables. Desde la página del equipo el alta llega con `presetTeamId` y la corrección se
 * limita al plantel; el equipo no reparte permisos.
 */
export function PlayerForm({
  tournamentId,
  teams,
  player,
  mode = 'tournament',
  presetTeamId = null,
  staffRoles = [],
  canAssignRoles = false,
  onDone,
  onCancel,
}: {
  tournamentId: string
  teams: Team[]
  player?: Player
  /** `team`: el equipo corrige datos; no mueve de equipo ni cambia el estado. */
  mode?: 'tournament' | 'team'
  presetTeamId?: string | null
  /** Roles de staff que la persona ya tiene. */
  staffRoles?: StaffRole[]
  /** Repartir roles es del organizador del torneo y de la administración de plataforma. */
  canAssignRoles?: boolean
  onDone: () => void
  onCancel: () => void
}) {
  const [nickname, setNickname] = useState(player?.nickname ?? '')
  const [isParticipant, setIsParticipant] = useState(player?.is_participant ?? true)
  const [staff, setStaff] = useState<StaffRole[]>(staffRoles)
  const [draft, setDraft] = useState<PlayerInput & { status: PlayerStatus }>({
    teamId: player?.team_id ?? presetTeamId ?? '',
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

  // Los roles solo se editan en la pestaña del torneo y solo para quien puede repartirlos. El
  // resto de las personas ve cómo están, sin poder cambiarlos.
  const showRoles = Boolean(player) && mode === 'tournament'

  const mutation = useMutation({
    mutationFn: async () => {
      // Sin el rol de jugador no hay equipo al que pertenecer ni gorro que asignar.
      const teamId = isParticipant && draft.teamId ? draft.teamId : null
      const input: PlayerInput = {
        ...draft,
        teamId,
        capNumber: teamId ? draft.capNumber : null,
        isCaptain: teamId ? draft.isCaptain : false,
        isViceCaptain: teamId ? draft.isViceCaptain : false,
      }
      if (mode === 'team' && player) {
        return updateTeamPlayer(player.id, {
          firstName: draft.firstName,
          lastName: draft.lastName,
          capNumber: input.capNumber,
          category: draft.category,
          nickname,
          isCaptain: input.isCaptain,
          isViceCaptain: input.isViceCaptain,
        })
      }
      if (player) {
        const updated = await updatePlayer(player.id, {
          ...input,
          status: draft.status,
          isParticipant,
        })
        if (canAssignRoles) await setPlayerStaffRoles(player.id, staff)
        return updated
      }
      return createPlayer(tournamentId, input)
    },
    onSuccess: onDone,
    onError: (failure) => setError(playerErrorMessage(failure)),
  })

  const busy = mutation.isPending

  function toggleStaff(role: StaffRole, checked: boolean) {
    setStaff((current) =>
      checked ? [...current, role] : current.filter((item) => item !== role),
    )
  }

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
        if (canAssignRoles && !isParticipant && staff.length === 0) {
          setError('La persona necesita al menos un rol.')
          return
        }
        mutation.mutate()
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        {mode === 'team' ? null : (
          <SelectField
            label="Equipo"
            value={isParticipant ? draft.teamId ?? '' : ''}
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
            hint={
              isParticipant
                ? 'Se puede asignar más adelante, cuando los equipos estén definidos.'
                : 'Un staff sin rol de jugador no tiene equipo.'
            }
            disabled={busy || !isParticipant}
          />
        )}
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
          value={isParticipant && draft.capNumber !== null ? String(draft.capNumber) : ''}
          onChange={(value) =>
            setDraft((current) => ({
              ...current,
              capNumber: Number(value.replace(/\D/g, '').slice(0, 2)) || null,
            }))
          }
          error={error}
          hint={
            !isParticipant
              ? 'Un staff sin rol de jugador no lleva gorro.'
              : draft.teamId
                ? 'Opcional.'
                : 'Se asigna cuando el deportista tenga equipo.'
          }
          placeholder={draft.teamId && isParticipant ? '—' : undefined}
          inputMode="numeric"
          disabled={busy || !isParticipant || !draft.teamId}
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
        {mode === 'team' ? (
          <TextField
            label="Apodo"
            value={nickname}
            onChange={setNickname}
            placeholder="Pulpo"
            maxLength={30}
            hint="Opcional. No reemplaza el nombre del plantel."
            disabled={busy}
          />
        ) : null}
        {player && mode !== 'team' ? (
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

      {showRoles ? (
        <fieldset className="flex flex-col gap-3">
          <legend className="label">Roles en el torneo</legend>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex items-start gap-2 text-sm text-frost">
              <input
                type="checkbox"
                checked={isParticipant}
                disabled={busy || !canAssignRoles}
                onChange={(event) => setIsParticipant(event.target.checked)}
              />
              <span>
                Jugador
                <span className="block text-xs text-frost-dim">
                  {isParticipant ? 'Puede tener equipo y gorro.' : 'Sin equipo, sin gorro.'}
                </span>
              </span>
            </label>
            <label className="flex items-start gap-2 text-sm text-frost">
              <input
                type="checkbox"
                checked={draft.isCaptain}
                disabled={busy || !isParticipant || !draft.teamId || draft.isViceCaptain}
                onChange={(event) =>
                  setDraft((current) => ({ ...current, isCaptain: event.target.checked }))
                }
              />
              <span>Capitán</span>
            </label>
            <label className="flex items-start gap-2 text-sm text-frost">
              <input
                type="checkbox"
                checked={draft.isViceCaptain}
                disabled={busy || !isParticipant || !draft.teamId || draft.isCaptain}
                onChange={(event) =>
                  setDraft((current) => ({ ...current, isViceCaptain: event.target.checked }))
                }
              />
              <span>Vicecapitán</span>
            </label>
            {STAFF_ROLES.map((role) => (
              <label key={role} className="flex items-start gap-2 text-sm text-frost">
                <input
                  type="checkbox"
                  checked={staff.includes(role)}
                  disabled={busy || !canAssignRoles || !player?.user_id}
                  onChange={(event) => toggleStaff(role, event.target.checked)}
                />
                <span>{staffRoleLabel(role)}</span>
              </label>
            ))}
          </div>
          {!canAssignRoles ? (
            <p className="note">
              Solo el organizador del torneo cambia el rol de jugador y el staff.
            </p>
          ) : null}
          {!player?.user_id ? (
            <p className="note">
              Para darle un rol de staff, primero vinculá una cuenta.
            </p>
          ) : null}
        </fieldset>
      ) : null}

      {mode === 'team' ? (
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
      ) : null}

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
