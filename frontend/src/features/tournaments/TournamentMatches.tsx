import { useEffect, useMemo, useState } from 'react'
import { Link } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { Swords } from 'lucide-react'
import { scheduleTimeLabel } from '@/lib/labels'
import { clockLabel } from './liveMatch'
import { useTournamentMatchesRealtime } from './liveRealtime'
import { matchesOverviewQuery, type MatchOverview } from './overview'
import { teamsQuery } from './teams'

/**
 * Partidos del torneo: la lista completa. Cada fila lleva a la página del partido, donde la mesa lo
 * opera; el marcador y el reloj se ven ya en la lista.
 *
 * Por ahora muestra lo que la base ya sabe: quién juega, en qué ronda, si está programado y —cuando
 * la mesa lo cargue— el resultado. El reloj y el marcador se refrescan por Realtime: la lista escucha
 * los cambios del torneo en vez de consultar cada segundo (`docs/SCOPE-V1.md` §4.0).
 *
 * Mientras hay un partido corriendo, el reloj de esa fila **interpola** entre muestras igual que el
 * tablero: si no, la lista y la franja *En vivo* de la ficha pública mostrarían dos tiempos distintos
 * del mismo partido.
 */
export function TournamentMatches({
  tournamentId,
  slug,
  scope = 'panel',
}: {
  tournamentId: string
  /** Slug del torneo: cada fila lleva a la página del partido. */
  slug: string
  /**
   * Desde dónde se mira: la mesa entra a `/panel/...` (opera el partido) y el público a `/torneos/...`
   * (solo lo mira). Es la única diferencia entre las dos superficies, así que comparten componente.
   */
  scope?: 'panel' | 'public'
}) {
  const matches = useQuery(matchesOverviewQuery(tournamentId))
  const teams = useQuery(teamsQuery(tournamentId))
  useTournamentMatchesRealtime(tournamentId)

  const teamList = teams.data ?? []
  const names = useMemo(() => new Map(teamList.map((team) => [team.id, team.name])), [teamList])
  const list = matches.data ?? []
  const byId = new Map(list.map((match) => [match.id, match]))
  const anyRunning = list.some((match) => match.clock_state === 'running')
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (!anyRunning) return
    setNow(Date.now())
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [anyRunning])

  const sampledAt = matches.dataUpdatedAt
  const lastRound = list.some((match) => match.phase === 'playoff')
    ? Math.max(...list.filter((match) => match.phase === 'playoff').map((match) => match.round))
    : 0

  if (matches.isPending || matches.isError) return null

  const ordered = [...list].sort((a, b) => {
    const phase = phaseLabel(a).localeCompare(phaseLabel(b))
    return phase !== 0 ? phase : a.round - b.round || a.slot - b.slot
  })

  function side(match: MatchOverview, which: 'home' | 'away'): string {
    const teamId = which === 'home' ? match.home_team_id : match.away_team_id
    const label = which === 'home' ? match.home_label : match.away_label
    const sourceId = which === 'home' ? match.home_source_match_id : match.away_source_match_id
    if (teamId) return names.get(teamId) ?? 'Equipo'
    if (label) return label
    const source = sourceId ? byId.get(sourceId) : null
    return source ? `Ganador ${roundLabel(source, lastRound)}` : 'Por definir'
  }

  return (
    <section aria-labelledby="torneo-partidos" className="mt-6">
      <div className="flex items-center justify-between gap-4">
        <h2 id="torneo-partidos" className="label flex items-center gap-2">
          <Swords aria-hidden className="icon" size={14} />
          Partidos
          <span className="text-gold">{list.length}</span>
        </h2>
      </div>

      <hr className="rule mt-3" />

      {list.length === 0 ? (
        <p className="mt-4 text-sm text-frost-dim">
          Todavía no hay partidos: se generan con el fixture.
        </p>
      ) : (
        <ul className="mt-2">
          {ordered.map((match) => {
            const running = match.clock_state === 'running'
            const played =
              (match.home_score ?? 0) + (match.away_score ?? 0) > 0 || match.clock_state === 'finished'
            const content = (
              <>
                <span className="truncate">
                  {side(match, 'home')} <span className="text-frost-dim">—</span>{' '}
                  {side(match, 'away')}
                </span>
                {/* Marcador y reloj cuando hay algo que contar; si no, la fecha programada. */}
                {/* En pantalla chica el marcador y el horario bajan a su propio renglón: es la única
                    forma de que el cruce se lea entero. */}
                <span className="row-button__meta flex basis-full flex-wrap items-center gap-3 sm:basis-auto">
                  {played ? (
                    <span className="tabular-nums text-frost">
                      {match.home_score} — {match.away_score}
                    </span>
                  ) : null}
                  {running || match.clock_state === 'paused' ? (
                    <span className="tabular-nums text-gold">
                      {clockLabel(rowElapsed(match, sampledAt, now))}
                    </span>
                  ) : null}
                  <span>{scheduleLabel(match)}</span>
                </span>
              </>
            )
            return (
              <li key={match.id} className="border-b border-emerald/10 last:border-b-0">
                {scope === 'public' ? (
                  <Link
                    to="/torneos/$slug/partidos/$matchId"
                    params={{ slug, matchId: match.id }}
                    className="row-button flex-wrap"
                  >
                    {content}
                  </Link>
                ) : (
                  <Link
                    to="/panel/torneos/$slug/partidos/$matchId"
                    params={{ slug, matchId: match.id }}
                    className="row-button flex-wrap"
                  >
                    {content}
                  </Link>
                )}
              </li>
            )
          })}
        </ul>
      )}

    </section>
  )
}

/** Tiempo de juego de la fila: la muestra del servidor más lo corrido desde que llegó. */
function rowElapsed(match: MatchOverview, sampledAt: number, now: number): number {
  const elapsed = match.elapsed_ms ?? 0
  if (match.clock_state !== 'running') return elapsed
  return elapsed + Math.max(0, now - sampledAt)
}

function phaseLabel(match: MatchOverview): string {
  if (match.phase === 'group') return 'Grupos'
  if (match.phase === 'playoff') return 'Playoff'
  return 'Todos contra todos'
}

/** Nombre corto del cruce, para citarlo desde el partido siguiente. */
function roundLabel(match: MatchOverview, lastRound: number): string {
  if (match.phase !== 'playoff') return `fecha ${match.round}`
  if (match.round === lastRound) return 'la final'
  if (match.round === lastRound - 1) return `Semifinal ${match.slot}`
  if (match.round === lastRound - 2) return `Cuarto ${match.slot}`
  return `ronda ${match.round} · ${match.slot}`
}

function scheduleLabel(match: MatchOverview): string {
  const when = scheduleTimeLabel(match.scheduled_at)
  if (!match.scheduled_at) return match.court_name ?? when
  return match.court_name ? `${when} · ${match.court_name}` : when
}
