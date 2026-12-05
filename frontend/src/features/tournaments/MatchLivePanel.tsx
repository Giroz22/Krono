import { useEffect, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Hourglass, Pause, Play, Plus, ShieldAlert, Square, Undo2, WifiOff, X } from 'lucide-react'
import { ActionFeedback, useFeedback } from '@/components/ActionFeedback'
import { Dialog } from '@/components/Dialog'
import {
  annulMatchEvent,
  clockLabel,
  liveErrorMessage,
  matchClockQuery,
  matchEventsQuery,
  pauseMatch,
  recordMatchEvent,
  endRefereeTimeout,
  recordRefereeTimeout,
  expulsionRemainingMs,
  finishMatch,
  liveElapsedMs,
  livePeriodMs,
  liveTotalMs,
  recordTimeout,
  remainingTimeouts,
  startMatch,
  type MatchEvent,
} from './liveMatch'
import { offensesQuery } from './liveMatch'
import { useClockBoundary, useMatchRealtime } from './liveRealtime'
import { PollingNote } from './PollingNote'
import {
  isOfflineError,
  newEventId,
  useOfflineEvents,
  type QueuedEvent,
} from './offlineQueue'
import { useOnline } from '@/lib/useOnline'
import { CapColorSwatch } from './capColor'
import { matchStatus, matchStatusLabel, startHint } from './matchStatus'
import { playersQuery } from './players'
import type { MatchOverview } from './overview'
import type { Team } from './teams'

/** Lo que manda la mesa al registrar una jugada (los campos de la cola son opcionales). */
type RecordEventInput = Parameters<typeof recordMatchEvent>[0]

/** Lo que `EventRow` necesita de un evento: sirve igual para los que están en la base y los guardados. */
type LiveEvent = Pick<
  MatchEvent,
  | 'id'
  | 'kind'
  | 'clock_ms'
  | 'player_id'
  | 'team_id'
  | 'offense_code'
  | 'note'
  | 'is_penalty'
  | 'is_expulsion'
  | 'duration_minutes'
  | 'duration_seconds'
  | 'annulled_at'
>

/**
 * Ventana del partido en vivo.
 *
 * Arriba el reloj —lo calcula el servidor—, el período y el marcador; abajo los dos equipos en
 * columnas con sus eventos, y la mesa suma goles, penales y expulsiones. Un evento no se edita: se
 * anula con motivo y queda el rastro.
 *
 * El partido **terminado** no cierra la pantalla: el reloj no se reabre, pero la mesa sigue
 * agregando lo que faltó anotar declarando período y minuto —una corrección posterior, no un
 * evento en vivo—. Por eso el `+` de cada equipo sigue ahí después del cierre y el diálogo pide el
 * **momento** de la jugada; el servidor lo acota al tiempo jugado y recalcula el marcador sellado.
 *
 * La operación en vivo se reabrió como decisión de producto (`docs/SCOPE-V1.md` §4.0).
 */
