import type { PublicTournament } from '@/lib/labels'
import { categoryLabel, dateRangeLabel } from '@/lib/labels'

export type TournamentListState =
  | { kind: 'loading' }
  | { kind: 'unconfigured' }
  | { kind: 'error'; onRetry: () => void }
  | { kind: 'ready'; tournaments: PublicTournament[] }

export function TournamentList(props: { state: TournamentListState }) {
  const { state } = props

  if (state.kind === 'loading') {
    return (
      <p role="status" className="text-muted">
        Cargando torneos…
      </p>
    )
  }

  if (state.kind === 'unconfigured') {
    return (
      <Notice title="Este sitio todavía no está conectado a su base de datos.">
        Falta configurar la URL y la clave pública de Supabase en el build. Es un paso de
        despliegue, no un problema de tu conexión.
      </Notice>
    )
  }

  if (state.kind === 'error') {
    return (
      <Notice title="No pudimos cargar los torneos.">
        <button
          type="button"
          onClick={state.onRetry}
          className="mt-3 min-h-11 rounded-md bg-ink px-4 py-2 text-sm font-medium text-white hover:bg-ink-soft"
        >
          Reintentar
        </button>
      </Notice>
    )
  }

  if (state.tournaments.length === 0) {
    return (
      <Notice title="Todavía no hay torneos publicados.">
        Cuando alguien publique un torneo, va a aparecer acá con su fixture, su tabla y sus
        sanciones.
      </Notice>
    )
  }

  return (
    <ul className="grid gap-3 sm:grid-cols-2">
      {state.tournaments.map((tournament) => (
        <li key={tournament.id}>
          <article className="h-full rounded-xl border border-line bg-surface p-5">
            <p className="text-sm text-accent">{categoryLabel(tournament.category)}</p>
            <h3 className="mt-1 text-lg font-semibold leading-tight">{tournament.name}</h3>
            <p className="mt-2 text-sm text-muted">
              {dateRangeLabel(tournament.starts_on, tournament.ends_on)}
              {tournament.venue ? ` · ${tournament.venue}` : null}
            </p>
          </article>
        </li>
      ))}
    </ul>
  )
}

function Notice(props: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-line bg-surface p-6">
      <p className="font-medium">{props.title}</p>
      <div className="mt-2 max-w-prose text-sm leading-relaxed text-muted">{props.children}</div>
    </div>
  )
}
