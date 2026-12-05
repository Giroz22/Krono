import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import type { Team } from './teams'
import type { MatchOverview } from './overview'
import { CapColorSwatch } from './capColor'
import {
  clockLabel,
  livePeriodMs,
  liveTotalMs,
  matchClockQuery,
  matchEventsQuery,
  offensesQuery,
} from './liveMatch'
import { useClockBoundary, useMatchRealtime } from './liveRealtime'
import { PollingNote } from './PollingNote'
import { matchStatus, matchStatusLabel, startHint } from './matchStatus'
import { playersQuery } from './players'

/**
 * Tablero público del partido: lo mismo que ve la mesa, sin los controles.
 *
 * Sirve para el que mira desde la tribuna o desde el link compartido: marcador, reloj del servidor,
 * período y los eventos. No hay botones —ni goles, ni tiempos, ni anulaciones— porque operar el
 * partido es de la mesa. El reloj se interpola entre muestras igual que en el panel y se refresca
 * por Realtime, así que aguanta muchos teléfonos mirando el mismo partido sin pedirle nada de más
 * al servidor.
 */
export function PublicMatchBoard({
  match,
  home,
  away,
}: {
  match: MatchOverview
  home: Team | null
  away: Team | null
}) {
  const realtime = useMatchRealtime(match.id, match.tournament_id)

  const clock = useQuery(matchClockQuery(match.id))
  const events = useQuery(matchEventsQuery(match.id))
  const players = useQuery(playersQuery(match.tournament_id))
  // El catálogo de infracciones (17.7.1) es público: la tribuna lee «Retrasar el juego», no «16.3.3».
  const offenses = useQuery(offensesQuery())

  const [now, setNow] = useState(() => Date.now())
  const running = clock.data?.clock_state === 'running'

  // Late siempre: el cronograma cambia de tramo cuando llega la hora, aunque todavía no haya
  // arrancado nadie.
  useEffect(() => {
    setNow(Date.now())
    const timer = setInterval(() => setNow(Date.now()), running ? 250 : 1_000)
    return () => clearInterval(timer)
  }, [running])

  const sampledAt = clock.dataUpdatedAt
  // El fin del período y el del partido los deduce el servidor: se pide la muestra justo ahí.
  useClockBoundary(match.id, clock.data, sampledAt)
  const periodMs = livePeriodMs(clock.data, sampledAt, now)
  const totalMs = liveTotalMs(clock.data, sampledAt, now)
  const periodMinutes = clock.data?.period_minutes ?? 15
  const periodRemaining = Math.max(0, periodMinutes * 60_000 - periodMs)

  const state = clock.data?.clock_state ?? match.clock_state
  const period = clock.data?.period ?? match.period
  const homeScore = clock.data?.home_score ?? match.home_score ?? 0
  const awayScore = clock.data?.away_score ?? match.away_score ?? 0

  const status =
    state === 'finished'
      ? 'Terminado'
      : state === 'idle'
        ? [
            matchStatusLabel(matchStatus({ ...match, clock_state: state }, now)),
            startHint({ ...match, clock_state: state }, now),
          ]
            .filter(Boolean)
            .join(' · ')
        : state === 'running'
          ? 'Corriendo'
          : clock.data?.intermission_ends_at !== null && clock.data?.intermission_ends_at !== undefined
            ? 'Entretiempo'
            : clock.data?.timeout_ends_at !== null && clock.data?.timeout_ends_at !== undefined
              ? 'Tiempo muerto'
              : 'Pausado'

  const teamName = (teamId: string | null) =>
    [home, away].find((team) => team?.id === teamId)?.name ?? 'Equipo'

  const visible = (events.data ?? []).filter((event) => event.annulled_at === null)

  return (
    <section aria-label="Partido">
      <p
        className="text-center text-xs uppercase tracking-[0.12em] text-frost-dim"
        role="status"
        aria-label={`Estado: ${status}`}
      >
        {status}
        {state === 'running' || state === 'paused' ? ` · Período ${period} de 2` : null}
      </p>
      {/* Sin canal, el tablero se sigue moviendo por el latido del reloj: se dice, para que nadie
          lea un marcador quieto como un partido detenido. */}
      {realtime === 'polling' ? <PollingNote seconds={state === 'running' ? 15 : 30} /> : null}

      <div className="mt-4 grid grid-cols-[1fr_auto_1fr] items-end gap-4">
        <p className="flex items-center justify-end gap-0 font-display text-lg font-semibold text-frost">
          <CapColorSwatch side="home" whiteSide={match.white_side} size={12} />
          <span className="truncate">{home?.name ?? 'Local'}</span>
        </p>
        <span />
        <p className="flex items-center font-display text-lg font-semibold text-frost">
          <CapColorSwatch side="away" whiteSide={match.white_side} size={12} />
          <span className="truncate">{away?.name ?? 'Visitante'}</span>
        </p>
        <p className="text-end font-display text-7xl font-bold leading-none tabular-nums text-frost">
          {homeScore}
        </p>
        <span className="font-display text-4xl font-light leading-none text-frost-dim">—</span>
        <p className="font-display text-7xl font-bold leading-none tabular-nums text-frost">
          {awayScore}
        </p>
      </div>

      <div className="mt-6 flex items-start justify-center gap-10">
        <div className="text-center">
          <p className="label text-frost-dim">Período</p>
          <p
            className="font-display text-3xl font-semibold tabular-nums text-gold"
            aria-label={`Tiempo restante del período: ${clockLabel(periodRemaining)}`}
          >
            {clockLabel(periodRemaining)}
          </p>
        </div>
        <div className="text-center">
          <p className="label text-frost-dim">Partido</p>
          <p
            className="font-display text-3xl font-semibold tabular-nums text-frost-dim"
            aria-label={`Duración del partido: ${clockLabel(totalMs)}`}
          >
            {clockLabel(totalMs)}
          </p>
        </div>
      </div>

      {visible.length === 0 ? (
        <p className="mt-8 text-center text-sm text-frost-dim">Todavía no hay jugadas.</p>
      ) : (
        <ul className="mt-8 divide-y divide-emerald/15 border-t border-emerald/15">
          {visible.map((event) => (
            <li key={event.id} className="flex items-baseline gap-3 py-2 text-sm">
              <span className="w-12 shrink-0 tabular-nums text-frost-dim">
                {clockLabel(event.clock_ms)}
              </span>
              <span className="w-6 shrink-0 text-xs uppercase tracking-[0.12em] text-emerald">
                P{event.period}
              </span>
              <span className="min-w-0 flex-1">
                <span className="text-frost">
                  {eventLabel(event.kind, event, offenseLabel(offenses.data ?? [], event))}
                </span>
                {event.player_id ? (
                  <span className="text-frost-dim">
                    {' · '}
                    {playerName(players.data ?? [], event.player_id)}
                  </span>
                ) : null}
                {/* En pantalla chica el equipo baja a su propio renglón en vez de recortar el texto. */}
                {event.team_id ? (
                  <span className="block text-xs text-frost-dim sm:hidden">
                    {teamName(event.team_id)}
                  </span>
                ) : null}
              </span>
              {event.team_id ? (
                <span className="hidden shrink-0 text-frost-dim sm:inline">
                  {teamName(event.team_id)}
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

/** Nombre del deportista como se lee en la planilla: apellido y nombre. */
function playerName(
  players: { id: string; first_name: string; last_name: string | null }[],
  playerId: string,
): string {
  const player = players.find((candidate) => candidate.id === playerId)
  if (!player) return 'Jugador'
  return [player.last_name, player.first_name].filter(Boolean).join(', ')
}

/** Nombre de la infracción registrada: el catálogo primero y, si no está, la descripción libre. */
function offenseLabel(
  catalog: { code: string; label: string }[],
  event: { offense_code: string | null; note: string | null },
): string | null {
  const known = event.offense_code
    ? catalog.find((offense) => offense.code === event.offense_code)?.label
    : null
  return known ?? event.note ?? null
}

/** Cómo se lee cada evento en la tribuna: sin códigos, sin la palabra «evento». */
function eventLabel(
  kind: 'goal' | 'penalty' | 'expulsion' | 'timeout' | 'foul',
  event: { is_penalty: boolean; is_expulsion: boolean; duration_minutes: number | null },
  offense: string | null,
): string {
  if (kind === 'goal') return 'Gol'
  if (kind === 'timeout') return 'Tiempo muerto'
  if (kind === 'expulsion') return 'Expulsión'

  const parts = ['Falta']
  if (offense) parts.push(offense)
  if (event.is_penalty) parts.push('penal')
  if (event.is_expulsion) parts.push('expulsión')
  if (event.duration_minutes !== null) parts.push(`${event.duration_minutes} min`)
  return parts.join(' · ')
}
