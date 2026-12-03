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
    <ul className="flex flex-col gap-10">
      {state.tournaments.map((tournament) => {
        // El banner es la portada del torneo: ocupa el ancho completo de la ventana y el alto de la
        // franja superior, y el texto queda debajo, en la grilla y nunca encima de la foto
        // (DESIGN.md § Cabecera con banner). Sin banner, el bloque es el texto solo.
        const cover = mediaUrl(MEDIA_BUCKETS.tournamentBanner, tournament.banner_path)

        return (
          <li key={tournament.id}>
            <Link
              to="/torneos/$slug"
              params={{ slug: tournament.slug }}
              className="group block"
            >
              <article>
                {cover ? (
                  <div className="bleed relative isolate">
                    <img
                      src={cover}
                      alt=""
                      aria-hidden
                      className="relative -z-10 h-[clamp(220px,34vh,420px)] w-full object-cover"
                    />
                    {/* Mismo cierre que la cabecera con banner: la foto se funde con la página. */}
                    <div className="banner-header__fade" aria-hidden />
                  </div>
                ) : null}

                <div className="mt-4 flex flex-wrap items-end justify-between gap-x-6 gap-y-1">
                  <div className="min-w-0">
                    <p className="label text-emerald">{categoryLabel(tournament.category)}</p>
                    <h3 className="mt-1.5 font-display text-2xl font-semibold leading-tight text-frost underline-offset-4 group-hover:text-neon group-hover:underline">
                      {tournament.name}
                    </h3>
                  </div>
                  <p className="text-sm text-frost-dim">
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
