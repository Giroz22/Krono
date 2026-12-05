import { useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  EyeOff,
  Globe,
  ImagePlus,
  Link2,
  ListTree,
  Plus,
  Trash2,
  X,
} from 'lucide-react'
import { ActionFeedback, useFeedback } from '@/components/ActionFeedback'
import { getSupabase } from '@/lib/supabase'
import { imageFormatError } from '@/lib/image'
import { MEDIA_BUCKETS, uploadImage } from '@/lib/media'
import { CalendarClock } from 'lucide-react'
import { fixtureErrorMessage, generateFixture, matchesQuery } from './fixture'
import { updateTournament } from './updateTournament'
import { formatOptions } from '@/lib/labels'
import {
  parseStandingsOrder,
  saveStandingsRules,
  STANDING_CRITERIA,
  standingsPoints,
  type StandingCriterion,
  type StandingPoints,
} from './standings'
import {
  activeCourtNames,
  saveTournamentCourts,
  saveTournamentDays,
  slotsPerDay,
  tournamentCourtsQuery,
  tournamentDays,
  tournamentDaysQuery,
} from './schedule'
import {
  createInvite,
  invitesQuery,
  inviteUrl,
  revokeInvite,
  setTournamentPublic,
  setTournamentStatus,
  updateTournamentSettings,

  type InviteKind,
  type TeamMode,
} from './invites'
import { statusLabel } from '@/lib/labels'
import { canTransition, visibilityHint, visibilityWord } from './status'
import type { TournamentDetail } from './tournamentDetail'

/**
 * Configuración del torneo, repartida en las secciones de la ventana de edición.
 *
 * Cada bloque hace una sola cosa y se muestra en su pestaña: publicación e inscripción, links y
 * fixture. Comparten el mismo criterio de invalidación —torneo, panel y la consulta propia— para
 * que la pantalla de atrás quede al día sin recargar.
 */

function useTournamentInvalidation(tournamentId: string) {
  const queryClient = useQueryClient()
  return () => {
    void queryClient.invalidateQueries({ queryKey: ['panel', 'tournament'] })
    void queryClient.invalidateQueries({ queryKey: ['panel', 'my-tournaments'] })
    void queryClient.invalidateQueries({ queryKey: ['panel', 'invites', tournamentId] })
    void queryClient.invalidateQueries({ queryKey: ['panel', 'matches', tournamentId] })
    void queryClient.invalidateQueries({ queryKey: ['panel', 'match-overview', tournamentId] })
    void queryClient.invalidateQueries({ queryKey: ['panel', 'standings', tournamentId] })
  }
}

/**
 * Banner del torneo: la imagen de cabecera que el panel muestra arriba del nombre.
 *
 * La ruta se guarda en la fila (`tournaments.banner_path`) y la escritura la permite la RLS de
 * `tournaments` —sólo quien administra el torneo—; Storage repite la regla por carpeta. No hay RPC
 * porque no hay nada que decidir: el constraint de la tabla valida que la ruta sea de este torneo.
 */
