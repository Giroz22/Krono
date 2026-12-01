import { useEffect, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Flag, Pause, Play, ShieldAlert, SkipForward, Square, Undo2 } from 'lucide-react'
import { ActionFeedback, useFeedback } from '@/components/ActionFeedback'
import { Dialog } from '@/components/Dialog'
import {
  annulMatchEvent,
  clockLabel,
  finishMatch,
  liveErrorMessage,
  matchClockQuery,
  matchEventsQuery,
  nextPeriod,
  pauseMatch,
  recordMatchEvent,
  startMatch,
  type MatchEvent,
  type MatchEventKind,
} from './liveMatch'
import { playersQuery } from './players'
import type { Match } from './fixture'
import type { Team } from './teams'

/**
 * Ventana del partido en vivo.
 *
 * Arriba el reloj —lo calcula el servidor—, el período y el marcador; abajo los dos equipos en
 * columnas con sus eventos, y la mesa suma goles, penales y expulsiones. Un evento no se edita: se
 * anula con motivo y queda el rastro.
 *
 * La operación en vivo se reabrió como decisión de producto (`docs/SCOPE-V1.md` §4.0).
 */
export function MatchLiveDialog({
  match,
  home,
  away,
  canScore,
  teams,
  onClose,
}: {
  match: Match
  home: Team | null
  away: Team | null
  canScore: boolean
  teams: Team[]
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  const notice = useFeedback()
  const clock = useQuery(matchClockQuery(match.id))
  const events = useQuery(matchEventsQuery(match.id))
  const players = useQuery(playersQuery(match.tournament_id))
  const [kind, setKind] = useState<MatchEventKind>('goal')
  const [teamId, setTeamId] = useState(home?.id ?? '')
  const [playerId, setPlayerId] = useState('')
  const [duration, setDuration] = useState('2')

  function invalidate() {
    void queryClient.invalidateQueries({ queryKey: matchClockQuery(match.id).queryKey })
    void queryClient.invalidateQueries({ queryKey: matchEventsQuery(match.id).queryKey })
    void queryClient.invalidateQueries({ queryKey: ['panel', 'matches', match.tournament_id] })
  }

  function controlMutation(run: (id: string) => Promise<void>) {
    return useMutation({
      mutationFn: () => run(match.id),
      onSuccess: invalidate,
      onError: (failure) =>
        notice.announce({ tone: 'error', message: liveErrorMessage(failure) }),
    })
  }

  const start = controlMutation(startMatch)
  const pause = controlMutation(pauseMatch)
  const next = controlMutation(nextPeriod)
  const finish = controlMutation(finishMatch)

  const addEvent = useMutation({
    mutationFn: () =>
      recordMatchEvent({
        matchId: match.id,
        kind,
        teamId,
        playerId: playerId === '' ? null : playerId,
        durationMinutes: kind === 'penalty' ? Number(duration) : null,
        note: '',
      }),
    onSuccess: () => {
      setPlayerId('')
      invalidate()
      notice.announce({ tone: 'success', message: 'Evento registrado.' })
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

  // Reloj del período: cuánto falta para que se termine, según la duración del torneo.
  const periodMinutes = clock.data?.period_minutes ?? 15
  const periodMs = clock.data?.period_ms ?? 0
  const periodRemaining = Math.max(0, periodMinutes * 60_000 - periodMs)

  const warned = useRef<string | null>(null)

  // Fin del período: aviso sonoro y pausa automática, una sola vez por período. El árbitro puede
  // mandar seguir (rules-cmas 15.3.3): reanudar es un toque.
  useEffect(() => {
    const state = clock.data?.clock_state
    const period = clock.data?.period ?? 0
    if (state !== 'running' || period < 1) return
    if (periodRemaining > 0) return

    const key = `${match.id}-${period}`
    if (warned.current === key) return
    warned.current = key

    playPeriodEndSound()
    notice.announce({ tone: 'info', message: `Fin del período ${period}.` })
    if (canScore) pause.mutate()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clock.data?.clock_state, clock.data?.period, periodRemaining])

  const state = clock.data?.clock_state ?? match.clock_state
  const period = clock.data?.period ?? match.period
  const homeScore = clock.data?.home_score ?? 0
  const awayScore = clock.data?.away_score ?? 0
  const running = state === 'running'
  const clockRunning = state === 'running' || state === 'paused'
  const teamPlayers = (teamId: string) =>
    (players.data ?? []).filter((player) => player.team_id === teamId)

  const bySide = (team: Team | null) =>
    (events.data ?? []).filter((event) => event.team_id === team?.id)

  return (
    <Dialog title={`${home?.name ?? 'Local'} — ${away?.name ?? 'Visitante'}`} onClose={onClose}>
      {/* El marcador es lo que mira la pileta: centrado y más grande que todo lo demás. */}
      <p className="text-center font-display text-6xl font-bold leading-none tabular-nums text-frost">
        {homeScore} <span className="text-frost-dim">—</span> {awayScore}
      </p>

      <div className="mt-4 flex items-start justify-center gap-8">
        <div className="text-center">
          <p className="label text-frost-dim">Período {period > 0 ? period : 1}</p>
          <p
            className="font-display text-3xl font-semibold tabular-nums text-gold"
            aria-label={`Tiempo restante del período: ${clockLabel(periodRemaining)}`}
          >
            {clockLabel(periodRemaining)}
          </p>
        </div>
        <div className="text-center">
          <p className="label text-frost-dim">Total</p>
          <p className="font-display text-3xl font-semibold tabular-nums text-frost">
            {clockLabel(clock.data?.elapsed_ms ?? 0)}
          </p>
        </div>
      </div>

      <p className="mt-3 text-center text-xs uppercase tracking-[0.12em] text-frost-dim">
        {state === 'idle'
          ? `Sin empezar · períodos de ${periodMinutes} min`
          : state === 'finished'
            ? 'Terminado'
            : `${running ? 'Corriendo' : 'Pausado'} · períodos de ${periodMinutes} min`}
      </p>

      {canScore ? (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {state === 'idle' || state === 'paused' ? (
            <button type="button" className="control" onClick={() => start.mutate()} disabled={start.isPending}>
              <Play aria-hidden className="icon" size={14} />
              {state === 'idle' ? 'Iniciar' : 'Reanudar'}
            </button>
          ) : null}
          {running ? (
            <button type="button" className="control" onClick={() => pause.mutate()} disabled={pause.isPending}>
              <Pause aria-hidden className="icon" size={14} />
              Pausar
            </button>
          ) : null}
          {clockRunning ? (
            <>
              <button type="button" className="control" onClick={() => next.mutate()} disabled={next.isPending}>
                <SkipForward aria-hidden className="icon" size={14} />
                Siguiente período
              </button>
              <button
                type="button"
                className="control"
                data-tone="danger"
                onClick={() => finish.mutate()}
                disabled={finish.isPending}
              >
                <Square aria-hidden className="icon" size={14} />
                Terminar
              </button>
            </>
          ) : null}
        </div>
      ) : null}

      <hr className="rule my-4" />

      <div className="grid gap-6 sm:grid-cols-2">
        {[home, away].map((team) => (
          <div key={team?.id ?? 'none'}>
            <p className="label text-frost-dim">{team?.name ?? 'Equipo'}</p>
            <ul className="mt-2 flex flex-col gap-1">
              {bySide(team).length === 0 ? (
                <li className="text-sm text-frost-dim">Sin eventos.</li>
              ) : (
                bySide(team).map((event) => (
                  <EventRow
                    key={event.id}
                    event={event}
                    playerName={
                      (players.data ?? []).find((player) => player.id === event.player_id)?.first_name ??
                      'Sin jugador'
                    }
                    canScore={canScore && event.annulled_at === null}
                    onAnnul={() => annul.mutate(event.id)}
                  />
                ))
              )}
            </ul>
          </div>
        ))}
      </div>

      {canScore && state !== 'finished' ? (
        <>
          <hr className="rule my-4" />
          <form
            className="flex flex-wrap items-end gap-3"
            onSubmit={(event) => {
              event.preventDefault()
              addEvent.mutate()
            }}
          >
            <label className="field">
              <span className="label">Evento</span>
              <select
                className="field-input"
                value={kind}
                onChange={(event) => setKind(event.target.value as MatchEventKind)}
              >
                <option value="goal">Gol</option>
                <option value="penalty">Penal</option>
                <option value="expulsion">Expulsión</option>
              </select>
            </label>
            <label className="field">
              <span className="label">Equipo</span>
              <select
                className="field-input"
                value={teamId}
                onChange={(event) => {
                  setTeamId(event.target.value)
                  setPlayerId('')
                }}
                required
              >
                {teams.map((team) => (
                  <option key={team.id} value={team.id}>
                    {team.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span className="label">Jugador</span>
              <select
                className="field-input"
                value={playerId}
                onChange={(event) => setPlayerId(event.target.value)}
              >
                <option value="">Sin jugador</option>
                {teamPlayers(teamId).map((player) => (
                  <option key={player.id} value={player.id}>
                    #{player.cap_number} {player.first_name}
                  </option>
                ))}
              </select>
            </label>
            {kind === 'penalty' ? (
              <label className="field">
                <span className="label">Minutos</span>
                <select
                  className="field-input"
                  value={duration}
                  onChange={(event) => setDuration(event.target.value)}
                >
                  <option value="1">1</option>
                  <option value="2">2</option>
                  <option value="5">5</option>
                </select>
              </label>
            ) : null}
            <button type="submit" className="control" disabled={addEvent.isPending}>
              <Flag aria-hidden className="icon" size={14} />
              {kind === 'goal' ? 'Sumar gol' : kind === 'penalty' ? 'Sumar penal' : 'Expulsar'}
            </button>
          </form>
        </>
      ) : null}

      <ActionFeedback feedback={notice.feedback} onDismiss={notice.clear} />
    </Dialog>
  )
}

/** Tres pitidos cortos con la Web Audio API: no hay archivo que cargar ni permiso que pedir. */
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

function EventRow({
  event,
  playerName,
  canScore,
  onAnnul,
}: {
  event: MatchEvent
  playerName: string
  canScore: boolean
  onAnnul: () => void
}) {
  const annulled = event.annulled_at !== null
  const label =
    event.kind === 'goal'
      ? 'Gol'
      : event.kind === 'penalty'
        ? `Penal ${event.duration_minutes}′`
        : 'Expulsión'

  return (
    <li className="flex items-center justify-between gap-2 text-sm">
      <span className={annulled ? 'text-frost-dim line-through' : 'text-frost'}>
        <span className="tabular-nums text-frost-dim">{clockLabel(event.clock_ms)}</span>{' '}
        {label}
        {event.kind === 'goal' ? '' : ` · ${playerName}`}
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
