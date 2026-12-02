import { Link, useParams } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { CalendarDays, ChevronLeft, MapPin, TriangleAlert } from 'lucide-react'
import { AppShell } from '@/components/AppShell'
import { LoadingPanel, StatePanel } from '@/components/StatePanel'
import { TournamentMatches } from '@/features/tournaments/TournamentMatches'
import { TournamentStandings } from '@/features/tournaments/TournamentStandings'
import { publicTournamentBySlugQuery, type PublicTournament } from '@/features/tournaments/publicTournament'
import { isSupabaseConfigured } from '@/lib/supabase'
import { categoryLabel, dateRangeLabel, formatLabel, statusLabel } from '@/lib/labels'

/**
 * Ficha pública del torneo: lo que ve alguien que abre el link sin cuenta.
 *
 * Muestra lo que ya es público —datos del torneo, fixture, resultados y el reloj de lo que está en
 * juego— y nada más. No hay controles ni acciones: eso vive en el panel, detrás de la sesión de la
 * mesa. La RLS es el límite: si el torneo no es público, esta pantalla dice que no lo encontró.
 */
export function PublicTournamentPage() {
  const { slug } = useParams({ from: '/torneos/$slug' })
  const tournament = useQuery(publicTournamentBySlugQuery(slug))

  const back = (
    <Link to="/" className="link-quiet inline-flex items-center gap-1.5 text-sm">
      <ChevronLeft aria-hidden className="icon" size={14} />
      Volver al inicio
    </Link>
  )

  if (!isSupabaseConfigured) {
    return (
      <AppShell>
        <main className="mx-auto w-full max-w-5xl px-5 py-10 sm:px-8">
          {back}
          <div className="mt-4">
            <StatePanel
              icon={TriangleAlert}
              label="Configuración"
              title="Este sitio todavía no está conectado a su base de datos."
            />
          </div>
        </main>
      </AppShell>
    )
  }

  if (tournament.isPending) {
    return (
      <AppShell>
        <main className="mx-auto w-full max-w-5xl px-5 py-10 sm:px-8">
          {back}
          <div className="mt-4">
            <LoadingPanel label="Cargando el torneo…" />
          </div>
        </main>
      </AppShell>
    )
  }

  if (tournament.isError) {
    return (
      <AppShell>
        <main className="mx-auto w-full max-w-5xl px-5 py-10 sm:px-8">
          {back}
          <div className="mt-4">
            <StatePanel
              icon={TriangleAlert}
              label="Error"
              title="No pudimos cargar el torneo."
              action={
                <button type="button" className="control" onClick={() => void tournament.refetch()}>
                  Reintentar
                </button>
              }
            />
          </div>
        </main>
      </AppShell>
    )
  }

  if (!tournament.data) {
    return (
      <AppShell>
        <main className="mx-auto w-full max-w-5xl px-5 py-10 sm:px-8">
          {back}
          <div className="mt-4">
            <StatePanel
              icon={MapPin}
              label="Sin resultados"
              title="No encontramos ese torneo."
              action={
                <Link to="/" className="control">
                  Ver los torneos publicados
                </Link>
              }
            />
          </div>
        </main>
      </AppShell>
    )
  }

  return (
    <AppShell>
      <main className="mx-auto w-full max-w-5xl px-5 py-10 sm:px-8">
        {back}
        <PublicTournamentHeader tournament={tournament.data} />
        <section aria-label="Posiciones" className="mt-8">
          <TournamentStandings
            tournamentId={tournament.data.id}
            order={tournament.data.standings_order}
            points={tournament.data}
          />
        </section>
        <TournamentMatches tournamentId={tournament.data.id} slug={slug} scope="public" />
      </main>
    </AppShell>
  )
}

function PublicTournamentHeader({ tournament }: { tournament: PublicTournament }) {
  return (
    <header className="mt-4">
      <p className="label text-emerald">{categoryLabel(tournament.category)}</p>
      <h1 className="screen-title rise mt-1">{tournament.name}</h1>
      <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-frost-dim">
        <span className="flex items-center gap-1.5">
          <CalendarDays aria-hidden className="icon" size={14} />
          {dateRangeLabel(tournament.starts_on, tournament.ends_on)}
        </span>
        {tournament.venue ? (
          <span className="flex items-center gap-1.5">
            <MapPin aria-hidden className="icon" size={14} />
            {tournament.venue}
          </span>
        ) : null}
        <span>{formatLabel(tournament.format)}</span>
        <span>{statusLabel(tournament.status)}</span>
      </p>
    </header>
  )
}
