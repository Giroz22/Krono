import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { CircleAlert, Trash2 } from 'lucide-react'
import { Dialog } from '@/components/Dialog'
import { SelectField, TextField, type SelectGroup } from '@/components/FormField'
import type { CustomGroup, CustomSideInput, Match, MatchSide } from './fixture'
import {
  createCustomMatch,
  matchTag,
  customGroupsQuery,
  customMatchErrorMessage,
  deleteCustomMatch,
  matchesQuery,
  updateCustomMatch,
  type CustomMatchInput,
} from './fixture'
import type { Team } from './teams'
import { createTeam, teamErrorMessage, teamsQuery } from './teams'
import type { TournamentCourt } from './schedule'

const TITLE_MAX = 60
const ROUND_MAX = 99
/** Posiciones que ofrece el editor. La base acepta 1..8; cuatro son las que un mapa real usa. */
const GROUP_POSITIONS = [1, 2, 3, 4] as const

type FieldErrors = {
  away?: string
  round?: string
}

type Origin = {
  sourceMatchId: string | null
  /** Ganador o perdedor del cruce de origen. Solo con `sourceMatchId`. */
  sourceOutcome?: CustomSideInput['sourceOutcome']
  sourceGroupId: string | null
  sourceGroupPosition: number | null
}

const NO_ORIGIN = ''

/**
 * Alta y corrección de un cruce del cuadro personalizado.
 *
 * Es la misma ventana para las dos cosas —nombrar el cruce, resolver cada lado, la fecha, el grupo,
 * la cancha y el horario— porque es la misma tarea. Cada lado tiene su equipo **y** su origen: el
 * equipo es quién juega; el origen, de dónde sale (`Ganador #4`, `1º Grupo A`). Los dos se guardan
 * juntos, así resolver un lado no borra la línea que lo alimenta. Un lado —o los dos— puede quedar
 * «Por definir»: la semifinal se arma antes de saber quién la juega.
 *
 * El servidor decide si el cruce entra; acá se avisa antes lo que se puede saber sin viajar (dos
 * veces el mismo equipo, una fecha fuera de rango).
 */