export function TournamentBanner({ tournament }: { tournament: TournamentDetail }) {
  const notice = useFeedback()
  const invalidateAll = useTournamentInvalidation(tournament.id)
  const fileInput = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)

  async function upload(file: File) {
    const problem = imageFormatError(file)
    if (problem) {
      notice.announce({ tone: 'error', message: problem })
      return
    }
    setBusy(true)
    try {
      const path = await uploadImage(MEDIA_BUCKETS.tournamentBanner, tournament.id, file)
      const { error } = await getSupabase()
        .from('tournaments')
        .update({ banner_path: path })
        .eq('id', tournament.id)
      if (error) throw error
      invalidateAll()
      notice.announce({ tone: 'success', message: 'Banner actualizado.' })
    } catch {
      notice.announce({ tone: 'error', message: 'No pudimos subir el banner.' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <section aria-label="Banner del torneo" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="flex items-center gap-2 text-sm text-frost">
          <ImagePlus aria-hidden className="icon text-frost-dim" size={16} />
          Banner
          {tournament.banner_path ? <span className="text-frost-dim">cargado</span> : null}
        </p>
        <button
          type="button"
          className="control"
          onClick={() => fileInput.current?.click()}
          disabled={busy}
        >
          {busy ? 'Subiendo…' : tournament.banner_path ? 'Cambiar banner' : 'Agregar banner'}
        </button>
      </div>
      <p className="text-sm text-frost-dim">
        Se ve arriba del nombre, a todo el ancho. PNG, JPEG o WebP hasta 4 MB.
      </p>
      <input
        ref={fileInput}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="sr-only"
        aria-label="Archivo de banner del torneo"
        onChange={(event) => {
          const file = event.target.files?.[0]
          event.target.value = ''
          if (file) void upload(file)
        }}
      />
      <ActionFeedback feedback={notice.feedback} onDismiss={notice.clear} />
    </section>
  )
}

/**
 * Tiempos del juego: período, tiempo muerto, cuántos por período, margen entre partidos y
 * entretiempo.
 *
 * Viven en **Fixture**, junto con el calendario: son los que definen el hueco de cada partido y, por
 * lo tanto, cuántos entran por día.
 */
export function TournamentTimes({ tournament }: { tournament: TournamentDetail }) {
  const notice = useFeedback()
  const invalidateAll = useTournamentInvalidation(tournament.id)

  const save = useMutation({
    mutationFn: (next: {
      periodMinutes?: number
      timeoutSeconds?: number
      intermissionMinutes?: number
      timeoutsPerPeriod?: number
      slotBufferMinutes?: number
    }) =>
      // La RPC recibe el bloque completo: la inscripción viaja como está y solo cambian los tiempos.
      updateTournamentSettings({
        id: tournament.id,
        teamMode: tournament.team_mode,
        registrationOpen: tournament.registration_open,
        registrationClosesOn: tournament.registration_closes_on ?? '',
        ...next,
      }),
    onSuccess: () => {
      invalidateAll()
      notice.announce({ tone: 'success', message: 'Guardamos los tiempos.' })
    },
    onError: () => notice.announce({ tone: 'error', message: 'No pudimos guardar los tiempos.' }),
  })

  const periodMinutes = tournament.period_minutes
  const timeoutSeconds = tournament.timeout_seconds
  const intermissionMinutes = tournament.intermission_minutes
  const timeoutsPerPeriod = tournament.timeouts_per_period
  const slotBufferMinutes = tournament.slot_buffer_minutes

  return (
    <section aria-label="Tiempos del juego" className="flex flex-col gap-4">
      {/* Tiempos del juego. Los valores del reglamento son el default (14.2 y 14.2.6). */}
      <div className="grid gap-4 sm:grid-cols-3">
        <label className="field">
          <span className="label">Período (min)</span>
          <input
            type="number"
            min={1}
            max={30}
            className="field-input"
            defaultValue={periodMinutes}
            onBlur={(event) => {
              const value = Number(event.target.value)
              if (Number.isFinite(value) && value >= 1 && value <= 30 && value !== periodMinutes) {
                save.mutate({ periodMinutes: value })
              }
            }}
            disabled={save.isPending}
          />
        </label>
        <label className="field">
          <span className="label">Tiempo muerto (s)</span>
          <input
            type="number"
            min={10}
            max={300}
            step={10}
            className="field-input"
            defaultValue={timeoutSeconds}
            onBlur={(event) => {
              const value = Number(event.target.value)
              if (Number.isFinite(value) && value >= 10 && value <= 300 && value !== timeoutSeconds) {
                save.mutate({ timeoutSeconds: value })
              }
            }}
            disabled={save.isPending}
          />
        </label>
        <label className="field">
          <span className="label">Tiempos por período</span>
          <input
            type="number"
            min={1}
            max={5}
            className="field-input"
            defaultValue={timeoutsPerPeriod}
            onBlur={(event) => {
              const value = Number(event.target.value)
              if (Number.isFinite(value) && value >= 1 && value <= 5 && value !== timeoutsPerPeriod) {
                save.mutate({ timeoutsPerPeriod: value })
              }
            }}
            disabled={save.isPending}
          />
        </label>
        <label className="field">
          <span className="label">Entre partidos (min)</span>
          <input
            type="number"
            min={0}
            max={30}
            className="field-input"
            defaultValue={slotBufferMinutes}
            onBlur={(event) => {
              const value = Number(event.target.value)
              if (
                Number.isFinite(value) &&
                value >= 0 &&
                value <= 30 &&
                value !== slotBufferMinutes
              ) {
                save.mutate({ slotBufferMinutes: value })
              }
            }}
            disabled={save.isPending}
          />
        </label>
        <label className="field">
          <span className="label">Entretiempo (min)</span>
          <input
            type="number"
            min={1}
            max={15}
            className="field-input"
            defaultValue={intermissionMinutes}
            onBlur={(event) => {
              const value = Number(event.target.value)
              if (
                Number.isFinite(value) &&
                value >= 1 &&
                value <= 15 &&
                value !== intermissionMinutes
              ) {
                save.mutate({ intermissionMinutes: value })
              }
            }}
            disabled={save.isPending}
          />
        </label>
      </div>
      <ActionFeedback feedback={notice.feedback} onDismiss={notice.clear} />
    </section>
  )
}

/** Publicación, ventana de inscripción y quién arma los equipos. */
export function TournamentRegistrationSettings({
  tournament,
}: {
  tournament: TournamentDetail
}) {
  const notice = useFeedback()
  const invalidateAll = useTournamentInvalidation(tournament.id)

  const status = useMutation({
    mutationFn: (next: TournamentDetail['status']) => setTournamentStatus(tournament.id, next),
    onSuccess: () => {
      invalidateAll()
      notice.announce({ tone: 'success', message: 'Guardamos el estado.' })
    },
    onError: () => notice.announce({ tone: 'error', message: 'No pudimos cambiar el estado.' }),
  })

  const visibility = useMutation({
    mutationFn: (next: boolean) => setTournamentPublic(tournament.id, next),
    onSuccess: (_data, next) => {
      invalidateAll()
      notice.announce({
        tone: 'success',
        message: next ? 'El torneo es público.' : 'El torneo es privado.',
      })
    },
    onError: () => notice.announce({ tone: 'error', message: 'No pudimos cambiar la visibilidad.' }),
  })

  const settings = useMutation({
    mutationFn: (next: {
      teamMode: TeamMode
      registrationOpen: boolean
      registrationClosesOn: string
    }) => updateTournamentSettings({ id: tournament.id, ...next }),
    onSuccess: () => {
      invalidateAll()
      notice.announce({ tone: 'success', message: 'Guardamos la inscripción.' })
    },
    onError: () => notice.announce({ tone: 'error', message: 'No pudimos guardar la inscripción.' }),
  })

  const registrationOpen = tournament.registration_open
  const closesOn = tournament.registration_closes_on ?? ''


  function saveRegistration(next: {
    open?: boolean
    closesOn?: string
    mode?: TeamMode
  }) {
    settings.mutate({
      teamMode: next.mode ?? tournament.team_mode,
      registrationOpen: next.open ?? registrationOpen,
      registrationClosesOn: next.closesOn ?? closesOn,
    })
  }

  return (
    <section aria-label="Publicación e inscripción" className="flex flex-col gap-6">
      {/* Estado y visibilidad son dos decisiones distintas: qué es el torneo y quién lo ve. */}
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="field">
          <span className="label">Estado</span>
          {/* Los cinco estados se ven, pero sólo se puede elegir un paso del ciclo de vida. La base
              rechaza el resto: la pantalla no ofrece lo que el servidor va a negar. */}
          <select
            className="field-input"
            value={tournament.status}
            onChange={(event) => status.mutate(event.target.value as TournamentDetail['status'])}
            disabled={status.isPending}
          >
            {(
              ['draft', 'published', 'in_progress', 'finished', 'cancelled'] as const
            ).map((value) => (
              <option
                key={value}
                value={value}
                disabled={!canTransition(tournament.status, value)}
              >
                {statusLabel(value)}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center justify-between gap-3 sm:pt-6">
          <span
            className="flex items-center gap-2 text-sm text-frost"
            title={visibilityHint(tournament.status, tournament.is_public)}
          >
            {tournament.is_public ? (
              <Globe aria-hidden className="icon text-emerald" size={16} />
            ) : (
              <EyeOff aria-hidden className="icon text-frost-dim" size={16} />
            )}
            {visibilityWord(tournament.status, tournament.is_public)}
          </span>
          <button
            type="button"
            className="control-quiet text-sm"
            aria-pressed={tournament.is_public}
            onClick={() => visibility.mutate(!tournament.is_public)}
            disabled={visibility.isPending}
          >
            {tournament.is_public ? 'Hacer privado' : 'Hacer público'}
          </button>
        </label>
      </div>

      <hr className="rule" />

      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-2">
          <span className="label">Inscripción</span>
          <div className="segmented" role="group" aria-label="Inscripción">
            <button
              type="button"
              className="segmented-item px-3 text-sm normal-case tracking-normal"
              aria-pressed={registrationOpen}
              onClick={() => saveRegistration({ open: true })}
              disabled={settings.isPending}
            >
              Abierta
            </button>
            <button
              type="button"
              className="segmented-item px-3 text-sm normal-case tracking-normal"
              aria-pressed={!registrationOpen}
              onClick={() => saveRegistration({ open: false })}
              disabled={settings.isPending}
            >
              Cerrada
            </button>
          </div>
        </div>

        <label className="field w-full max-w-[16rem]">
          <span className="label">Cierra el</span>
          <input
            type="date"
            className="field-input"
            value={closesOn}
            onChange={(event) => saveRegistration({ closesOn: event.target.value })}
            disabled={settings.isPending}
          />
        </label>
      </div>

      <ActionFeedback feedback={notice.feedback} onDismiss={notice.clear} />
    </section>
  )
}

/** Quién arma los equipos del torneo. Vive en Fixture, junto con lo que define la competencia. */
export function TournamentTeamMode({ tournament }: { tournament: TournamentDetail }) {
  const notice = useFeedback()
  const invalidateAll = useTournamentInvalidation(tournament.id)

  const save = useMutation({
    mutationFn: (mode: TeamMode) =>
      updateTournamentSettings({
        id: tournament.id,
        teamMode: mode,
        registrationOpen: tournament.registration_open,
        registrationClosesOn: tournament.registration_closes_on ?? '',
      }),
    onSuccess: () => {
      invalidateAll()
      notice.announce({ tone: 'success', message: 'Guardamos quién arma los equipos.' })
    },
    onError: () => notice.announce({ tone: 'error', message: 'No pudimos guardarlo.' }),
  })

  return (
    <section aria-label="Equipos del torneo" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <span className="label">Equipos</span>
        <div className="segmented" role="group" aria-label="Quién crea los equipos">
          <button
            type="button"
            className="segmented-item px-3 text-sm normal-case tracking-normal"
            aria-pressed={tournament.team_mode === 'organizer'}
            onClick={() => save.mutate('organizer')}
            disabled={save.isPending}
          >
            Los armo yo
          </button>
          <button
            type="button"
            className="segmented-item px-3 text-sm normal-case tracking-normal"
            aria-pressed={tournament.team_mode === 'delegate'}
            onClick={() => save.mutate('delegate')}
            disabled={save.isPending}
          >
            Se anotan solos
          </button>
        </div>
      </div>

      <ActionFeedback feedback={notice.feedback} onDismiss={notice.clear} />
    </section>
  )
}

/** Días de juego: la ventana horaria de cada fecha del torneo. */
export function TournamentSchedule({ tournament }: { tournament: TournamentDetail }) {
  const notice = useFeedback()
  const queryClient = useQueryClient()
  const invalidateAll = useTournamentInvalidation(tournament.id)
  const saved = useQuery(tournamentDaysQuery(tournament.id))
  const savedCourts = useQuery(tournamentCourtsQuery(tournament.id))
  const [draft, setDraft] = useState<Record<string, { startsAt: string; endsAt: string }>>({})

  // Canchas: se editan como lista de nombres. Mientras no se toquen, manda lo guardado.
  const [courtsDraft, setCourtsDraft] = useState<string[] | null>(null)
  const courts = courtsDraft ?? activeCourtNames(savedCourts.data ?? [])

  const days = tournamentDays(tournament.starts_on, tournament.ends_on, saved.data ?? [])
  const [datesDraft, setDatesDraft] = useState({
    startsOn: tournament.starts_on ?? '',
    endsOn: tournament.ends_on ?? '',
  })
  // Hueco de cada partido: dos períodos, entretiempo y el margen administrativo entre partidos.
  const slotMinutes =
    2 * tournament.period_minutes +
    tournament.intermission_minutes +
    tournament.slot_buffer_minutes

  // Las fechas del torneo se editan acá: sin ellas no hay días que repartir.
  const dates = useMutation({
    mutationFn: (next: { startsOn: string; endsOn: string }) =>
      updateTournament(tournament.id, {
        name: tournament.name,
        category: tournament.category,
        format: tournament.format,
        venue: tournament.venue ?? '',
        startsOn: next.startsOn,
        endsOn: next.endsOn,
        timeZone: tournament.time_zone,
      }),
    onSuccess: () => {
      invalidateAll()
      void queryClient.invalidateQueries({ queryKey: ['panel', 'tournament-days', tournament.id] })
      notice.announce({ tone: 'success', message: 'Guardamos las fechas.' })
    },
    onError: () => notice.announce({ tone: 'error', message: 'No pudimos guardar las fechas.' }),
  })

  const save = useMutation({
    mutationFn: async () => {
      await saveTournamentDays(
        tournament.id,
        days.map((day) => ({
          day: day.day,
          startsAt: draft[day.day]?.startsAt ?? day.startsAt,
          endsAt: draft[day.day]?.endsAt ?? day.endsAt,
        })),
      )
      // Las canchas van al final: la última programación es la que reparte en la grilla completa.
      return saveTournamentCourts(tournament.id, courts)
    },
    onSuccess: (count) => {
      void queryClient.invalidateQueries({ queryKey: ['panel', 'matches', tournament.id] })
      void queryClient.invalidateQueries({ queryKey: ['panel', 'tournament-days', tournament.id] })
      void queryClient.invalidateQueries({ queryKey: ['panel', 'tournament-courts', tournament.id] })
      setCourtsDraft(null)
      notice.announce({
        tone: 'success',
        message:
          count === 0
            ? 'Guardamos los días, pero no entró ningún partido.'
            : `${count} ${count === 1 ? 'partido programado' : 'partidos programados'}.`,
      })
    },
    onError: () => notice.announce({ tone: 'error', message: 'No pudimos programar los partidos.' }),
  })

  const datesBlock = (
    <div className="grid gap-4 sm:grid-cols-2">
      <label className="field">
        <span className="label">Fecha de inicio</span>
        <input
          type="date"
          className="field-input"
          value={datesDraft.startsOn}
          onChange={(event) => setDatesDraft({ ...datesDraft, startsOn: event.target.value })}
          onBlur={() => {
            if (
              datesDraft.startsOn !== (tournament.starts_on ?? '') &&
              datesDraft.startsOn !== '' &&
              datesDraft.endsOn >= datesDraft.startsOn
            ) {
              dates.mutate(datesDraft)
            }
          }}
          disabled={dates.isPending}
        />
      </label>
      <label className="field">
        <span className="label">Fecha de fin</span>
        <input
          type="date"
          className="field-input"
          value={datesDraft.endsOn}
          min={datesDraft.startsOn || undefined}
          onChange={(event) => setDatesDraft({ ...datesDraft, endsOn: event.target.value })}
          onBlur={() => {
            if (
              datesDraft.endsOn !== (tournament.ends_on ?? '') &&
              datesDraft.startsOn !== ''
            ) {
              dates.mutate(datesDraft)
            }
          }}
          disabled={dates.isPending}
        />
      </label>
    </div>
  )

  // Canchas: nombres libres, en orden de grilla. Sin canchas, todo va a la misma fila de horarios.
  const courtsBlock = (
    <div className="flex flex-col gap-2">
      <span className="label">Canchas</span>
      <div className="flex flex-wrap items-end gap-2">
        {courts.map((name, index) => (
          <span key={index} className="flex items-end gap-1">
            <input
              className="field-input w-36"
              value={name}
              aria-label={`Cancha ${index + 1}`}
              placeholder="Piscina 1"
              maxLength={60}
              onChange={(event) => {
                const next = [...courts]
                next[index] = event.target.value
                setCourtsDraft(next)
              }}
            />
            <button
              type="button"
              className="control px-2"
              data-tone="danger"
              aria-label={`Quitar ${name.trim() === '' ? `la cancha ${index + 1}` : name}`}
              onClick={() => setCourtsDraft(courts.filter((_, position) => position !== index))}
            >
              <X aria-hidden className="icon" size={14} />
            </button>
          </span>
        ))}
        <button
          type="button"
          className="control"
          onClick={() => setCourtsDraft([...courts, `Cancha ${courts.length + 1}`])}
        >
          <Plus aria-hidden className="icon" size={14} />
          Cancha
        </button>
      </div>
    </div>
  )

  if (days.length === 0) {
    return (
      <section aria-label="Calendario" className="flex flex-col gap-3">
        <p className="flex items-center gap-2 text-sm text-frost">
          <CalendarClock aria-hidden className="icon text-frost-dim" size={16} />
          El torneo todavía no tiene fechas.
        </p>
        {datesBlock}
        <ActionFeedback feedback={notice.feedback} onDismiss={notice.clear} />
      </section>
    )
  }

  return (
    <section aria-label="Días de juego" className="flex flex-col gap-3">
      <p className="flex items-center gap-2 text-sm text-frost">
        <CalendarClock aria-hidden className="icon text-frost-dim" size={16} />
        {courts.length > 1
          ? `Horario de cada día. Los partidos se reparten entre ${courts.length} canchas: ${slotMinutes} min cada uno.`
          : `Horario de cada día. Los partidos se reparten solos: ${slotMinutes} min cada uno.`}
      </p>
      {courtsBlock}
      {datesBlock}
      <ul className="flex flex-col gap-2">
        {days.map((day) => {
          const startsAt = draft[day.day]?.startsAt ?? day.startsAt
          const endsAt = draft[day.day]?.endsAt ?? day.endsAt
          const slots = slotsPerDay(startsAt, endsAt, slotMinutes) * Math.max(1, courts.length)
          return (
            <li key={day.day} className="flex flex-wrap items-end gap-3">
              <span className="min-w-28 text-sm text-frost">
                {new Date(`${day.day}T00:00:00`).toLocaleDateString('es', {
                  weekday: 'short',
                  day: '2-digit',
                  month: 'short',
                })}
              </span>
              <label className="field">
                <span className="label">Desde</span>
                <input
                  type="time"
                  className="field-input"
                  value={startsAt}
                  onChange={(event) =>
                    setDraft((current) => ({
                      ...current,
                      [day.day]: { startsAt: event.target.value, endsAt },
                    }))
                  }
                />
              </label>
              <label className="field">
                <span className="label">Hasta</span>
                <input
                  type="time"
                  className="field-input"
                  value={endsAt}
                  onChange={(event) =>
                    setDraft((current) => ({
                      ...current,
                      [day.day]: { startsAt, endsAt: event.target.value },
                    }))
                  }
                />
              </label>
              <span className="text-xs uppercase tracking-[0.12em] text-frost-dim">
                {slots} {slots === 1 ? 'partido' : 'partidos'}
              </span>
            </li>
          )
        })}
      </ul>
      <div>
        <button
          type="button"
          className="control"
          onClick={() => save.mutate()}
          disabled={save.isPending}
        >
          {save.isPending ? 'Programando…' : 'Guardar y programar'}
        </button>
      </div>
      <ActionFeedback feedback={notice.feedback} onDismiss={notice.clear} />
    </section>
  )
}

/**
 * Cómo se ordena la tabla: puntaje y criterios de desempate, en orden de prioridad.
 *
 * El reglamento CMAS codificado regula el juego, no la clasificación: el puntaje es del torneo y el
 * orden de desempate también (`docs/SCOPE-V1.md` §3). Se guarda solo, como los tiempos.
 */
export function TournamentStandingsRules({ tournament }: { tournament: TournamentDetail }) {
  const notice = useFeedback()
  const invalidateAll = useTournamentInvalidation(tournament.id)
  const [order, setOrder] = useState<StandingCriterion[]>(() =>
    parseStandingsOrder(tournament.standings_order),
  )

  const save = useMutation({
    mutationFn: (next: { points?: StandingPoints; order?: StandingCriterion[] }) =>
      saveStandingsRules({
        tournamentId: tournament.id,
        points: next.points ?? standingsPoints(tournament),
        order: next.order ?? order,
      }),
    onSuccess: () => {
      invalidateAll()
      notice.announce({ tone: 'success', message: 'Guardamos las reglas de la tabla.' })
    },
    onError: () =>
      notice.announce({ tone: 'error', message: 'No pudimos guardar las reglas de la tabla.' }),
  })

  function move(index: number, delta: number) {
    const target = index + delta
    if (target < 0 || target >= order.length) return
    const next = [...order]
    const [moved] = next.splice(index, 1)
    if (!moved) return
    next.splice(target, 0, moved)
    setOrder(next)
    save.mutate({ order: next })
  }

  const label = (key: StandingCriterion) =>
    STANDING_CRITERIA.find((criterion) => criterion.key === key)?.label ?? key

  return (
    <section aria-label="Reglas de la tabla" className="flex flex-col gap-4">
      <p className="flex items-center gap-2 text-sm text-frost">
        <ListTree aria-hidden className="icon text-frost-dim" size={16} />
        Cómo se ordena la tabla. El reglamento no fija el puntaje: lo pone el torneo.
      </p>

      <div className="grid gap-4 sm:grid-cols-3">
        {(
          [
            { key: 'win', label: 'Puntos por victoria' },
            { key: 'draw', label: 'Puntos por empate' },
            { key: 'loss', label: 'Puntos por derrota' },
          ] as const
        ).map((field) => (
          <label key={field.key} className="field">
            <span className="label">{field.label}</span>
            <input
              type="number"
              min={0}
              max={10}
              className="field-input"
              defaultValue={standingsPoints(tournament)[field.key]}
              onBlur={(event) => {
                const value = Number(event.target.value)
                const current = standingsPoints(tournament)
                if (Number.isFinite(value) && value >= 0 && value <= 10 && value !== current[field.key]) {
                  save.mutate({ points: { ...current, [field.key]: value } })
                }
              }}
              disabled={save.isPending}
            />
          </label>
        ))}
      </div>

      <div className="flex flex-col gap-2">
        <span className="label">Desempate, en orden</span>
        <ol className="flex flex-col">
          {order.map((key, index) => (
            <li
              key={key}
              className="flex items-center justify-between gap-3 border-b border-emerald/10 py-1.5 last:border-b-0"
            >
              <span className="flex min-w-0 items-baseline gap-2 text-sm text-frost">
                <span className="tabular-nums text-frost-dim">{index + 1}</span>
                <span className="truncate">{label(key)}</span>
              </span>
              <span className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  className="control px-2"
                  aria-label={`Subir ${label(key)}`}
                  onClick={() => move(index, -1)}
                  disabled={index === 0 || save.isPending}
                >
                  <ChevronUp aria-hidden className="icon" size={14} />
                </button>
                <button
                  type="button"
                  className="control px-2"
                  aria-label={`Bajar ${label(key)}`}
                  onClick={() => move(index, 1)}
                  disabled={index === order.length - 1 || save.isPending}
                >
                  <ChevronDown aria-hidden className="icon" size={14} />
                </button>
              </span>
            </li>
          ))}
        </ol>
      </div>

      <ActionFeedback feedback={notice.feedback} onDismiss={notice.clear} />
    </section>
  )
}

/** Los dos links de invitación, con su estado y sus acciones. */
export function TournamentInvites({ tournament }: { tournament: TournamentDetail }) {
  const notice = useFeedback()
  const invalidateAll = useTournamentInvalidation(tournament.id)
  const [copied, setCopied] = useState<string | null>(null)
  const invites = useQuery(invitesQuery(tournament.id))

  const invite = useMutation({
    mutationFn: (kind: InviteKind) => createInvite({ tournamentId: tournament.id, kind }),
    onSuccess: () => {
      invalidateAll()
      notice.announce({ tone: 'success', message: 'Link creado.' })
    },
    onError: () => notice.announce({ tone: 'error', message: 'No pudimos crear el link.' }),
  })

  const revoke = useMutation({
    mutationFn: revokeInvite,
    onSuccess: () => {
      invalidateAll()
      notice.announce({ tone: 'success', message: 'Link revocado.' })
    },
    onError: () => notice.announce({ tone: 'error', message: 'No pudimos revocar el link.' }),
  })

  async function copy(token: string) {
    try {
      await navigator.clipboard.writeText(inviteUrl(token))
      setCopied(token)
      window.setTimeout(() => setCopied(null), 1600)
    } catch {
      notice.announce({ tone: 'error', message: 'No pudimos copiar el link.' })
    }
  }

  const staffInvite = invites.data?.find((row) => row.kind === 'staff')
  const registrationInvite = invites.data?.find((row) => row.kind === 'registration')

  return (
    <section aria-label="Links de invitación" className="flex flex-col gap-4">
      <InviteRow
        label="Link de staff"
        kind="staff"
        token={staffInvite?.token ?? null}
        copied={copied === staffInvite?.token}
        busy={invite.isPending || revoke.isPending}
        onCreate={() => invite.mutate('staff')}
        onCopy={() => staffInvite && void copy(staffInvite.token)}
        onRevoke={() => staffInvite && revoke.mutate(staffInvite.id)}
      />
      <InviteRow
        label="Link de inscripción"
        kind="registration"
        token={registrationInvite?.token ?? null}
        copied={copied === registrationInvite?.token}
        busy={invite.isPending || revoke.isPending}
        onCreate={() => invite.mutate('registration')}
        onCopy={() => registrationInvite && void copy(registrationInvite.token)}
        onRevoke={() => registrationInvite && revoke.mutate(registrationInvite.id)}
      />
      <ActionFeedback feedback={notice.feedback} onDismiss={notice.clear} />
    </section>
  )
}

/** Formato del torneo: define cómo se arma el cuadro. Va primero en la sección Fixture. */
export function TournamentFormat({ tournament }: { tournament: TournamentDetail }) {
  const notice = useFeedback()
  const invalidateAll = useTournamentInvalidation(tournament.id)

  const changeFormat = useMutation({
    mutationFn: (format: string) =>
      updateTournament(tournament.id, {
        name: tournament.name,
        category: tournament.category,
        format: format as TournamentDetail['format'],
        startsOn: tournament.starts_on ?? '',
        endsOn: tournament.ends_on ?? '',
        venue: tournament.venue ?? '',
        timeZone: tournament.time_zone,
      }),
    onSuccess: () => {
      invalidateAll()
      notice.announce({ tone: 'success', message: 'Guardamos el formato.' })
    },
    onError: (failure) =>
      notice.announce({ tone: 'error', message: formatChangeErrorMessage(failure) }),
  })

  return (
    <section aria-label="Formato del torneo" className="flex flex-col gap-3">
      <label className="field max-w-sm">
        <span className="label">Formato</span>
        <select
          className="field-input"
          value={tournament.format}
          onChange={(event) => changeFormat.mutate(event.target.value)}
          disabled={changeFormat.isPending}
        >
          {formatOptions.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
      <ActionFeedback feedback={notice.feedback} onDismiss={notice.clear} />
    </section>
  )
}

/**
 * El formato no se cambia a ciegas: entrar o salir del personalizado exige un cuadro vacío, y la
 * base lo rechaza con un motivo que hay que decir, no tapar con un «no pudimos».
 */
function formatChangeErrorMessage(failure: unknown): string {
  const code = (failure as { code?: string })?.code
  if (code === 'KR048') {
    return 'Para pasar a un formato automático, primero borrá los cruces personalizados.'
  }
  if (code === 'KR049') {
    return 'No pudimos convertir el cuadro: hay un cruce sin equipos con resultados o reloj.'
  }
  if (code === 'KR013') return 'Solo quien administra el torneo puede cambiar el formato.'
  return 'No pudimos guardar el formato.'
}

/** Fixture: cuántos cruces hay y el botón para armarlo o rehacerlo. */
export function TournamentFixtureGeneration({ tournament }: { tournament: TournamentDetail }) {
  const notice = useFeedback()
  const matches = useQuery(matchesQuery(tournament.id))
  const queryClient = useQueryClient()

  const fixture = useMutation({
    mutationFn: (replace: boolean) => generateFixture(tournament.id, replace),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['panel', 'matches', tournament.id] })
      notice.announce({ tone: 'success', message: 'Fixture generado.' })
    },
    onError: (failure) =>
      notice.announce({ tone: 'error', message: fixtureErrorMessage(failure) }),
  })

  return (
    <section aria-label="Fixture" className="flex flex-col gap-4">
      <p className="flex items-center gap-2 text-sm text-frost">
        <ListTree aria-hidden className="icon text-frost-dim" size={16} />
        {matches.data ? `${matches.data.length} partidos` : 'Sin fixture generado'}
      </p>
      {tournament.format === 'custom' ? (
        // Sin botón: en este formato no hay algoritmo que dibuje el cuadro, y ofrecer uno que va a
        // fallar es peor que decir dónde se arma.
        <p className="text-sm text-frost-dim">
          En formato personalizado el cuadro se arma a mano desde la pestaña Fixture.
        </p>
      ) : (
        <>
          <p className="text-sm text-frost-dim">
            Se arma con los equipos cargados, según el formato del torneo. Regenerarlo reemplaza el
            cuadro; con resultados cargados ya no se puede.
          </p>
          <button
            type="button"
            className="control self-start"
            onClick={() => fixture.mutate(Boolean(matches.data?.length))}
            disabled={fixture.isPending || matches.isPending}
          >
            {fixture.isPending
              ? 'Generando…'
              : matches.data?.length
                ? 'Regenerar fixture'
                : 'Generar fixture'}
          </button>
        </>
      )}

      <ActionFeedback feedback={notice.feedback} onDismiss={notice.clear} />
    </section>
  )
}

function InviteRow({
  label,
  kind,
  token,
  copied,
  busy,
  onCreate,
  onCopy,
  onRevoke,
}: {
  label: string
  kind: InviteKind
  token: string | null
  copied: boolean
  busy: boolean
  onCreate: () => void
  onCopy: () => void
  onRevoke: () => void
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="flex items-center gap-2 text-sm text-frost">
        <Link2 aria-hidden className="icon text-frost-dim" size={16} />
        {label}
        {token ? <span className="text-frost-dim">activo</span> : null}
      </p>
      <div className="flex items-center gap-2">
        {token ? (
          <>
            <button
              type="button"
              className="icon-action"
              aria-label={`Copiar ${label}`}
              title="Copiar link"
              onClick={onCopy}
            >
              {copied ? (
                <Check aria-hidden className="icon text-emerald" size={16} />
              ) : (
                <Copy aria-hidden className="icon" size={16} />
              )}
            </button>
            <button
              type="button"
              className="icon-action"
              aria-label={`Revocar ${label}`}
              title="Revocar link"
              onClick={onRevoke}
              disabled={busy}
            >
              <Trash2 aria-hidden className="icon" size={16} />
            </button>
          </>
        ) : (
          <button type="button" className="control" onClick={onCreate} disabled={busy}>
            {busy ? 'Creando…' : `Crear ${kind === 'staff' ? 'link de staff' : 'link de inscripción'}`}
          </button>
        )}
      </div>
    </div>
  )
}
