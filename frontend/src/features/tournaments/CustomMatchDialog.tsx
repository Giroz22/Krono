import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { CircleAlert, Trash2 } from 'lucide-react'
import { Dialog } from '@/components/Dialog'
import { SelectField, TextField } from '@/components/FormField'
import type { Match } from './fixture'
import {
  createCustomMatch,
  customMatchErrorMessage,
  deleteCustomMatch,
  matchesQuery,
  updateCustomMatch,
  type CustomMatchInput,
} from './fixture'
import type { Team } from './teams'
import type { TournamentCourt } from './schedule'

const TITLE_MAX = 60
const ROUND_MAX = 99

type FieldErrors = {
  home?: string
  away?: string
  round?: string
}

/**
 * Alta y corrección de un cruce del cuadro personalizado.
 *
 * Es la misma ventana para las dos cosas —nombrar el cruce, elegir los equipos, la fecha, la cancha
 * y el horario— porque es la misma tarea: en el alta se parte de la fecha siguiente, en la edición
 * de lo que ya está escrito. El servidor decide si se puede; acá se avisa antes lo que se puede
 * saber sin viajar (dos veces el mismo equipo, una fecha fuera de rango).
 *
 * Todo lo que es opcional de verdad lo dice el rótulo: en el mapa se arma el cuadro, y muchas
 * veces la cancha y la hora se saben después.
 */
export function CustomMatchDialog({
  tournamentId,
  match,
  teams,
  courts,
  defaultRound,
  onSaved,
  onClose,
}: {
  tournamentId: string
  /** `null` es alta; un cruce, edición. */
  match: Match | null
  teams: Team[]
  /** Solo las canchas activas: la inactiva ya no se pisa. */
  courts: TournamentCourt[]
  /** Fecha propuesta en el alta: la última que se usó, o la 1. */
  defaultRound: number
  onSaved: (message: string) => void
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  const [home, setHome] = useState(match?.home_team_id ?? '')
  const [away, setAway] = useState(match?.away_team_id ?? '')
  const [round, setRound] = useState(String(match?.round ?? defaultRound))
  const [title, setTitle] = useState(match?.title ?? '')
  const [courtId, setCourtId] = useState(match?.court_id ?? '')
  const [scheduledAt, setScheduledAt] = useState(localInputValue(match?.scheduled_at ?? null))
  const [errors, setErrors] = useState<FieldErrors>({})
  const [failure, setFailure] = useState<string | null>(null)
  const [confirming, setConfirming] = useState(false)
  const failureRef = useRef<HTMLParagraphElement>(null)

  const teamOptions = teams.map((team) => ({ value: team.id, label: team.name }))
  const courtOptions = courts.map((court) => ({ value: court.id, label: court.name }))

  const save = useMutation({
    mutationFn: async (input: CustomMatchInput): Promise<void> => {
      if (match) await updateCustomMatch(match.id, input)
      else await createCustomMatch(tournamentId, input)
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: matchesQuery(tournamentId).queryKey })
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
      setFailure(customMatchErrorMessage(error, 'No pudimos borrar el cruce. Probá de nuevo.')),
  })

  const busy = save.isPending || remove.isPending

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
    if (!home) next.home = 'Elegí el equipo local.'
    if (!away) next.away = 'Elegí el equipo visitante.'
    if (home && away && home === away) next.away = 'Un equipo no puede jugar contra sí mismo.'
    const day = Number(round)
    if (!round || !Number.isInteger(day) || day < 1 || day > ROUND_MAX) {
      next.round = 'La fecha va de 1 a 99.'
    }
    setErrors(next)
    if (Object.keys(next).length > 0) return

    save.mutate({
      round: day,
      homeTeamId: home,
      awayTeamId: away,
      title,
      courtId,
      scheduledAt,
    })
  }

  // Sin dos equipos no hay cruce posible: el servidor lo rechazaría y el desplegable vacío no
  // explica nada. Se dice dónde se cargan, en una frase.
  if (teams.length < 2) {
    return (
      <Dialog title={match ? 'Editar partido' : 'Agregar partido'} onClose={onClose}>
        <p className="note">
          Necesitás dos equipos en el torneo para armar un cruce: se cargan en la pestaña Equipos.
        </p>
      </Dialog>
    )
  }

  return (
    <Dialog title={match ? 'Editar partido' : 'Agregar partido'} onClose={onClose}>
      <form className="flex flex-col gap-6" onSubmit={submit} noValidate>
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField
            label="Local"
            value={home}
            onChange={(value) => {
              setHome(value)
              setErrors((current) => ({ ...current, home: undefined }))
            }}
            options={teamOptions}
            placeholder="Elegí el local"
            error={errors.home}
            disabled={busy}
          />
          <SelectField
            label="Visitante"
            value={away}
            onChange={(value) => {
              setAway(value)
              setErrors((current) => ({ ...current, away: undefined }))
            }}
            options={teamOptions}
            placeholder="Elegí el visitante"
            error={errors.away}
            disabled={busy}
          />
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
            placeholder="Sin nombre: Fecha 1"
            disabled={busy}
          />
          <SelectField
            label="Cancha"
            value={courtId}
            onChange={setCourtId}
            options={courtOptions}
            placeholder={courtOptions.length > 0 ? 'Sin cancha' : 'El torneo no tiene canchas'}
            disabled={busy || courtOptions.length === 0}
          />
          <TextField
            label="Día y hora"
            value={scheduledAt}
            onChange={setScheduledAt}
            type="datetime-local"
            disabled={busy}
          />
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
                  <span className="note">¿Borrar el cruce?</span>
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

/**
 * `2027-03-14T09:00:00` de la base → `2027-03-14T09:00`, que es lo que el campo `datetime-local`
 * entiende. La hora se lee y se escribe tal cual: es la de la sede, no un instante.
 */
function localInputValue(value: string | null): string {
  if (!value) return ''
  return value.replace(' ', 'T').slice(0, 16)
}