export function CustomMatchDialog({
  tournamentId,
  match,
  teams,
  courts,
  matches,
  groups,
  defaultRound,
  defaultGroupId,
  onSaved,
  onClose,
}: {
  tournamentId: string
  /** `null` es alta; un cruce, edición. */
  match: Match | null
  teams: Team[]
  /** Solo las canchas activas: la inactiva ya no se pisa. */
  courts: TournamentCourt[]
  /** Cruces del torneo: de ellos salen los orígenes «Ganador de un partido». */
  matches: Match[]
  /** Agrupadores: destino del cruce y origen por posición. */
  groups: CustomGroup[]
  /** Fecha propuesta en el alta: la última que se usó, o la 1. */
  defaultRound: number
  /** Agrupador propuesto en el alta: el `+` de una tarjeta del mapa. */
  defaultGroupId?: string
  onSaved: (message: string) => void
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  const [home, setHome] = useState(match?.home_team_id ?? '')
  const [away, setAway] = useState(match?.away_team_id ?? '')
  const [homeOrigin, setHomeOrigin] = useState(encodeOrigin(match, 'home'))
  const [awayOrigin, setAwayOrigin] = useState(encodeOrigin(match, 'away'))
  const [round, setRound] = useState(String(match?.round ?? defaultRound))
  const [title, setTitle] = useState(match?.title ?? '')
  const [customGroupId, setCustomGroupId] = useState(
    match?.custom_group_id ?? defaultGroupId ?? '',
  )
  const [courtId, setCourtId] = useState(match?.court_id ?? '')
  // El color del gorro es del partido: el cruce se guarda con uno de los dos lados de blanco y el
  // otro de negro. En el alta arranca el local, que es lo que hace la base.
  const [whiteSide, setWhiteSide] = useState<MatchSide>(match?.white_side ?? 'home')
  const [scheduledAt, setScheduledAt] = useState(localInputValue(match?.scheduled_at ?? null))
  const [errors, setErrors] = useState<FieldErrors>({})
  const [failure, setFailure] = useState<string | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [newTeamName, setNewTeamName] = useState('')
  const [teamFailure, setTeamFailure] = useState<string | null>(null)
  const [addedTeams, setAddedTeams] = useState<Team[]>([])
  const failureRef = useRef<HTMLParagraphElement>(null)

  // El equipo recién creado tiene que aparecer en las listas sin esperar a que vuelva la consulta.
  const allTeams = useMemo(() => {
    const byId = new Map([...teams, ...addedTeams].map((team) => [team.id, team]))
    return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name))
  }, [teams, addedTeams])

  const teamOptions = allTeams.map((team) => ({ value: team.id, label: team.name }))
  const courtOptions = courts.map((court) => ({ value: court.id, label: court.name }))
  const groupOptions = groups.map((group) => ({ value: group.id, label: group.title }))

  /** El nombre del equipo de un lado ya elegido: el color se elige por equipo, no por casilla. */
  const teamNameOf = (teamId: string) =>
    allTeams.find((team) => team.id === teamId)?.name ?? null

  /** Un origen no puede salir del cruce que se está editando: eso es un círculo, no una fuente. */
  const sourceMatches = matches
    .filter((item) => item.phase === 'custom' && item.id !== match?.id)
    .sort((a, b) => (a.custom_number ?? 0) - (b.custom_number ?? 0))
  const sourceOptions = (outcome: 'winner' | 'loser') =>
    sourceMatches.map((item) => ({
      value: `match:${item.id}:${outcome}`,
      // El número identifica y el nombre ayuda a reconocerlo sin abrir el cruce.
      label: item.title?.trim() ? `${matchTag(item)} · ${item.title.trim()}` : matchTag(item),
    }))

  const originGroups: SelectGroup[] = [
    {
      label: 'Ganador de un partido',
      options: sourceOptions('winner'),
    },
    {
      // El perdedor de un cruce es lo que arma un tercer puesto: la base lo guarda y el mapa lo
      // dibuja con la misma línea que el ganador.
      label: 'Perdedor de un partido',
      options: sourceOptions('loser'),
    },
    {
      label: 'Posición de grupo',
      options: groups.flatMap((group) =>
        GROUP_POSITIONS.map((position) => ({
          value: `group:${group.id}:${position}`,
          label: `${position}º ${group.title}`,
        })),
      ),
    },
  ].filter((group) => group.options.length > 0)

  const save = useMutation({
    mutationFn: async (input: CustomMatchInput): Promise<void> => {
      if (match) await updateCustomMatch(match.id, input)
      else await createCustomMatch(tournamentId, input)
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: matchesQuery(tournamentId).queryKey })
      // El mapa dibuja las cajas del agrupador desde su propia consulta: si el cruce cambió de
      // grupo, la tarjeta que lo lista tiene que volver a leer.
      await queryClient.invalidateQueries({ queryKey: customGroupsQuery(tournamentId).queryKey })
      onSaved(match ? 'Cruce actualizado.' : 'Cruce agregado.')
    },
    onError: (error) => setFailure(customMatchErrorMessage(error)),
  })

  const remove = useMutation({
    mutationFn: async () => {
      if (!match) throw new Error('custom_match_missing')
      await deleteCustomMatch(match.id)
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: matchesQuery(tournamentId).queryKey })
      onSaved('Cruce eliminado.')
    },
    onError: (error) =>
      setFailure(
        customMatchErrorMessage(error, 'No pudimos borrar el cruce. Probá de nuevo.', 'delete'),
      ),
  })

  /** El alta de un equipo desde el mismo cruce: suma y se ofrece en la lista sin cerrar la ventana. */
  const addTeam = useMutation({
    mutationFn: () => createTeam(tournamentId, { name: newTeamName }),
    onSuccess: (team) => {
      setAddedTeams((current) => [...current, team])
      setNewTeamName('')
      setTeamFailure(null)
      // El equipo nuevo entra en el primer lado que todavía está sin definir.
      if (!home) setHome(team.id)
      else if (!away) setAway(team.id)
      void queryClient.invalidateQueries({ queryKey: teamsQuery(tournamentId).queryKey })
    },
    onError: (error) => setTeamFailure(teamErrorMessage(error)),
  })

  const busy = save.isPending || remove.isPending || addTeam.isPending
  // Un cruce jugado se borra igual (decisión del usuario, 5/12), pero decirlo antes evita el
  // «borré un partido sin querer». La fila guarda el marcador sellado: si lo tiene, se jugó.
  const played = match !== null && (match.clock_state === 'finished' || match.home_score !== null)

  function addTeamNow() {
    const value = newTeamName.trim()
    if (value.length < 2 || value.length > 60) {
      setTeamFailure('El nombre del equipo necesita entre 2 y 60 caracteres.')
      return
    }
    setTeamFailure(null)
    addTeam.mutate()
  }

  // El aviso vive en el pie pegado al borde; al aparecer, el cuerpo baja hasta el final para que
  // no quede una etiqueta cortada al medio justo arriba de la respuesta del servidor.
  useEffect(() => {
    if (!failure) return
    const scroller = failureRef.current?.closest('.dialog__body')
    if (scroller) scroller.scrollTop = scroller.scrollHeight
  }, [failure])

  function submit(event: FormEvent) {
    event.preventDefault()
    setFailure(null)

    const next: FieldErrors = {}
    if (home && away && home === away) next.away = 'Un equipo no puede jugar contra sí mismo.'
    const day = Number(round)
    if (!round || !Number.isInteger(day) || day < 1 || day > ROUND_MAX) {
      next.round = 'La fecha va de 1 a 99.'
    }
    setErrors(next)
    if (Object.keys(next).length > 0) return

    save.mutate({
      round: day,
      title,
      courtId,
      scheduledAt,
      customGroupId: customGroupId || null,
      whiteSide,
      home: sideInput(home, homeOrigin),
      away: sideInput(away, awayOrigin),
    })
  }

  return (
    <Dialog
      title={match ? `Editar partido ${matchTag(match)}` : 'Agregar partido'}
      onClose={onClose}
    >
      <form className="flex flex-col gap-6" onSubmit={submit} noValidate>
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField
            label="Local"
            value={home}
            onChange={setHome}
            options={teamOptions}
            placeholder="Por definir"
            disabled={busy}
          />
          <SelectField
            label="Origen del local"
            value={homeOrigin}
            onChange={setHomeOrigin}
            options={[]}
            groups={originGroups}
            placeholder="Sin origen"
            disabled={busy || originGroups.length === 0}
          />
          <SelectField
            label="Visitante"
            value={away}
            onChange={(value) => {
              setAway(value)
              setErrors((current) => ({ ...current, away: undefined }))
            }}
            options={teamOptions}
            placeholder="Por definir"
            error={errors.away}
            disabled={busy}
          />
          <SelectField
            label="Origen del visitante"
            value={awayOrigin}
            onChange={setAwayOrigin}
            options={[]}
            groups={originGroups}
            placeholder="Sin origen"
            disabled={busy || originGroups.length === 0}
          />
          <div className="sm:col-span-2">
            <div className="flex items-end gap-2">
              <div className="flex-1">
                <TextField
                  label="Agregar equipo"
                  value={newTeamName}
                  onChange={(value) => {
                    setNewTeamName(value)
                    setTeamFailure(null)
                  }}
                  onKeyDown={(event) => {
                    if (event.key !== 'Enter') return
                    event.preventDefault()
                    addTeamNow()
                  }}
                  placeholder="Nombre del equipo"
                  maxLength={60}
                  hint="Se suma al torneo y queda en las listas."
                  error={teamFailure}
                  disabled={busy}
                />
              </div>
              <button
                type="button"
                className="control"
                onClick={addTeamNow}
                disabled={busy || newTeamName.trim().length < 2}
              >
                {addTeam.isPending ? 'Sumando…' : 'Sumar'}
              </button>
            </div>
          </div>
          <TextField
            label="Fecha"
            value={round}
            // Un número de fecha de torneo tiene dos cifras; la entrada se queda con ellas.
            onChange={(value) => {
              setRound(value.replace(/\D/g, '').slice(0, 2))
              setErrors((current) => ({ ...current, round: undefined }))
            }}
            type="number"
            inputMode="numeric"
            hint="De 1 a 99"
            error={errors.round}
            disabled={busy}
          />
          <TextField
            label="Nombre"
            value={title}
            onChange={setTitle}
            maxLength={TITLE_MAX}
            placeholder={`Sin nombre: Fecha ${round || 1}`}
            disabled={busy}
          />
          <SelectField
            label="Grupo"
            value={customGroupId}
            onChange={setCustomGroupId}
            options={groupOptions}
            placeholder={groupOptions.length > 0 ? 'Sin grupo' : 'Sin grupos en el mapa'}
            disabled={busy || groupOptions.length === 0}
          />
          <SelectField
            label="Cancha"
            value={courtId}
            onChange={setCourtId}
            options={courtOptions}
            placeholder={courtOptions.length > 0 ? 'Sin cancha' : 'El torneo no tiene canchas'}
            disabled={busy || courtOptions.length === 0}
          />
          {/* El color se elige por el equipo que ya está cargado; sin equipo, por el lado del
              marcador. Los dos lados son la misma decisión, así que es un solo control. */}
          <SelectField
            label="Gorros blancos"
            value={whiteSide}
            onChange={(value) => setWhiteSide(value === 'away' ? 'away' : 'home')}
            options={[
              { value: 'home', label: teamNameOf(home) ?? 'Local' },
              { value: 'away', label: teamNameOf(away) ?? 'Visitante' },
            ]}
            placeholder="Elegí el lado"
            disabled={busy}
          />
          <div className="sm:col-span-2">
            <TextField
              label="Día y hora"
              value={scheduledAt}
              onChange={setScheduledAt}
              type="datetime-local"
              disabled={busy}
            />
          </div>
        </div>

        {/* Piernas del formulario: pegadas al pie de la ventana. En el celular la ventana scrollea
            y el botón que guarda no puede quedar debajo del pliegue; el error, que es la respuesta
            del guardado, aparece en el mismo lugar. */}
        <div className="dialog__actions">
          {failure ? (
            <p className="field-error" role="alert" ref={failureRef}>
              <CircleAlert aria-hidden className="icon" size={14} />
              <span>{failure}</span>
            </p>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <button type="submit" className="control-primary" disabled={busy} aria-busy={busy}>
              {busy ? 'Guardando…' : 'Guardar'}
            </button>

            {match ? (
              confirming ? (
                <span className="flex items-center gap-3">
                  <span className="note">
                    {played
                      ? '¿Borrar el partido jugado? Se van el marcador y las jugadas.'
                      : '¿Borrar el cruce?'}
                  </span>
                  <button
                    type="button"
                    className="link-quiet text-sm"
                    style={{ color: 'var(--danger)' }}
                    onClick={() => remove.mutate()}
                    disabled={busy}
                  >
                    Confirmar baja
                  </button>
                  <button
                    type="button"
                    className="link-quiet text-sm"
                    onClick={() => setConfirming(false)}
                    disabled={busy}
                  >
                    No
                  </button>
                </span>
              ) : (
                <button
                  type="button"
                  className="link-quiet inline-flex items-center gap-1.5 text-sm"
                  style={{ color: 'var(--danger)' }}
                  onClick={() => setConfirming(true)}
                  disabled={busy}
                >
                  <Trash2 aria-hidden className="icon" size={16} />
                  Eliminar partido
                </button>
              )
            ) : null}
          </div>
        </div>
      </form>
    </Dialog>
  )
}

/** Un lado tal como lo mandan las RPCs: equipo y origen viajan juntos, siempre los cuatro campos. */
function sideInput(teamId: string, origin: string): CustomSideInput {
  return { teamId: teamId || null, ...parseOrigin(origin) }
}

/** `''`, `match:<id>` o `group:<id>:<posición>`: un solo control para las dos clases de origen. */
function parseOrigin(value: string): Origin {
  const [kind, id, position] = value.split(':')
  if (kind === 'match' && id) {
    return {
      sourceMatchId: id,
      sourceOutcome: position === 'loser' ? 'loser' : 'winner',
      sourceGroupId: null,
      sourceGroupPosition: null,
    }
  }
  if (kind === 'group' && id) {
    const parsed = Number(position)
    return {
      sourceMatchId: null,
      sourceGroupId: id,
      sourceGroupPosition: Number.isInteger(parsed) ? parsed : null,
    }
  }
  return { sourceMatchId: null, sourceGroupId: null, sourceGroupPosition: null }
}

/** El origen guardado, de vuelta al valor del control: editar no pierde la procedencia del lado. */
function encodeOrigin(match: Match | null, side: MatchSide): string {
  if (!match) return NO_ORIGIN
  const sourceMatchId = side === 'home' ? match.home_source_match_id : match.away_source_match_id
  const sourceGroupId = side === 'home' ? match.home_source_group_id : match.away_source_group_id
  const position =
    side === 'home' ? match.home_source_group_position : match.away_source_group_position
  if (sourceGroupId) return `group:${sourceGroupId}:${position ?? 1}`
  if (sourceMatchId) {
    const outcome = side === 'home' ? match.home_source_outcome : match.away_source_outcome
    return `match:${sourceMatchId}:${outcome === 'loser' ? 'loser' : 'winner'}`
  }
  return NO_ORIGIN
}

/**
 * `2027-03-14T09:00:00` de la base → `2027-03-14T09:00`, que es lo que el campo `datetime-local`
 * entiende. La hora se lee y se escribe tal cual: es la de la sede, no un instante.
 */
function localInputValue(value: string | null): string {
  if (!value) return ''
  return value.replace(' ', 'T').slice(0, 16)
}
