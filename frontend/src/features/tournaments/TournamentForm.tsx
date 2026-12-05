import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate } from '@tanstack/react-router'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ActionFeedback, useFeedback } from '@/components/ActionFeedback'
import { SelectField, TextField } from '@/components/FormField'
import { myTournamentsQuery } from '@/features/panel/data'
import { categoryOptions, formatOptions } from '@/lib/labels'
import { timeZoneOptions } from '@/lib/timeZones'
import { createTournament } from './createTournament'
import { updateTournament } from './updateTournament'
import { translateCreateTournamentError } from './tournamentErrors'
import {
  EMPTY_DRAFT,
  TOURNAMENT_NAME_MAX,
  TOURNAMENT_VENUE_MAX,
  emptyFieldErrors,
  firstInvalidField,
  validateDraft,
  type TournamentDraft,
  type TournamentField,
  type TournamentFieldErrors,
} from './tournamentValidation'

/** Lo que el formulario necesita del torneo existente para arrancar cargado. */
export type EditableTournament = {
  id: string
  slug: string
  name: string
  category: TournamentDraft['category']
  format: TournamentDraft['format']
  starts_on: string | null
  ends_on: string | null
  venue: string | null
  /** Huso IANA de la sede. Un torneo siempre tiene uno: el alta propone el del navegador. */
  time_zone: string
}

type TournamentFormProps =
  | {
      mode: 'create'
      profileId: string
      onCancel?: () => void
      onDone?: () => void
      /** Sin superficie propia cuando ya vive dentro de un panel o de una ventana. */
      framed?: boolean
    }
  | {
      mode: 'edit'
      tournament: EditableTournament
      onCancel?: () => void
      onDone?: () => void
      framed?: boolean
    }

/**
 * Formulario de torneo, en sus dos modos: alta y edición.
 *
 * Es uno solo porque es la misma tarea —nombrar el torneo, elegir categoría y formato, y poner
 * fechas y sede si se saben— y un formulario que se ve distinto en dos pantallas es dos
 * formularios para la persona que los usa. Lo que cambia es el destino del envío y la etiqueta de
 * la acción; el resto, igual.
 *
 * La validación del cliente espeja los límites de la RPC para no hacer un viaje por un nombre
 * corto, y cuando el servidor igual rechaza algo se traduce el **código** a una frase y se marca
 * el campo que corresponde. Lo que no tiene campo (sin permiso, sesión vencida, red) se anuncia
 * en el aviso del envío, que recibe el foco.
 */

/** Huella de lo que se manda: sirve para no repetir la RPC si nada cambió. */
function draftKey(input: {
  name: string
  category: string
  format: string
  startsOn: string
  endsOn: string
  venue: string
  timeZone: string
}): string {
  return JSON.stringify([
    input.name.trim(),
    input.category,
    input.format,
    input.startsOn,
    input.endsOn,
    input.venue.trim(),
    input.timeZone,
  ])
}

