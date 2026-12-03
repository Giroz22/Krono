import { useEffect, useState } from 'react'
import { Link } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { Radio } from 'lucide-react'
import { clockLabel } from './liveMatch'
import { useTournamentMatchesRealtime } from './liveRealtime'
import { matchesOverviewQuery, type MatchOverview } from './overview'
import { teamsQuery } from './teams'

/**
 * Lo que está pasando ahora en el torneo, arriba de todo.
 *
 * Sin esto, quien entra a mirar un torneo publicado tiene que adivinar en qué partido hay que
 * hacer clic: la lista completa mezcla lo jugado con lo que está corriendo. La franja aparece
 * **solo** cuando hay un partido en juego —nada de una caja vacía diciendo que no hay nada— y
 * lleva el marcador, el reloj y el link a la pantalla del partido, que es donde se ve jugada por
 * jugada.
 *
 * El reloj se interpola entre muestras igual que en el tablero: Realtime avisa cuando el partido
 * cambia y, mientras tanto, el navegador suma los segundos desde la última muestra del servidor.
 */
export function PublicLiveNow({ tournamentId, slug }: { tournamentId: string; slug: string }) {
  useTournamentMatchesRealtime(tournamentId)
  const matches = useQuery(matchesOverviewQuery(tournamentId))
  const teams = useQuery(teamsQuery(tournamentId))

  const live = (matches.data ?? []).filter(
    (match) => match.clock_state === 'running' || match.clock_state === 'paused',
  )
  const running = live.some((match) => match.clock_state === 'running')
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (!running) return
    setNow(Date.now())
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [running])

  if (live.length === 0) return null

  const names = new Map((teams.data ?? []).map((team) => [team.id, team.name]))
  const sampledAt = matches.dataUpdatedAt

  return (
    <section aria-label="En vivo" className="panel mt-8 px-5 py-4 sm:px-6">
      <p className="label flex items-center gap-2 text-neon">
        <Radio aria-hidden className="icon" size={14} />
        En vivo
      </p>
      <ul className="mt-2">
        {live.map((match) => (
          <li key={match.id} className="border-b border-emerald/10 last:border-b-0">
            <Link
              to="/torneos/$slug/partidos/$matchId"
              params={{ slug, matchId: match.id }}
              className="row-button flex-wrap"
            >
              <span className="truncate">
                {sideName(match, 'home', names)} <span className="text-frost-dim">—</span>{' '}
                {sideName(match, 'away', names)}
              </span>
              <span className="row-button__meta flex basis-full flex-wrap items-center gap-3 sm:basis-auto">
                <span className="tabular-nums text-frost">
                  {match.home_score ?? 0} — {match.away_score ?? 0}
                </span>
                <span className="tabular-nums text-gold">{liveClock(match, sampledAt, now)}</span>
                {match.clock_state === 'paused' ? (
                  <span className="text-frost-dim">Pausado</span>
                ) : null}
                {match.court_name ? <span>{match.court_name}</span> : null}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}

function sideName(match: MatchOverview, side: 'home' | 'away', names: Map<string, string>): string {
  const teamId = side === 'home' ? match.home_team_id : match.away_team_id
  const label = side === 'home' ? match.home_label : match.away_label
  return (teamId ? names.get(teamId) : null) ?? label ?? (side === 'home' ? 'Local' : 'Visitante')
}

/** Tiempo de juego transcurrido: la muestra del servidor más lo corrido desde que llegó. */
function liveClock(match: MatchOverview, sampledAt: number, now: number): string {
  const elapsed = match.elapsed_ms ?? 0
  if (match.clock_state !== 'running') return clockLabel(elapsed)
  return clockLabel(elapsed + Math.max(0, now - sampledAt))
}
