import { Link } from '@tanstack/react-router'
import type { LucideIcon } from 'lucide-react'
import { CalendarRange, PlugZap, TriangleAlert } from 'lucide-react'
import type { PublicTournament } from '@/lib/labels'
import { categoryLabel, dateRangeLabel } from '@/lib/labels'
import { MEDIA_BUCKETS, mediaUrl } from '@/lib/media'

export type TournamentListState =
  | { kind: 'loading' }
  | { kind: 'unconfigured' }
  | { kind: 'error'; onRetry: () => void }
  | { kind: 'ready'; tournaments: PublicTournament[] }

export function TournamentList(props: { state: TournamentListState }) {
  const { state } = props

  if (state.kind === 'loading') {
    return (
      <div className="panel px-5 py-6 sm:px-7" role="status" aria-live="polite">
        <span className="sr-only">Cargando torneos…</span>
        <div className="space-y-3" aria-hidden>
          <div className="h-3 w-24 animate-pulse rounded-full bg-emerald/25" />
          <div className="h-5 w-2/3 animate-pulse rounded-full bg-emerald/15" />
          <div className="h-3 w-1/2 animate-pulse rounded-full bg-emerald/10" />
        </div>
      </div>
    )
  }

  if (state.kind === 'unconfigured') {
    return (
      <Notice
        icon={PlugZap}
        label="Configuración"
        title="Este sitio todavía no está conectado a su base de datos."
      >
        Falta cargar la URL y la clave pública de Supabase en el build. Es un paso de despliegue,
        no un problema de tu conexión.
      </Notice>
    )
  }

  if (state.kind === 'error') {
    return (
      <Notice icon={TriangleAlert} label="Error de conexión" title="No pudimos cargar los torneos.">
        <p>La consulta a la base falló. Podés reintentar ahora.</p>
        <button type="button" onClick={state.onRetry} className="control mt-5">
          Reintentar
        </button>
      </Notice>
    )
  }

  if (state.tournaments.length === 0) {
    return (
      <Notice icon={CalendarRange} label="Sin actividad" title="Todavía no hay torneos publicados.">
        Cuando alguien publique un torneo, va a aparecer acá con su fixture, su tabla de posiciones
        y sus sanciones.
      </Notice>
    )
  }

  return (
    <ul className="grid gap-4 sm:grid-cols-2">
      {state.tournaments.map((tournament) => {
        // El banner es el **fondo** de la tarjeta: entra más grande sin empujar el texto, que se
        // apoya sobre su borde inferior. El velo le da contraste; sin banner no hay velo ni alto
        // mínimo y la tarjeta es solo el texto (DESIGN.md § Portada de un torneo).
        const cover = mediaUrl(MEDIA_BUCKETS.tournamentBanner, tournament.banner_path)

        return (
          <li key={tournament.id}>
            <Link
              to="/torneos/$slug"
              params={{ slug: tournament.slug }}
              className="block h-full"
            >
              <article
                className={`panel relative flex h-full flex-col justify-end overflow-hidden transition-colors duration-200 hover:border-neon/60${
                  cover ? ' min-h-64 sm:min-h-72' : ''
                }`}
              >
                {cover ? (
                  <>
                    <img
                      src={cover}
                      alt=""
                      aria-hidden
                      className="tournament-card__cover"
                    />
                    <span aria-hidden className="tournament-card__veil" />
                  </>
                ) : null}
                <div className="relative px-5 py-5 sm:px-6">
                  <p className="label text-emerald">{categoryLabel(tournament.category)}</p>
                  <h3 className="mt-2 font-display text-xl font-semibold leading-tight text-frost">
                    {tournament.name}
                  </h3>
                  <p className="mt-3 text-sm text-frost-dim">
                    {dateRangeLabel(tournament.starts_on, tournament.ends_on)}
                    {tournament.venue ? ` · ${tournament.venue}` : null}
                  </p>
                </div>
              </article>
            </Link>
          </li>
        )
      })}
    </ul>
  )
}

function Notice(props: {
  icon: LucideIcon
  label: string
  title: string
  children: React.ReactNode
}) {
  const Icon = props.icon

  return (
    <div className="panel px-5 py-6 sm:px-7 sm:py-8">
      <div className="sm:grid sm:grid-cols-[minmax(0,11rem)_minmax(0,1fr)] sm:gap-8">
        <p className="label flex items-center gap-2 self-start sm:pt-0.5">
          <Icon aria-hidden className="icon" size={14} />
          {props.label}
        </p>
        <div>
          <p className="mt-2 font-display text-lg font-semibold text-frost sm:mt-0 sm:text-xl">
            {props.title}
          </p>
          <div className="mt-2 max-w-[60ch] text-sm leading-relaxed text-frost-dim">
            {props.children}
          </div>
        </div>
      </div>
    </div>
  )
}