export function TournamentForm(props: TournamentFormProps) {
  const { mode } = props
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const notice = useFeedback()

  const [draft, setDraft] = useState<TournamentDraft>(() =>
    mode === 'edit'
      ? {
          name: props.tournament.name,
          category: props.tournament.category,
          format: props.tournament.format,
          startsOn: props.tournament.starts_on ?? '',
          endsOn: props.tournament.ends_on ?? '',
          venue: props.tournament.venue ?? '',
          timeZone: props.tournament.time_zone,
        }
      : EMPTY_DRAFT,
  )
  const [touched, setTouched] = useState<Record<TournamentField, boolean>>({
    name: false,
    category: false,
    format: false,
    dates: false,
    venue: false,
  })
  const [submitted, setSubmitted] = useState(false)
  /** Errores que devolvió el servidor, por campo. Se limpian al editar ese campo. */
  const [serverErrors, setServerErrors] = useState<TournamentFieldErrors>(emptyFieldErrors)

  const nameRef = useRef<HTMLInputElement>(null)
  const categoryRef = useRef<HTMLSelectElement>(null)
  const formatRef = useRef<HTMLSelectElement>(null)
  const startRef = useRef<HTMLInputElement>(null)
  const endRef = useRef<HTMLInputElement>(null)
  const venueRef = useRef<HTMLInputElement>(null)
  const alertRef = useRef<HTMLDivElement>(null)

  const errors = validateDraft(draft)

  /** El error del servidor manda: la base es la que decide, aunque el cliente lo haya dejado pasar. */
  function fieldError(field: TournamentField): string | null {
    const server = serverErrors[field]
    if (server) return server
    return touched[field] || submitted ? errors[field] : null
  }

  function update<Key extends keyof TournamentDraft>(field: Key, value: TournamentDraft[Key]) {
    setDraft((current) => ({ ...current, [field]: value }))
    setServerErrors((current) => ({ ...current, [field]: null }))
  }

  function markTouched(field: TournamentField) {
    setTouched((current) => ({ ...current, [field]: true }))
  }

  function focusField(field: TournamentField) {
    const target = {
      name: nameRef,
      category: categoryRef,
      format: formatRef,
      dates: startRef,
      venue: venueRef,
    }[field]
    target.current?.focus()
  }

  const pending = useMutation({
    mutationFn: (input: Parameters<typeof createTournament>[0]) =>
      mode === 'edit' ? updateTournament(props.tournament.id, input) : createTournament(input),
    onSuccess: async (tournament) => {
      if (mode === 'edit') {
        // Editar se guarda solo: la ventana queda abierta y el cambio se anuncia en el lugar.
        saved.current = draftKey(draft)
        await queryClient.invalidateQueries({ queryKey: ['panel', 'tournament'] })
        await queryClient.invalidateQueries({ queryKey: ['panel', 'my-tournaments'] })
        notice.announce({ tone: 'success', message: 'Guardado.' })
        return
      }

      props.onDone?.()
      // Las dos listas que muestran este torneo se invalidan antes de navegar, no después.
      await queryClient.invalidateQueries({ queryKey: ['panel', 'tournament'] })
      await queryClient.invalidateQueries({
        queryKey: myTournamentsQuery(props.profileId).queryKey,
      })
      await navigate({
        to: '/panel/torneos/$slug',
        params: { slug: tournament.slug },
        search: { created: true },
        // El formulario ya cumplió: volver atrás lleva a la pantalla anterior, no a un formulario
        // con los datos viejos.
        replace: true,
      })
    },
    onError: (error) => {
      const failure = translateCreateTournamentError(error)
      const field = failure.field
      if (field) {
        setServerErrors((current) => ({ ...current, [field]: failure.message }))
        // En el cuadro siguiente: mientras el envío estaba en curso los campos estaban
        // deshabilitados, y un control deshabilitado no recibe el foco.
        requestAnimationFrame(() => focusField(field))
        return
      }
      notice.announce({ tone: 'error', message: failure.message })
      requestAnimationFrame(() => alertRef.current?.focus())
    },
  })

  // Editar no tiene botón de guardar: se guarda solo, con una pausa corta para no mandar una RPC por
  // tecla. Solo viaja lo que cambió y solo si el formulario está válido.
  const saved = useRef(draftKey(draft))
  useEffect(() => {
    if (mode !== 'edit') return
    const input = {
      name: draft.name,
      category: draft.category,
      format: draft.format,
      startsOn: draft.startsOn,
      endsOn: draft.endsOn,
      venue: draft.venue,
      timeZone: draft.timeZone,
    }
    const key = draftKey(input)
    if (key === saved.current) return
    if (draft.name.trim() === '' || draft.category === '' || draft.format === '') return

    const timer = setTimeout(() => {
      saved.current = key
      pending.mutate(input as Parameters<typeof createTournament>[0])
    }, 700)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft, mode])

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSubmitted(true)
    setServerErrors(emptyFieldErrors())
    notice.clear()

    const invalid = firstInvalidField(errors)
    if (invalid) {
      focusField(invalid)
      return
    }
    // La validación de arriba ya descartó los vacíos; esto solo le da al tipo un camino seguro.
    if (draft.category === '' || draft.format === '') return

    pending.mutate({
      name: draft.name,
      category: draft.category,
      format: draft.format,
      startsOn: draft.startsOn,
      endsOn: draft.endsOn,
      venue: draft.venue,
      timeZone: draft.timeZone,
    })
  }

  // La lista de husos se arma una vez: son cientos de opciones y el formulario se vuelve a dibujar
  // en cada tecla.
  const zoneOptions = useMemo(() => timeZoneOptions(), [])

  const datesErrorId = 'tournament-dates-error'
  const datesMessage = fieldError('dates')
  const datesDescribedBy = datesMessage ? datesErrorId : undefined
  const busy = pending.isPending

  return (
    <div className={props.framed === false ? undefined : 'panel px-5 py-6 sm:px-7'}>
      <form
        noValidate
        onSubmit={handleSubmit}
        aria-busy={busy}
        className="flex flex-col gap-6"
      >
        <TextField
          label="Nombre del torneo"
          value={draft.name}
          onChange={(value) => update('name', value)}
          onBlur={() => markTouched('name')}
          error={fieldError('name')}
          placeholder="Copa de Otoño"
          maxLength={TOURNAMENT_NAME_MAX + 40}
          disabled={busy}
          inputRef={nameRef}
        />

        <div className="grid gap-5 sm:grid-cols-2">
          <SelectField
            label="Categoría"
            value={draft.category}
            onChange={(value) => update('category', value as TournamentDraft['category'])}
            onBlur={() => markTouched('category')}
            options={categoryOptions}
            placeholder="Elegí una categoría"
            error={fieldError('category')}
            disabled={busy}
            selectRef={categoryRef}
          />

          {/* En edición el formato vive en Fixture: es lo que arma el cuadro. En el alta se elige
              acá, porque sin formato no hay torneo. */}
          {props.mode === 'create' ? (
            <SelectField
              label="Formato"
              value={draft.format}
              onChange={(value) => update('format', value as TournamentDraft['format'])}
              onBlur={() => markTouched('format')}
              options={formatOptions}
              placeholder="Elegí un formato"
              error={fieldError('format')}
              disabled={busy}
              selectRef={formatRef}
            />
          ) : null}
        </div>

        {/* En edición las fechas viven en Fixture, junto con el horario de cada día: son el
            calendario del torneo, no un dato suelto del formulario. */}
        {props.mode === 'create' ? <hr className="rule" /> : null}

        <fieldset
          className={props.mode === 'create' ? 'm-0 min-w-0 border-0 p-0' : 'hidden'}
        >
          <legend className="sr-only">Fechas del torneo</legend>
          <div className="grid gap-5 sm:grid-cols-2">
            <div className="field">
              <label htmlFor="tournament-starts-on" className="label">
                Fecha de inicio
              </label>
              <input
                id="tournament-starts-on"
                ref={startRef}
                className="field-input"
                type="date"
                value={draft.startsOn}
                onChange={(event) => update('startsOn', event.target.value)}
                onBlur={() => markTouched('dates')}
                disabled={busy}
                aria-invalid={datesMessage ? true : undefined}
                aria-describedby={datesDescribedBy}
              />
            </div>

            <div className="field">
              <label htmlFor="tournament-ends-on" className="label">
                Fecha de fin
              </label>
              <input
                id="tournament-ends-on"
                ref={endRef}
                className="field-input"
                type="date"
                value={draft.endsOn}
                min={draft.startsOn === '' ? undefined : draft.startsOn}
                onChange={(event) => update('endsOn', event.target.value)}
                onBlur={() => markTouched('dates')}
                disabled={busy}
                aria-invalid={datesMessage ? true : undefined}
                aria-describedby={datesDescribedBy}
              />
            </div>
          </div>

          {datesMessage ? (
            <p className="field-error mt-3" id={datesErrorId} aria-live="polite">
              <span>{datesMessage}</span>
            </p>
          ) : null}
        </fieldset>

        <TextField
          label="Sede"
          value={draft.venue}
          onChange={(value) => update('venue', value)}
          onBlur={() => markTouched('venue')}
          error={fieldError('venue')}
          placeholder="Pileta, club o ciudad"
          maxLength={TOURNAMENT_VENUE_MAX + 40}
          disabled={busy}
          inputRef={venueRef}
        />

        {/* El huso no es un adorno: con él, la hora del calendario se vuelve un instante. El alta
            toma el del navegador —quien organiza suele organizar donde juega— y acá se corrige
            cuando la sede está en otra zona. */}
        {props.mode === 'edit' ? (
          <SelectField
            label="Zona horaria"
            value={draft.timeZone}
            onChange={(value) => update('timeZone', value)}
            options={zoneOptions}
            placeholder="Elegí una zona horaria"
            disabled={busy}
          />
        ) : null}

        <ActionFeedback feedback={notice.feedback} focusRef={alertRef} />

        {/* Crear tiene su botón; editar guarda solo y no necesita confirmación ni cancelación. */}
        {mode === 'create' ? (
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <button type="submit" className="control-primary" disabled={busy} aria-busy={busy}>
              {busy ? 'Creando…' : 'Crear torneo'}
            </button>
            {props.onCancel ? (
              <button type="button" className="control-quiet" onClick={props.onCancel}>
                Cancelar
              </button>
            ) : (
              <Link to="/panel" className="control-quiet">
                Cancelar
              </Link>
            )}
          </div>
        ) : (
          <p className="text-xs uppercase tracking-[0.12em] text-frost-dim" aria-live="polite">
            {busy ? 'Guardando…' : 'Se guarda solo'}
          </p>
        )}

        <span className="sr-only" role="status">
          {busy ? (mode === 'edit' ? 'Guardando los cambios' : 'Creando el torneo') : ''}
        </span>
      </form>
    </div>
  )
}
