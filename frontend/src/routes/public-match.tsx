import { Link, useParams } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { CalendarClock, ChevronLeft, TriangleAlert } from 'lucide-react'
import { AppShell } from '@/components/AppShell'
import { LoadingPanel, StatePanel } from '@/components/StatePanel'
import { PublicMatchBoard } from '@/features/tournaments/PublicMatchBoard'
import { matchesOverviewQuery } from '@/features/tournaments/overview'
import { publicTournamentBySlugQuery } from '@/features/tournaments/publicTournament'
import { teamsQuery } from '@/features/tournaments/teams'

/**
 * Página pública del partido: el link que se comparte para seguir el vivo desde afuera.
 *
 * Es la misma información que ve la mesa —marcador, reloj del servidor, período y jugadas— sin un
 * solo botón. El reloj se refresca por Realtime y se interpola entre muestras, así que una tribuna
 * entera puede mirar el mismo partido sin castigar la base.
 */
export function PublicMatchPage() {
  const { slug, matchId } = useParams({ from: '/torneos/$slug/partidos/$matchId' })
  const tournament = useQuery(publicTournamentBySlugQuery(slug))
  const tournamentId = tournament.data?.id ?? ''
  const matches = useQuery({ ...matchesOverviewQuery(tournamentId), enabled: tournamentId !== '' })
  const teams = useQuery({ ...teamsQuery(tournamentId), enabled: tournamentId !== '' })

  const back = (
    <Link
      to="/torneos/$slug"
      params={{ slug }}
      className="link-quiet inline-flex items-center gap-1.5 text-sm"
    >
      <ChevronLeft aria-hidden className="icon" size={14} />
      Volver al torneo
    </Link>
  )

  const shell = (children: React.ReactNode) => (
    <AppShell>
      <main className="mx-auto w-full max-w-3xl px-5 py-10 sm:px-8">
        {back}
        <div className="mt-4">{children}</div>
      </main>
    </AppShell>
  )

  if (tournament.isPending || (tournament.data && matches.isPending)) {
    return shell(<LoadingPanel label="Cargando el partido…" />)
  }

  if (tournament.isError || matches.isError) {
    return shell(
      <StatePanel
        icon={TriangleAlert}
        label="Error"
        title="No pudimos cargar el partido."
        action={
          <button type="button" className="control" onClick={() => void matches.refetch()}>
            Reintentar
          </button>
        }
      />,
    )
  }

  const match = (matches.data ?? []).find((candidate) => candidate.id === matchId) ?? null
  if (!tournament.data || !match) {
    return shell(
      <StatePanel
        icon={TriangleAlert}
        label="Sin resultados"
        title="No encontramos ese partido."
        action={
          <Link to="/torneos/$slug" params={{ slug }} className="control">
            Ver el torneo
          </Link>
        }
      />,
    )
  }

  const teamList = teams.data ?? []
  const home = teamList.find((team) => team.id === match.home_team_id) ?? null
  const away = teamList.find((team) => team.id === match.away_team_id) ?? null

  return shell(
    <>
      <header>
        <p className="label text-emerald">{tournament.data.name}</p>
        <h1 className="screen-title rise mt-1">
          {home?.name ?? match.home_label ?? 'Local'}{' '}
          <span className="text-frost-dim">—</span> {away?.name ?? match.away_label ?? 'Visitante'}
        </h1>
        <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-frost-dim">
          <CalendarClock aria-hidden className="icon" size={14} />
          {match.scheduled_at
            ? new Intl.DateTimeFormat('es', {
                day: '2-digit',
                month: 'short',
                hour: '2-digit',
                minute: '2-digit',
              }).format(new Date(match.scheduled_at))
            : 'Sin programar'}
          {match.court_name ? <span className="text-frost">· {match.court_name}</span> : null}
        </p>
      </header>

      <div className="panel mt-6 px-5 py-6 sm:px-7">
        <PublicMatchBoard match={match} home={home} away={away} />
      </div>
    </>,
  )
}