export function MatchLivePanel({
  match,
  home,
  away,
  canScore,
  teams: _teams,
  timeoutsPerPeriod,
  timeoutSeconds,
}: {
  match: MatchOverview
  home: Team | null
  away: Team | null
  canScore: boolean
  /** Equipos del partido; el resto de las acciones se busca por jugador del equipo. */
  teams: Team[]
  /** Cuántos tiempos muertos puede pedir cada equipo por período (config del torneo). */
  timeoutsPerPeriod: number
  timeoutSeconds: number
}) {
  const queryClient = useQueryClient()
  const notice = useFeedback()
  const clock = useQuery(matchClockQuery(match.id))
  const events = useQuery(matchEventsQuery(match.id))
  const players = useQuery(playersQuery(match.tournament_id))
  const realtime = useMatchRealtime(match.id, match.tournament_id)
  // El cupo de tiempos muertos de este equipo en este período (14.2.6).

  const [actionTeam, setActionTeam] = useState<Team | null>(null)
  /** El cierre anticipado se confirma en la misma fila: un toque de más sellaría el marcador. */
  const [confirmingFinish, setConfirmingFinish] = useState(false)
  const finishRef = useRef<HTMLButtonElement>(null)
  const confirmFinishRef = useRef<HTMLButtonElement>(null)
  const wasConfirming = useRef(false)
  const online = useOnline()
  /**
   * Jugadas entregadas en esta sesión. Siguen contando en el marcador hasta que la lista del
   * servidor las trae: si se quitaran antes, el gol parpadearía al sincronizar.
   */
  const [delivered, setDelivered] = useState<QueuedEvent[]>([])

  /**
   * Lo que cambia al agregar o anular una jugada. Una corrección post-partido mueve el marcador
   * sellado, así que además del panel de mesa hay que refrescar la ficha y lo que deriva de los
   * goles: la tabla, los equipos y los deportistas del torneo.
   */
  function invalidate() {
    void queryClient.invalidateQueries({ queryKey: matchClockQuery(match.id).queryKey })
    void queryClient.invalidateQueries({ queryKey: matchEventsQuery(match.id).queryKey })
    void queryClient.invalidateQueries({ queryKey: ['panel', 'matches', match.tournament_id] })
    void queryClient.invalidateQueries({
      queryKey: ['panel', 'match-overview', match.tournament_id],
    })
    void queryClient.invalidateQueries({ queryKey: ['panel', 'standings', match.tournament_id] })
    void queryClient.invalidateQueries({ queryKey: ['panel', 'team-stats', match.tournament_id] })
    void queryClient.invalidateQueries({ queryKey: ['panel', 'player-stats', match.tournament_id] })
  }

  function controlMutation(run: (id: string) => Promise<void>) {
    return useMutation({
      mutationFn: () => run(match.id),
      onSuccess: invalidate,
      onError: (failure) =>
        notice.announce({ tone: 'error', message: liveErrorMessage(failure) }),
    })
  }

  const queued = useOfflineEvents(
    match.id,
    async (event) => {
      await recordMatchEvent({
        ...event.input,
        matchId: event.matchId,
        eventId: event.id,
        clockMs: event.clockMs,
        period: event.period,
      })
    },
    (event) => {
      setDelivered((current) => [...current, event])
      invalidate()
    },
  )

  const start = controlMutation(startMatch)
  const pause = controlMutation(pauseMatch)

  /**
   * Cerrar el partido antes del tiempo reglamentario: se corta por lluvia, se abandona, el árbitro
   * decide. El servidor liquida el reloj y sella el marcador con lo que haya; el panel se entera por
   * el `invalidate` y pasa solo a «Terminado».
   */
  const finish = useMutation({
    mutationFn: () => finishMatch(match.id),
    onSuccess: () => {
      setConfirmingFinish(false)
      invalidate()
      notice.announce({ tone: 'success', message: 'Partido terminado.' })
    },
    onError: (failure) => notice.announce({ tone: 'error', message: liveErrorMessage(failure) }),
  })

  const addEvent = useMutation({
    /**
     * `networkMode: 'always'`: por defecto React Query **pausa** las mutaciones cuando el navegador
     * dice que no hay red y las reanuda después. Eso esconde la jugada: la mesa no ve nada, la cola
     * queda vacía y si se cierra la pestaña se pierde. Acá la jugada tiene que intentarse y fallar
     * para poder guardarse.
     */
    networkMode: 'always',
    mutationFn: async (input: RecordEventInput) => {
      // Sin red no se intenta: la jugada va derecho a la cola del navegador y se envía sola.
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        throw new Error('offline')
      }
      await recordMatchEvent(input)
    },
    onSuccess: () => {
      invalidate()
      notice.announce({ tone: 'success', message: 'Evento registrado.' })
    },
    onError: (failure, input) => {
      if (!isOfflineError(failure)) {
        notice.announce({ tone: 'error', message: liveErrorMessage(failure) })
        return
      }

      queued.enqueue({
        id: newEventId(),
        matchId: match.id,
        tournamentId: match.tournament_id,
        input: {
          kind: input.kind,
          teamId: input.teamId,
          playerId: input.playerId,
          durationMinutes: input.durationMinutes,
          note: input.note,
          isPenalty: input.isPenalty,
          offenseCode: input.offenseCode,
          isExpulsion: input.isExpulsion,
          expulsionMinutes: input.expulsionMinutes,
        },
        // La hora que la mesa vio. Si la jugada venía con un momento elegido a mano —una
        // corrección sobre un partido ya cerrado— se conserva ese minuto y no se reescribe con el
        // reloj de ahora, que en un partido terminado no es una hora de juego.
        clockMs: input.clockMs ?? liveElapsedMs(clock.data, clock.dataUpdatedAt, Date.now()),
        period: input.period ?? clock.data?.period ?? match.period ?? 1,
      })
      notice.announce({
        tone: 'info',
        message: 'Sin conexión: la jugada quedó guardada en este dispositivo y se envía sola.',
      })
    },
  })

  const timeout = useMutation({
    mutationFn: (teamId: string) => recordTimeout(match.id, teamId),
    onSuccess: () => {
      invalidate()
      notice.announce({ tone: 'info', message: 'Tiempo muerto.' })
    },
    onError: (failure) => notice.announce({ tone: 'error', message: liveErrorMessage(failure) }),
  })

  const refereeTimeout = useMutation({
    mutationFn: () => recordRefereeTimeout(match.id),
    onSuccess: () => {
      invalidate()
      notice.announce({ tone: 'info', message: 'Tiempo de jueces en curso.' })
    },
    onError: (failure) => notice.announce({ tone: 'error', message: liveErrorMessage(failure) }),
  })

  const refereeTimeoutEnd = useMutation({
    mutationFn: () => endRefereeTimeout(match.id),
    onSuccess: () => {
      invalidate()
      notice.announce({ tone: 'success', message: 'Terminó el tiempo de jueces.' })
      // Cerrada la consulta, el partido sigue solo: nadie tiene que apretar Reanudar.
      if (canScore) start.mutate()
    },
    onError: (failure) => notice.announce({ tone: 'error', message: liveErrorMessage(failure) }),
  })

  const annul = useMutation({
    mutationFn: (eventId: string) => annulMatchEvent(eventId, 'anulado desde la mesa'),
    onSuccess: () => {
      invalidate()
      notice.announce({ tone: 'success', message: 'Evento anulado.' })
    },
    onError: (failure) => notice.announce({ tone: 'error', message: liveErrorMessage(failure) }),
  })

  // Tiempo de jueces: cronómetro que sube desde cero, sin tope, hasta que la mesa lo termina.
  const refereeStartedAt = clock.data?.referee_timeout_started_at
    ? Date.parse(clock.data.referee_timeout_started_at)
    : null
  const intermissionEndsAt = clock.data?.intermission_ends_at
    ? Date.parse(clock.data.intermission_ends_at)
    : null
  // Tiempo muerto de un equipo: pausa el partido, así que la mesa ve cuánto falta para reanudar.
  const teamTimeoutTeam =
    clock.data?.timeout_team_id === null || clock.data?.timeout_team_id === undefined
      ? null
      : ([home, away].find((team) => team?.id === clock.data?.timeout_team_id) ?? null)
  const teamTimeoutEndsAt =
    clock.data?.timeout_ends_at && clock.data?.timeout_team_id
      ? Date.parse(clock.data.timeout_ends_at)
      : null

  // Una sola aguja para todas las cuentas de la pantalla: el reloj de juego, las cuentas con hora de
  // fin (entretiempo, tiempo muerto, jueces) y el cronograma, que cambia de tramo cuando llega la
  // hora aunque todavía no esté corriendo nada.
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    setNow(Date.now())
    const timer = setInterval(
      () => setNow(Date.now()),
      clock.data?.clock_state === 'running' ? 250 : 1_000,
    )
    return () => clearInterval(timer)
  }, [clock.data?.clock_state])

  // El paso de confirmación reemplaza al botón que tenía el foco: si el foco no se mueve, cae al
  // principio de la página y la mesa pierde su lugar. Al cancelar, vuelve a donde estaba.
  useEffect(() => {
    if (confirmingFinish) {
      confirmFinishRef.current?.focus()
      wasConfirming.current = true
    } else if (wasConfirming.current) {
      wasConfirming.current = false
      // Después de terminar el partido el botón ya no existe: el aviso es el que da la noticia.
      finishRef.current?.focus()
    }
  }, [confirmingFinish])

  // Reloj interpolado: la última muestra del servidor más lo que pasó desde que llegó. Realtime
  // vuelve a muestrear en cada cambio; el latido cubre lo que se escape.
  const sampledAt = clock.dataUpdatedAt
  useClockBoundary(match.id, clock.data, sampledAt)
  const elapsedMs = liveElapsedMs(clock.data, sampledAt, now)
  const periodMs = livePeriodMs(clock.data, sampledAt, now)
  const totalMs = liveTotalMs(clock.data, sampledAt, now)

  // Reloj del período: cuánto falta para que se termine, según la duración del torneo.
  const periodMinutes = clock.data?.period_minutes ?? 15
  const periodRemaining = Math.max(0, periodMinutes * 60_000 - periodMs)

  const refereeElapsed = refereeStartedAt === null ? 0 : Math.max(0, now - refereeStartedAt)
  const intermissionLeft = intermissionEndsAt === null ? 0 : Math.max(0, intermissionEndsAt - now)
  const teamTimeoutLeft = teamTimeoutEndsAt === null ? 0 : Math.max(0, teamTimeoutEndsAt - now)

  const warned = useRef<string | null>(null)
  const seenClock = useRef(false)

  // El fin de período lo deduce el servidor del tiempo: acá solo suena el aviso, una vez por período.
  // El árbitro puede mandar seguir (rules-cmas 15.3.3) reanudando el reloj a mano.
  const periodEnded =
    clock.data?.clock_state === 'finished' || clock.data?.intermission_ends_at != null

  useEffect(() => {
    if (!clock.data) return
    const key = `${match.id}-${clock.data.period}`

    // La primera muestra no avisa: un partido que ya venía terminado no acaba de terminar.
    if (!seenClock.current) {
      seenClock.current = true
      if (periodEnded) warned.current = key
      return
    }

    if (!periodEnded) return
    if (warned.current === key) return
    warned.current = key

    playPeriodEndSound()
    notice.announce({
      tone: 'info',
      message:
        clock.data?.clock_state === 'finished'
          ? 'Fin del partido.'
          : `Fin del período ${clock.data?.period ?? 1}. Entretiempo.`,
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [periodEnded, match.id, clock.data?.period, clock.data?.clock_state])

  // Expulsados: la falta con expulsión y la expulsión directa, mientras no se anulen. El reloj del
  // partido es el que descuenta, así que se recalcula con el mismo `elapsedMs` interpolado.
  const expulsions = (events.data ?? [])
    .filter(
      (event) =>
        event.annulled_at === null && (event.is_expulsion || event.kind === 'expulsion'),
    )
    .map((event) => {
      const player = (players.data ?? []).find((candidate) => candidate.id === event.player_id)
      return {
        event,
        player,
        left: event.expulsion_minutes === null ? 0 : expulsionRemainingMs(event, elapsedMs),
      }
    })
    // Primero los que todavía están cumpliendo, después los que ya salieron.
    .sort((a, b) => Number(a.left === 0) - Number(b.left === 0) || b.left - a.left)

  const state = clock.data?.clock_state ?? match.clock_state

  // Estado del partido en una línea, arriba y centrado: es lo primero que mira la mesa. Sin empezar
  // no es un estado único: el cronograma dice si está programado, si ya es la hora o si va con
  // atraso, y eso es justo lo que la mesa necesita para decidir si arranca.
  const scheduleStatus = matchStatus({ ...match, clock_state: state }, now)
  const scheduleHint = startHint({ ...match, clock_state: state }, now)
  const statusLabel =
    state === 'finished'
      ? 'Terminado'
      : state === 'idle'
        ? [matchStatusLabel(scheduleStatus), scheduleHint].filter(Boolean).join(' · ')
        : refereeStartedAt !== null
          ? 'Pausado · Tiempo de jueces'
          : intermissionLeft > 0
            ? 'Pausado · Entretiempo'
            : teamTimeoutLeft > 0
              ? 'Pausado · Tiempo muerto'
              : state === 'running'
                ? 'Corriendo'
                : 'Pausado'

  // La cuenta que corre en este momento, con la misma forma que el período y el total: rótulo
  // arriba, tiempo abajo. Los jueces de mesa la leen de lejos.
  const activeClock =
    refereeStartedAt !== null
      ? { label: 'Tiempo de jueces', ms: refereeElapsed, tone: 'text-gold' }
      : intermissionLeft > 0
        ? { label: 'Entretiempo', ms: intermissionLeft, tone: 'text-gold' }
        : teamTimeoutLeft > 0
          ? {
              label: `Tiempo de ${teamTimeoutTeam?.name ?? 'equipo'}`,
              ms: teamTimeoutLeft,
              tone: 'text-emerald',
            }
          : null
  const period = clock.data?.period ?? match.period ?? 0
  const running = state === 'running'
  // Solo se cierra lo que ya empezó: en `idle` no hay nada que terminar (la base lo rechaza con
  // KR073) y en `finished` ya está cerrado.
  const started = running || state === 'paused'

  // Corrección posterior: cerrado el partido, la mesa todavía agrega lo que faltó anotar. El reloj
  // no se reabre; lo que cambia es que la jugada declara cuándo pasó.
  const finished = state === 'finished'
  // Tiempo jugado sellado por el servidor: el último minuto que existió y el techo de la corrección.
  const sealedElapsedMs = clock.data?.elapsed_ms ?? match.elapsed_ms ?? 0

  // Las jugadas guardadas sin conexión cuentan como si estuvieran: la mesa no puede ver un marcador
  // atrasado. Cada una se cuenta una sola vez: cuando la lista del servidor ya la trae, deja de
  // sumarse acá.
  const sentIds = new Set((events.data ?? []).map((event) => event.id))
  const unsent = [...queued.pending, ...delivered].filter((entry) => !sentIds.has(entry.id))
  const goalsOf = (teamId: string | undefined) =>
    (events.data ?? []).filter(
      (event) => event.kind === 'goal' && event.annulled_at === null && event.team_id === teamId,
    ).length +
    unsent.filter((entry) => entry.input.kind === 'goal' && entry.input.teamId === teamId).length

  const homeScore = events.data ? goalsOf(home?.id) : (clock.data?.home_score ?? 0)
  const awayScore = events.data ? goalsOf(away?.id) : (clock.data?.away_score ?? 0)
  const bySide = (team: Team | null) =>
    (events.data ?? []).filter((event) =>
      team ? event.team_id === team.id : event.team_id === null,
    )
  const pendingBySide = (team: Team | null) =>
    unsent.filter((entry) => entry.input.teamId === (team?.id ?? null))

  return (
    <section aria-label="Operación del partido">
      <p className="mb-4 text-center text-xs uppercase tracking-[0.12em] text-frost-dim">
        {statusLabel}
      </p>
      {/* La mesa tiene que saber si su pantalla está al día o yendo por el latido: es la diferencia
          entre ver el partido y ver una foto de hace 15 segundos. */}
      {realtime === 'polling' ? (
        <PollingNote seconds={state === 'running' ? 15 : 30} />
      ) : null}

      {/* Marcador: el nombre del equipo arriba y su goles abajo, en dos columnas simétricas. Cada
          nombre lleva el color de su gorro: el de la izquierda y el de la derecha, no un rótulo que
          haya que cruzar con la columna. */}
      <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-4">
        <p className="flex items-center justify-end gap-0 font-display text-lg font-semibold text-frost">
          <CapColorSwatch side="home" whiteSide={match.white_side} size={12} />
          <span className="truncate">{home?.name ?? 'Local'}</span>
        </p>
        <span />
        <p className="flex items-center font-display text-lg font-semibold text-frost">
          <CapColorSwatch side="away" whiteSide={match.white_side} size={12} />
          <span className="truncate">{away?.name ?? 'Visitante'}</span>
        </p>
        <p className="text-end font-display text-6xl font-bold leading-none tabular-nums text-frost">
          {homeScore}
        </p>
        <span className="font-display text-4xl font-light leading-none text-frost-dim">—</span>
        <p className="font-display text-6xl font-bold leading-none tabular-nums text-frost">
          {awayScore}
        </p>
      </div>

      <div className="mt-4 flex items-start justify-center gap-8">
        <div className="text-center">
          <p className="label text-frost-dim">Período {period > 0 ? period : 1} de 2</p>
          <p
            className="font-display text-3xl font-semibold tabular-nums text-gold"
            aria-label={`Tiempo restante del período: ${clockLabel(periodRemaining)}`}
          >
            {clockLabel(periodRemaining)}
          </p>
        </div>
        <div className="text-center">
          <p className="label text-frost-dim">Total</p>
          <p
            className="font-display text-3xl font-semibold tabular-nums text-frost"
            aria-label={`Duración del partido: ${clockLabel(totalMs)}`}
          >
            {clockLabel(totalMs)}
          </p>
        </div>
        {activeClock ? (
          <div className="text-center" role="status" aria-label={`${activeClock.label}: ${clockLabel(activeClock.ms)}`}>
            <p className="label text-frost-dim">{activeClock.label}</p>
            <p className={`font-display text-3xl font-semibold tabular-nums ${activeClock.tone}`}>
              {clockLabel(activeClock.ms)}
            </p>
          </div>
        ) : null}
      </div>

      {canScore ? (
        <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
          {/* Con el tiempo de jueces en curso el reloj no se reanuda: primero se termina la consulta. */}
          {state === 'idle' ||
          (state === 'paused' && refereeStartedAt === null && intermissionEndsAt === null) ? (
            <button
              type="button"
              className="control"
              onClick={() => start.mutate()}
              disabled={start.isPending || !online}
              title={online ? undefined : 'Sin conexión: el reloj lo lleva el servidor'}
            >
              <Play aria-hidden className="icon" size={14} />
              {state === 'idle' ? 'Iniciar' : 'Reanudar'}
            </button>
          ) : null}
          {running ? (
            <button
              type="button"
              className="control"
              onClick={() => pause.mutate()}
              disabled={pause.isPending || !online}
              title={online ? undefined : 'Sin conexión: el reloj lo lleva el servidor'}
            >
              <Pause aria-hidden className="icon" size={14} />
              Pausar
            </button>
          ) : null}
          {state !== 'finished' && refereeStartedAt === null ? (
            <button
              type="button"
              className="control"
              onClick={() => refereeTimeout.mutate()}
              disabled={refereeTimeout.isPending || !online}
              title={online ? undefined : 'Sin conexión: el reloj lo lleva el servidor'}
            >
              <Hourglass aria-hidden className="icon" size={14} />
              Tiempo de jueces
            </button>
          ) : null}
          {refereeStartedAt !== null ? (
            <button
              type="button"
              className="control"
              onClick={() => refereeTimeoutEnd.mutate()}
              disabled={refereeTimeoutEnd.isPending || !online}
              title={online ? undefined : 'Sin conexión: el reloj lo lleva el servidor'}
            >
              <Hourglass aria-hidden className="icon" size={14} />
              Terminar tiempo de jueces
            </button>
          ) : null}
          {/* Cerrar el partido no se reabre: el gesto es reversible hasta el segundo toque. El tono
              `danger` lo separa en la fila del tiempo de jueces, que solo pausa. */}
          {started ? (
            confirmingFinish ? (
              <span className="flex items-center gap-3">
                <span className="note">¿Terminar el partido?</span>
                <button
                  ref={confirmFinishRef}
                  type="button"
                  className="link-quiet text-sm"
                  style={{ color: 'var(--danger)' }}
                  aria-label="Confirmar y terminar el partido"
                  onClick={() => finish.mutate()}
                  disabled={finish.isPending || !online}
                  aria-busy={finish.isPending}
                >
                  Confirmar
                </button>
                <button
                  type="button"
                  className="link-quiet text-sm"
                  aria-label="No, seguir con el partido"
                  onClick={() => setConfirmingFinish(false)}
                  disabled={finish.isPending}
                >
                  No
                </button>
              </span>
            ) : (
              <button
                ref={finishRef}
                type="button"
                className="control"
                data-tone="danger"
                aria-label="Terminar el partido"
                onClick={() => setConfirmingFinish(true)}
                disabled={finish.isPending || !online}
                title={online ? undefined : 'Sin conexión: el reloj lo lleva el servidor'}
              >
                <Square aria-hidden className="icon" size={14} />
                Terminar
              </button>
            )
          ) : null}
        </div>
      ) : null}

      {!online || queued.pending.length > 0 ? (
        <div
          className="mt-3 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-center text-xs text-gold"
          role="status"
        >
          <span className="flex items-center gap-2">
            <WifiOff aria-hidden className="icon" size={12} />
            {queued.pending.length > 0
              ? `${queued.pending.length} ${
                  queued.pending.length === 1 ? 'jugada guardada' : 'jugadas guardadas'
                } en este dispositivo: se ${queued.pending.length === 1 ? 'envía' : 'envían'} al volver la conexión.`
              : 'Sin conexión: las jugadas se guardan acá; el reloj y los tiempos necesitan el servidor.'}
          </span>
          {queued.pending.length > 0 && online ? (
            <button type="button" className="control-quiet" onClick={() => void queued.flush()}>
              Reintentar ahora
            </button>
          ) : null}
        </div>
      ) : null}

      {queued.failed.length > 0 ? (
        <ul className="mt-2 flex flex-col gap-1" aria-label="Jugadas que no se pudieron guardar">
          {queued.failed.map((entry) => (
            <li key={entry.id} className="flex items-center justify-center gap-2 text-xs text-danger">
              <span>
                No se pudo guardar {entry.input.kind === 'goal' ? 'un gol' : 'una falta'}: {entry.error}
              </span>
              <button
                type="button"
                className="icon-action"
                aria-label="Descartar la jugada que no se pudo guardar"
                title="Descartar"
                onClick={() => queued.dismiss(entry.id)}
              >
                <X aria-hidden className="icon" size={12} />
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {expulsions.length > 0 ? (
        <>
          <hr className="rule my-4" />
          <div role="group" aria-label="Expulsados">
            <p className="label text-frost-dim">Expulsados</p>
            <ul className="mt-2 flex flex-col gap-1">
              {expulsions.map(({ event, player, left }) => (
                <li
                  key={event.id}
                  className="flex items-center justify-between gap-3 text-sm"
                >
                  <span className="flex items-center gap-2">
                    <span className="tabular-nums text-frost-dim">
                      #{player?.cap_number ?? '—'}
                    </span>
                    <span className={left === 0 ? 'text-frost-dim' : 'text-frost'}>
                      {player ? `${player.first_name} ${player.last_name}` : 'Jugador'}
                    </span>
                  </span>
                  <span className="flex items-center gap-3 tabular-nums">
                    <span className="text-frost-dim">
                      {event.expulsion_minutes === null ? 'definitiva' : `${event.expulsion_minutes}′`}
                    </span>
                    <span
                      className={
                        event.expulsion_minutes === null
                          ? 'text-danger'
                          : left === 0
                            ? 'text-frost-dim line-through'
                            : 'font-semibold text-danger'
                      }
                      aria-label={
                        event.expulsion_minutes === null
                          ? 'Expulsión definitiva'
                          : left === 0
                            ? 'Expulsión cumplida'
                            : `Le quedan ${clockLabel(left)}`
                      }
                    >
                      {event.expulsion_minutes === null ? '—' : clockLabel(left)}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </>
      ) : null}

      <hr className="rule my-4" />

      <div className="grid gap-6 sm:grid-cols-2">
        {[home, away].map((team) => (
          <div key={team?.id ?? 'none'}>
            <div className="flex items-center justify-between gap-2">
              <p className="label text-frost-dim">{team?.name ?? 'Equipo'}</p>
              {/* Terminado el partido el `+` sigue: lo que no se anotó a tiempo se agrega como
                  corrección, con su período y su minuto. */}
              {canScore && team ? (
                <button
                  type="button"
                  className="icon-action"
                  aria-label={`Agregar acción de ${team.name}`}
                  title="Agregar acción"
                  onClick={() => setActionTeam(team)}
                >
                  <Plus aria-hidden className="icon" size={16} />
                </button>
              ) : null}
            </div>
            <ul className="mt-2 flex flex-col gap-1">
              {bySide(team).length === 0 && pendingBySide(team).length === 0 ? (
                <li className="text-sm text-frost-dim">Sin eventos.</li>
              ) : (
                <>
                  {bySide(team).map((event) => (
                    <EventRow
                      key={event.id}
                      event={event}
                      playerName={
                        (players.data ?? []).find((player) => player.id === event.player_id)
                          ?.first_name ?? 'Sin jugador'
                      }
                      canScore={canScore && event.annulled_at === null}
                      onAnnul={() => annul.mutate(event.id)}
                    />
                  ))}
                  {pendingBySide(team).map((entry) => (
                    <EventRow
                      key={entry.id}
                      event={queuedAsEvent(entry)}
                      playerName={
                        (players.data ?? []).find((player) => player.id === entry.input.playerId)
                          ?.first_name ?? 'Sin jugador'
                      }
                      canScore={false}
                      onAnnul={() => undefined}
                      pending
                    />
                  ))}
                </>
              )}
            </ul>
          </div>
        ))}
      </div>

      {actionTeam ? (
        <TeamActionDialog
          team={actionTeam}
          players={(players.data ?? []).filter((player) => player.team_id === actionTeam.id)}
          busy={addEvent.isPending || timeout.isPending}
          finished={finished}
          sealedElapsedMs={sealedElapsedMs}
          periodMinutes={periodMinutes}
          finalPeriod={Math.max(1, period)}
          timeoutsLeft={remainingTimeouts(
            events.data ?? [],
            actionTeam.id,
            clock.data?.period ?? 1,
            timeoutsPerPeriod,
          )}
          timeoutSeconds={timeoutSeconds}
          onClose={() => setActionTeam(null)}
          onGoal={(playerId, moment) => {
            addEvent.mutate({
              matchId: match.id,
              kind: 'goal',
              teamId: actionTeam.id,
              playerId,
              durationMinutes: null,
              note: '',
              ...(moment ?? {}),
            })
            setActionTeam(null)
          }}
          onFoul={(input) => {
            addEvent.mutate({
              matchId: match.id,
              kind: 'foul',
              teamId: actionTeam.id,
              playerId: input.playerId,
              durationMinutes: null,
              note: input.note,
              isPenalty: input.isPenalty,
              offenseCode: input.offenseCode,
              isExpulsion: input.isExpulsion,
              expulsionMinutes: input.expulsionMinutes,
              ...(input.moment ?? {}),
            })
            setActionTeam(null)
          }}
          onExpulsion={(playerId, moment) => {
            addEvent.mutate({
              matchId: match.id,
              kind: 'expulsion',
              teamId: actionTeam.id,
              playerId,
              durationMinutes: null,
              note: '',
              ...(moment ?? {}),
            })
            setActionTeam(null)
          }}
          onTimeout={() => {
            timeout.mutate(actionTeam.id)
            setActionTeam(null)
          }}
        />
      ) : null}

      {bySide(null).length > 0 ? (
        <div className="mt-6">
          <p className="label text-frost-dim">Partido</p>
          <ul className="mt-2 flex flex-col gap-1">
            {bySide(null).map((event) => (
              <EventRow
                key={event.id}
                event={event}
                playerName="Sin jugador"
                canScore={canScore && state !== 'finished'}
                onAnnul={() => annul.mutate(event.id)}
              />
            ))}
          </ul>
        </div>
      ) : null}

      <ActionFeedback feedback={notice.feedback} onDismiss={notice.clear} />
    </section>
  )
}

/**
 * Momento de una jugada declarada a mano: el período y el milisegundo de partido en que pasó.
 *
 * Es lo que manda la mesa cuando corrige un partido ya cerrado: el reloj no corre, así que la
 * jugada no se puede sellar con «ahora». El servidor lo acota al tiempo jugado sellado.
 */
type CorrectionMoment = { clockMs: number; period: number }

/** Dentro de qué período y minuto cae un tiempo de partido, en minutos enteros. */
function periodMinuteOf(elapsedMs: number, periodMinutes: number, finalPeriod: number) {
  const periodMs = periodMinutes * 60_000
  if (elapsedMs <= 0) return { period: 1, minute: 0 }
  const period = Math.min(Math.floor(elapsedMs / periodMs) + 1, Math.max(finalPeriod, 1))
  const minute = Math.floor(Math.max(0, elapsedMs - (period - 1) * periodMs) / 60_000)
  return { period, minute: Math.min(minute, periodMinutes) }
}

/**
 * Acción de un equipo: primero qué pasó, después los datos que hacen falta.
 *
 * Un gol no pide nada más. La falta pide jugador, infracción del catálogo, y lo que decidió el
 * árbitro: penal y expulsión. El tiempo muerto informa cuántos le quedan al equipo en el período
 * (`timeouts_per_period`); el tiempo de jueces no se registra acá.
 *
 * Con el partido **terminado** cambia una cosa y solo una: el tiempo muerto no existe después del
 * cierre, y toda jugada declara su **momento** —período y minuto—, porque se está corrigiendo un
 * partido que ya se jugó. Los campos son los mismos: lo agregado se anula igual que en vivo.
 */
function TeamActionDialog({
  team,
  players,
  busy,
  finished,
  sealedElapsedMs,
  periodMinutes,
  finalPeriod,
  timeoutsLeft,
  timeoutSeconds,
  onGoal,
  onFoul,
  onExpulsion,
  onTimeout,
  onClose,
}: {
  team: Team
  players: { id: string; cap_number: number | null; first_name: string }[]
  busy: boolean
  /** El partido ya cerró: la jugada es una corrección con período y minuto declarados. */
  finished: boolean
  /** Tiempo jugado sellado por el servidor: techo de la corrección. */
  sealedElapsedMs: number
  /** Duración reglamentaria de un período, del torneo. */
  periodMinutes: number
  /** Período en que terminó el partido: el último que se puede declarar. */
  finalPeriod: number
  timeoutsLeft: number
  timeoutSeconds: number
  onGoal: (playerId: string | null, moment: CorrectionMoment | null) => void
  onFoul: (input: {
    playerId: string | null
    offenseCode: string | null
    note: string
    isPenalty: boolean
    isExpulsion: boolean
    expulsionMinutes: number | null
    moment: CorrectionMoment | null
  }) => void
  onExpulsion: (playerId: string | null, moment: CorrectionMoment | null) => void
  onTimeout: () => void
  onClose: () => void
}) {
  const offenses = useQuery(offensesQuery())
  const [kind, setKind] = useState<'goal' | 'foul' | 'expulsion' | 'timeout'>('goal')
  const [playerId, setPlayerId] = useState('')
  const [offenseCode, setOffenseCode] = useState('')
  const [note, setNote] = useState('')
  const [isPenalty, setIsPenalty] = useState(false)
  const [isExpulsion, setIsExpulsion] = useState(false)
  const [expulsionMinutes, setExpulsionMinutes] = useState('')

  // El momento arranca en el último minuto jugado: el caso normal es que la jugada que falta sea
  // la última del partido (el gol del cierre que no llegó a anotarse).
  const start = periodMinuteOf(sealedElapsedMs, periodMinutes, finalPeriod)
  const [momentPeriod, setMomentPeriod] = useState(String(start.period))
  const [momentMinute, setMomentMinute] = useState(String(start.minute))

  const periodMs = periodMinutes * 60_000
  const chosenPeriod = Math.min(Math.max(Number(momentPeriod) || 1, 1), Math.max(finalPeriod, 1))
  /** Último minuto declarable: el reglamentario, salvo en el período final, donde manda lo jugado. */
  const minuteCeilingFor = (period: number) =>
    period < finalPeriod
      ? periodMinutes
      : Math.min(
          periodMinutes,
          Math.floor(Math.max(0, sealedElapsedMs - (finalPeriod - 1) * periodMs) / 60_000),
        )
  const chosenMinute = Math.min(
    Math.max(Number(momentMinute) || 0, 0),
    minuteCeilingFor(chosenPeriod),
  )
  const momentMs = Math.min((chosenPeriod - 1) * periodMs + chosenMinute * 60_000, sealedElapsedMs)
  const moment: CorrectionMoment | null = finished
    ? { clockMs: momentMs, period: chosenPeriod }
    : null

  const player = playerId === '' ? null : playerId

  return (
    <Dialog title={`Acción · ${team.name}`} onClose={onClose}>
      <div className="flex flex-col gap-4">
        <div className="segmented flex-wrap" role="group" aria-label="Tipo de acción">
          {[
            { value: 'goal', label: 'Gol' },
            { value: 'foul', label: 'Falta' },
            { value: 'expulsion', label: 'Expulsión' },
            // Después del cierre no hay tiempo muerto que pedir: el reloj ya no corre.
            ...(finished ? [] : [{ value: 'timeout', label: 'Tiempo' }]),
          ].map((option) => (
            <button
              key={option.value}
              type="button"
              className="segmented-item px-3 text-sm normal-case tracking-normal"
              aria-pressed={kind === option.value}
              onClick={() => setKind(option.value as typeof kind)}
            >
              {option.label}
            </button>
          ))}
        </div>

        {kind === 'goal' || kind === 'expulsion' || kind === 'foul' ? (
          <label className="field">
            <span className="label">Jugador</span>
            <select
              className="field-input"
              value={playerId}
              onChange={(event) => setPlayerId(event.target.value)}
            >
              <option value="">Sin jugador</option>
              {players.map((option) => (
                <option key={option.id} value={option.id}>
                  #{option.cap_number ?? '—'} {option.first_name}
                </option>
              ))}
            </select>
          </label>
        ) : null}

        {/* La falta dice cuál de las 24 infracciones es (17.7.1) y qué decidió el árbitro. */}
        {kind === 'foul' ? (
          <label className="field">
            <span className="label">Infracción</span>
            <select
              className="field-input"
              value={offenseCode}
              onChange={(event) => setOffenseCode(event.target.value)}
              required
            >
              <option value="">Elegí la infracción</option>
              {(offenses.data ?? []).map((offense) => (
                <option key={offense.code} value={offense.code}>
                  {offense.code} · {offense.label}
                </option>
              ))}
            </select>
          </label>
        ) : null}

        {/* Si la falta no está en el reglamento, la mesa la describe con sus palabras. */}
        {kind === 'foul' ? (
          <label className="field">
            <span className="label">Descripción</span>
            <input
              type="text"
              className="field-input"
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="Si no está en la lista, describí la falta"
              maxLength={140}
            />
          </label>
        ) : null}

        {kind === 'foul' ? (
          <div className="flex flex-col gap-2">
            <label className="flex items-center gap-2 text-sm text-frost">
              <input
                type="checkbox"
                checked={isPenalty}
                onChange={(event) => setIsPenalty(event.target.checked)}
              />
              El juez dio penal
            </label>
            <label className="flex items-center gap-2 text-sm text-frost">
              <input
                type="checkbox"
                checked={isExpulsion}
                onChange={(event) => setIsExpulsion(event.target.checked)}
              />
              Hubo expulsión
            </label>
            {isExpulsion ? (
              <label className="field max-w-[12rem]">
                <span className="label">Minutos de expulsión</span>
                <input
                  type="number"
                  min={1}
                  max={20}
                  className="field-input"
                  value={expulsionMinutes}
                  onChange={(event) => setExpulsionMinutes(event.target.value)}
                  placeholder="Sin límite"
                />
              </label>
            ) : null}
          </div>
        ) : null}

        {kind === 'expulsion' ? (
          <p className="text-xs text-frost-dim">
            La expulsión es por el resto del partido: no lleva duración en minutos.
          </p>
        ) : null}

        {kind === 'timeout' ? (
          <p className="text-sm text-frost">
            {timeoutsLeft > 0
              ? `Le ${timeoutsLeft === 1 ? 'queda 1 tiempo muerto' : `quedan ${timeoutsLeft} tiempos muertos`} en este período. Se pausa el reloj por ${timeoutSeconds} s.`
              : 'Este equipo ya usó sus tiempos muertos en este período.'}
          </p>
        ) : null}

        {/* Corregir un partido cerrado: el reloj no se reabre, así que la jugada dice **cuándo**
            pasó. El minuto es del período, no del partido: así se dicta en la pileta. */}
        {finished ? (
          <fieldset className="flex flex-col gap-3">
            <legend className="label">Momento</legend>
            <p className="note">Partido terminado: la jugada se agrega como corrección.</p>
            <div className="grid grid-cols-2 gap-3">
              <label className="field">
                <span className="label">Período</span>
                <select
                  className="field-input"
                  value={momentPeriod}
                  aria-describedby="moment-hint"
                  onChange={(event) => {
                    const next = Number(event.target.value)
                    setMomentPeriod(event.target.value)
                    // El minuto elegido puede no existir en el período nuevo: se acota en el acto.
                    setMomentMinute((current) =>
                      String(Math.min(Number(current) || 0, minuteCeilingFor(next))),
                    )
                  }}
                >
                  {Array.from({ length: Math.max(finalPeriod, 1) }, (_, index) => index + 1).map(
                    (value) => (
                      <option key={value} value={value}>
                        {value}
                      </option>
                    ),
                  )}
                </select>
              </label>
              <label className="field">
                <span className="label">Minuto</span>
                <input
                  type="number"
                  className="field-input"
                  inputMode="numeric"
                  min={0}
                  max={minuteCeilingFor(chosenPeriod)}
                  step={1}
                  value={momentMinute}
                  aria-describedby="moment-hint"
                  onChange={(event) => setMomentMinute(event.target.value)}
                />
              </label>
            </div>
            <p className="field-hint" id="moment-hint">
              Queda en {clockLabel(momentMs)} · el partido terminó a los{' '}
              {clockLabel(sealedElapsedMs)}.
            </p>
          </fieldset>
        ) : null}

        <div className="flex items-center gap-3">
          <button
            type="button"
            className="control-primary"
            disabled={busy || (kind === 'foul' && offenseCode === '' && note.trim() === '') || (kind === 'timeout' && timeoutsLeft === 0)}
            onClick={() => {
              if (kind === 'goal') onGoal(player, moment)
              else if (kind === 'foul')
                onFoul({
                  playerId: player,
                  offenseCode: offenseCode === '' ? null : offenseCode,
                  note: note.trim(),
                  isPenalty,
                  isExpulsion,
                  expulsionMinutes:
                    isExpulsion && expulsionMinutes !== '' ? Number(expulsionMinutes) : null,
                  moment,
                })
              else if (kind === 'expulsion') onExpulsion(player, moment)
              else onTimeout()
            }}
          >
            {busy ? 'Guardando…' : 'Registrar'}
          </button>
          <button type="button" className="control-quiet" onClick={onClose}>
            Cancelar
          </button>
        </div>
      </div>
    </Dialog>
  )
}

/** Tres pitidos cortos con la Web Audio API: no hay archivo que cargar. */
function playPeriodEndSound() {
  try {
    const AudioContextClass =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!AudioContextClass) return
    const context = new AudioContextClass()
    const now = context.currentTime
    for (let index = 0; index < 3; index += 1) {
      const oscillator = context.createOscillator()
      const gain = context.createGain()
      oscillator.type = 'sine'
      oscillator.frequency.value = 880
      gain.gain.setValueAtTime(0.0001, now + index * 0.35)
      gain.gain.exponentialRampToValueAtTime(0.25, now + index * 0.35 + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, now + index * 0.35 + 0.25)
      oscillator.connect(gain)
      gain.connect(context.destination)
      oscillator.start(now + index * 0.35)
      oscillator.stop(now + index * 0.35 + 0.3)
    }
    window.setTimeout(() => void context.close(), 1600)
  } catch {
    // Sin audio disponible, queda el aviso visual.
  }
}

/** Renglón de un evento: tiempo de partido, tipo y jugador; la mesa puede anularlo. */
/** La jugada guardada, con la forma que la lista de eventos sabe dibujar. */
function queuedAsEvent(entry: QueuedEvent): LiveEvent {
  return {
    id: entry.id,
    kind: entry.input.kind,
    clock_ms: entry.clockMs,
    player_id: entry.input.playerId,
    team_id: entry.input.teamId,
    offense_code: entry.input.offenseCode ?? null,
    note: entry.input.note.trim() === '' ? null : entry.input.note,
    is_penalty: entry.input.isPenalty ?? false,
    is_expulsion: entry.input.isExpulsion ?? false,
    duration_minutes: entry.input.durationMinutes,
    duration_seconds: null,
    annulled_at: null,
  }
}

function EventRow({
  event,
  playerName,
  canScore,
  onAnnul,
  pending = false,
}: {
  event: LiveEvent
  playerName: string
  canScore: boolean
  onAnnul: () => void
  /** Guardado en este navegador, todavía sin confirmar por la base. */
  pending?: boolean
}) {
  const annulled = event.annulled_at !== null
  const label =
    event.kind === 'goal'
      ? 'Gol'
      : event.kind === 'penalty'
        ? `Penal ${event.duration_minutes}′`
        : event.kind === 'timeout'
          ? event.team_id === null
            ? `Tiempo de jueces ${event.duration_seconds ?? 60}″`
            : `Tiempo muerto ${event.duration_seconds ?? 60}″`
          : event.kind === 'foul'
            ? event.is_penalty
              ? 'Falta · penal'
              : 'Falta'
            : 'Expulsión'

  return (
    <li className="flex items-center justify-between gap-2 text-sm">
      <span className={annulled ? 'text-frost-dim line-through' : 'text-frost'}>
        <span className="tabular-nums text-frost-dim">{clockLabel(event.clock_ms)}</span>{' '}
        {label}
        {event.kind === 'timeout' || event.player_id === null ? '' : ` · ${playerName}`}
        {event.kind === 'foul' && event.offense_code ? ` · ${event.offense_code}` : ''}
        {event.kind === 'foul' && event.note ? ` · ${event.note}` : ''}
        {event.is_expulsion ? ' · expulsión' : ''}
        {pending ? <span className="text-gold"> · sin enviar</span> : null}
      </span>
      {canScore ? (
        <button
          type="button"
          className="icon-action"
          aria-label="Anular evento"
          title="Anular evento"
          onClick={onAnnul}
        >
          <Undo2 aria-hidden className="icon" size={14} />
        </button>
      ) : annulled ? (
        <ShieldAlert aria-hidden className="icon text-frost-dim" size={14} />
      ) : null}
    </li>
  )
}
