import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Swords } from 'lucide-react'
import { MatchLiveDialog } from './MatchLiveDialog'
import { matchesQuery, type Match } from './fixture'
import { teamsQuery } from './teams'

/**
 * Partidos del torneo: la lista completa y el detalle de cada cruce en una ventana.
 *
 * Por ahora muestra lo que la base ya sabe: quién juega, en qué ronda, si está programado y —cuando
 * la mesa lo cargue— el resultado. La operación en vivo (reloj corriendo, goles y faltas en tiempo
 * real) está fuera del alcance de la v1: `docs/SCOPE-V1.md` § *Fuera de alcance (explícito)*.
 */
export function TournamentMatches({
  tournamentId,
  myRole,
}: {
  tournamentId: string
  /** Rol de quien mira: la mesa (dueño, admin o anotador) opera; el resto solo mira. */
  myRole: string | null
}) {
  const matches = useQuery(matchesQuery(tournamentId))
  const teams = useQuery(teamsQuery(tournamentId))
  const [openId, setOpenId] = useState<string | null>(null)

  const teamList = teams.data ?? []
  const byTeam = new Map(teamList.map((team) => [team.id, team]))
  const names = useMemo(() => new Map(teamList.map((team) => [team.id, team.name])), [teamList])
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
        <MatchLiveDialog
          match={open}
          home={open.home_team_id ? (byTeam.get(open.home_team_id) ?? null) : null}
          away={open.away_team_id ? (byTeam.get(open.away_team_id) ?? null) : null}
          canScore={myRole === 'owner' || myRole === 'admin' || myRole === 'scorer'}
          teams={teamList.filter(
            (team) => team.id === open.home_team_id || team.id === open.away_team_id,
          )}
          onClose={() => setOpenId(null)}
        />
      ) : null}
    </section>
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
