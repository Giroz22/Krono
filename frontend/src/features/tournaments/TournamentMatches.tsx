import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { CalendarClock, Swords } from 'lucide-react'
import { Dialog } from '@/components/Dialog'
import { matchesQuery, type Match } from './fixture'
import { teamsQuery } from './teams'

/**
 * Partidos del torneo: la lista completa y el detalle de cada cruce en una ventana.
 *
 * Por ahora muestra lo que la base ya sabe: quién juega, en qué ronda, si está programado y —cuando
 * la mesa lo cargue— el resultado. La operación en vivo (reloj corriendo, goles y faltas en tiempo
 * real) está fuera del alcance de la v1: `docs/SCOPE-V1.md` § *Fuera de alcance (explícito)*.
 */
export function TournamentMatches({ tournamentId }: { tournamentId: string }) {
  const matches = useQuery(matchesQuery(tournamentId))
  const teams = useQuery(teamsQuery(tournamentId))
  const [openId, setOpenId] = useState<string | null>(null)

  const names = useMemo(
    () => new Map((teams.data ?? []).map((team) => [team.id, team.name])),
    [teams.data],
  )
  const list = matches.data ?? []
  const byId = new Map(list.map((match) => [match.id, match]))
  const lastRound = list.some((match) => match.phase === 'playoff')
    ? Math.max(...list.filter((match) => match.phase === 'playoff').map((match) => match.round))
    : 0
  const open = list.find((match) => match.id === openId) ?? null

  if (matches.isPending || matches.isError) return null

  const ordered = [...list].sort((a, b) => {
    const phase = phaseLabel(a).localeCompare(phaseLabel(b))
    return phase !== 0 ? phase : a.round - b.round || a.slot - b.slot
  })

  function side(match: Match, which: 'home' | 'away'): string {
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
          {ordered.map((match) => (
            <li key={match.id} className="border-b border-emerald/10 last:border-b-0">
              <button type="button" className="row-button" onClick={() => setOpenId(match.id)}>
                <span className="truncate">
                  {side(match, 'home')} <span className="text-frost-dim">—</span>{' '}
                  {side(match, 'away')}
                </span>
                <span className="row-button__meta">{scheduleLabel(match)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {open ? (
        <MatchDialog
          match={open}
          home={side(open, 'home')}
          away={side(open, 'away')}
          onClose={() => setOpenId(null)}
        />
      ) : null}
    </section>
  )
}

function MatchDialog({
  match,
  home,
  away,
  onClose,
}: {
  match: Match
  home: string
  away: string
  onClose: () => void
}) {
  const hasResult = match.home_score !== null && match.away_score !== null

  return (
    <Dialog title={`${home} — ${away}`} onClose={onClose}>
      <dl className="flex flex-col gap-2 text-sm">
        <Row label="Fase" value={phaseLabel(match)} />
        {match.group_name ? <Row label="Grupo" value={match.group_name} /> : null}
        <Row label="Ronda" value={String(match.round)} />
        <Row label="Cronograma" value={scheduleLabel(match)} />
        <Row label="Estado" value={hasResult ? 'Con resultado' : 'Programado'} />
        {hasResult ? <Row label="Resultado" value={`${match.home_score} — ${match.away_score}`} /> : null}
      </dl>

      <hr className="rule my-4" />

      <p className="flex items-center gap-2 text-xs text-frost-dim">
        <CalendarClock aria-hidden className="icon" size={14} />
        La mesa carga el resultado al terminar. La operación en vivo (reloj, goles y faltas en
        tiempo real) no está en esta versión.
      </p>
    </Dialog>
  )
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-frost-dim">{label}</dt>
      <dd className="text-frost">{value}</dd>
    </div>
  )
}

function phaseLabel(match: Match): string {
  if (match.phase === 'group') return 'Grupos'
  if (match.phase === 'playoff') return 'Playoff'
  return 'Todos contra todos'
}

/** Nombre corto del cruce, para citarlo desde el partido siguiente. */
function roundLabel(match: Match, lastRound: number): string {
  if (match.phase !== 'playoff') return `fecha ${match.round}`
  if (match.round === lastRound) return 'la final'
  if (match.round === lastRound - 1) return `Semifinal ${match.slot}`
  if (match.round === lastRound - 2) return `Cuarto ${match.slot}`
  return `ronda ${match.round} · ${match.slot}`
}

function scheduleLabel(match: Match): string {
  if (!match.scheduled_at) return 'Sin programar'
  return new Intl.DateTimeFormat('es', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(match.scheduled_at))
}
