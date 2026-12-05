import { useRef, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import {
  ClipboardList,
  Crown,
  Pencil,
  Shield,
  ShieldCheck,
  Trash2,
  UserRound,
  Whistle,
  X,
  type LucideIcon,
} from 'lucide-react'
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

/** Todos los roles de una persona en el torneo: participación y staff. */
type TournamentRole = 'player' | 'captain' | 'vice_captain' | StaffRole

const ROLE_ORDER: TournamentRole[] = ['player', 'captain', 'vice_captain', ...STAFF_ROLES]

type RoleInfo = {
  label: string
  /** Lo que se lee siempre, debajo del nombre. */
  summary: string
  /** Lo que aparece al pasar el mouse: qué puede y qué no. */
  detail: string
  icon: LucideIcon
}

const ROLE_INFO: Record<TournamentRole, RoleInfo> = {
  player: {
    label: 'Jugador',
    summary: 'Juega en un equipo; puede llevar gorro.',
    detail:
      'Puede: integrar un equipo, llevar gorro y ver el torneo. Con su cuenta vinculada también edita su foto, su gorro y su apodo. No puede: administrar su equipo, el torneo ni la mesa.',
    icon: UserRound,
  },
  captain: {
    label: 'Capitán',
    summary: 'Habla con la mesa y corrige a su equipo.',
    detail:
      'Puede: renombrar su equipo, cambiar sus imágenes y corregir el plantel (nombre, gorro, categoría y apodo). No puede: dar de alta o de baja deportistas, programar partidos ni administrar el torneo.',
    icon: Crown,
  },
  vice_captain: {
    label: 'Vicecapitán',
    summary: 'Reemplaza al capitán cuando no está.',
    detail:
      'Puede: lo mismo que el capitán —nombre e imágenes del equipo y corrección del plantel—. No puede: dar de alta o de baja deportistas ni administrar el torneo.',
    icon: Shield,
  },
  admin: {
    label: 'Administración',
    summary: 'Administra el torneo completo.',
    detail:
      'Puede: editar el torneo, equipos, plantel, fixture, mesa e imágenes, e invitar. No puede: repartir roles, borrar el torneo ni administrar la plataforma.',
    icon: ShieldCheck,
  },
  scorer: {
    label: 'Anotador',
    summary: 'Programa partidos y opera la mesa.',
    detail:
      'Puede: programar partidos y operar la mesa (reloj, goles, faltas y tiempos). No puede: editar equipos, plantel, fixture, ajustes ni repartir roles.',
    icon: Whistle,
  },
  registrar: {
    label: 'Registrador',
    summary: 'Entra al torneo para la inscripción.',
    detail:
      'Hoy entra en modo lectura: las altas de equipos y deportistas las hace la administración. No puede: programar partidos ni operar la mesa.',
    icon: ClipboardList,
  },
}

function isStaffRole(role: TournamentRole): role is StaffRole {
  return role === 'admin' || role === 'scorer' || role === 'registrar'
}

/** Los roles que la fila ya tiene: participación por sus flags y staff por sus filas. */
function initialRoles(player?: Player, staffRoles: StaffRole[] = []): TournamentRole[] {
  const assigned = new Set<TournamentRole>()
  // Sin fila es un alta: nace jugador, el mínimo privilegio. `!== false` tolera una fila vieja
  // sin la columna, que nace jugadora como el default de la base.
  if (!player || player.is_participant !== false) assigned.add('player')
  if (player?.is_captain) assigned.add('captain')
  if (player?.is_vice_captain) assigned.add('vice_captain')
  for (const role of staffRoles) assigned.add(role)
  return ROLE_ORDER.filter((role) => assigned.has(role))
}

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
 * Alta o edición: roles en el torneo, equipo, gorro, nombre, categoría y estado.
 *
 * Los roles se editan en la pestaña *Deportistas* del torneo como una lista: se elige uno del
 * desplegable, se suma a la lista de abajo y cada uno explica qué puede y qué no. El plantel
 * aparece solo cuando la persona tiene el rol de jugador. Desde la página del equipo la corrección
 * se limita al plantel; el equipo no reparte permisos.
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
  const [roles, setRoles] = useState<TournamentRole[]>(() => initialRoles(player, staffRoles))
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

  // El rol de jugador manda sobre el plantel; la capitanía sale de la lista (o del equipo, en la
  // corrección desde la página del equipo).
  const isParticipant = roles.includes('player')
  const isCaptain = mode === 'team' ? draft.isCaptain : roles.includes('captain')
  const isViceCaptain = mode === 'team' ? draft.isViceCaptain : roles.includes('vice_captain')
  const staff = roles.filter(isStaffRole)

  // Los roles solo se editan en la pestaña del torneo y solo para quien puede repartirlos.
  const showRoles = Boolean(player) && mode === 'tournament'

  const mutation = useMutation({
    mutationFn: async () => {
      // Sin el rol de jugador no hay equipo al que pertenecer ni gorro que asignar.
      const teamId = isParticipant && draft.teamId ? draft.teamId : null
      const input: PlayerInput = {
        teamId,
        firstName: draft.firstName,
        lastName: draft.lastName,
        capNumber: teamId ? draft.capNumber : null,
        category: draft.category,
        isCaptain: teamId ? isCaptain : false,
        isViceCaptain: teamId ? isViceCaptain : false,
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

  /** Por qué un rol todavía no se puede sumar; `null` cuando sí. */
  function roleReason(role: TournamentRole): string | null {
    if (role === 'captain' || role === 'vice_captain') {
      if (!isParticipant) return 'requiere el rol de jugador'
      if (!draft.teamId) return 'requiere equipo'
    }
    if (isStaffRole(role) && !player?.user_id) return 'requiere cuenta'
    return null
  }

  function addRole(value: string) {
    if (!value) return
    const role = value as TournamentRole
    setRoles((current) => {
      if (current.includes(role)) return current
      // Un equipo tiene un solo capitán: sumar uno saca al otro.
      const kept =
        role === 'captain'
          ? current.filter((item) => item !== 'vice_captain')
          : role === 'vice_captain'
            ? current.filter((item) => item !== 'captain')
            : current
      return ROLE_ORDER.filter((item) => item === role || kept.includes(item))
    })
  }

  function removeRole(role: TournamentRole) {
    setRoles((current) => {
      if (current.length <= 1) return current
      const kept = current.filter((item) => item !== role)
      // Sin jugador no hay capitanía: se van juntos.
      return role === 'player'
        ? kept.filter((item) => item !== 'captain' && item !== 'vice_captain')
        : kept
    })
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
        if (canAssignRoles && roles.length === 0) {
          setError('La persona necesita al menos un rol.')
          return
        }
        mutation.mutate()
      }}
    >
      {showRoles ? (
        <fieldset className="flex flex-col gap-3">
          <legend className="label">Roles en el torneo</legend>

          {canAssignRoles ? (
            <SelectField
              label="Sumar un rol"
              value=""
              onChange={addRole}
              options={ROLE_ORDER.map((role) => {
                const reason = roleReason(role)
                return {
                  value: role,
                  label: reason
                    ? `${ROLE_INFO[role].label} · ${reason}`
                    : ROLE_INFO[role].label,
                  disabled: roles.includes(role) || reason !== null,
                }
              })}
              placeholder={
                roles.length === ROLE_ORDER.length ? 'Ya tiene todos los roles' : 'Elegí un rol'
              }
              hint="Se suma a la lista. Pasá el mouse por un rol para ver qué puede y qué no."
              disabled={busy}
            />
          ) : null}

          {roles.length === 0 ? (
            <p className="text-sm text-frost-dim">Sin roles: elegí al menos uno.</p>
          ) : (
            <ul aria-label="Roles asignados" className="flex flex-col gap-2">
              {roles.map((role) => {
                const info = ROLE_INFO[role]
                const Icon = info.icon
                return (
                  <li
                    key={role}
                    title={info.detail}
                    className="flex items-start gap-3 rounded-lg border border-emerald/30 px-3 py-2"
                  >
                    <Icon aria-hidden className="icon mt-0.5 shrink-0 text-neon" size={16} />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm text-frost">{info.label}</p>
                      <p className="text-xs text-frost-dim">{info.summary}</p>
                    </div>
                    {canAssignRoles ? (
                      <button
                        type="button"
                        className="icon-action shrink-0"
                        aria-label={`Quitar ${info.label}`}
                        title={
                          roles.length === 1
                            ? 'La persona necesita al menos un rol'
                            : `Quitar ${info.label}`
                        }
                        disabled={busy || roles.length === 1}
                        onClick={() => removeRole(role)}
                      >
                        <X aria-hidden className="icon" size={14} />
                      </button>
                    ) : null}
                  </li>
                )
              })}
            </ul>
          )}

          {!canAssignRoles ? (
            <p className="note">Solo el organizador del torneo cambia los roles.</p>
          ) : null}
          {!player?.user_id ? (
            <p className="note">Los roles de staff necesitan una cuenta vinculada.</p>
          ) : null}
        </fieldset>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        {mode !== 'team' && isParticipant ? (
          <SelectField
            label="Equipo"
            value={draft.teamId ?? ''}
            onChange={(value) => {
              setDraft((current) => ({
                ...current,
                teamId: value,
                // Al quedarse sin equipo, el gorro y las capitanías dejan de tener sentido.
                capNumber: value ? current.capNumber : null,
              }))
              if (!value) {
                setRoles((current) =>
                  current.filter((item) => item !== 'captain' && item !== 'vice_captain'),
                )
              }
            }}
            options={teams.map((team) => ({ value: team.id, label: team.name }))}
            placeholder="Sin equipo"
            hint="Se puede asignar más adelante, cuando los equipos estén definidos."
            disabled={busy}
          />
        ) : null}
        <SelectField
          label="Categoría"
          value={draft.category}
          onChange={(value) => setDraft((current) => ({ ...current, category: value }))}
          options={PLAYER_CATEGORIES.map((category) => ({ value: category, label: category }))}
          placeholder="Elegí una categoría"
          disabled={busy}
        />
        {mode === 'team' || isParticipant ? (
          <TextField
            label="Gorro"
            type="text"
            value={draft.capNumber !== null ? String(draft.capNumber) : ''}
            onChange={(value) =>
              setDraft((current) => ({
                ...current,
                capNumber: Number(value.replace(/\D/g, '').slice(0, 2)) || null,
              }))
            }
            error={error}
            hint={draft.teamId ? 'Opcional.' : 'Se asigna cuando el deportista tenga equipo.'}
            placeholder={draft.teamId ? '—' : undefined}
            inputMode="numeric"
            disabled={busy || !draft.teamId}
            inputRef={capRef}
          />
        ) : null}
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
        {player && mode !== 'team' && isParticipant ? (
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
