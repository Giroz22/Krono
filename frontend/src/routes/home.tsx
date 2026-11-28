import { useQuery } from '@tanstack/react-query'
import { TournamentList, type TournamentListState } from '@/features/tournaments/TournamentList'
import { publicTournamentsQuery } from '@/features/tournaments/publicTournaments'
import { isSupabaseConfigured } from '@/lib/supabase'

export function HomePage() {
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-3xl flex-col px-5 py-6 sm:px-8">
      <header className="flex items-baseline justify-between gap-4">
        <span className="text-lg font-semibold tracking-tight">Krono</span>
        <span className="text-sm text-muted">Hockey subacuático</span>
      </header>

      <main className="mt-14 flex-1 sm:mt-20">
        <h1 className="max-w-xl text-4xl font-semibold leading-[1.05] tracking-tight text-balance sm:text-5xl">
          Los torneos de hockey subacuático, en un solo lugar.
        </h1>
        <p className="mt-5 max-w-lg text-base leading-relaxed text-ink-soft">
          Fixture, resultados, tabla de posiciones y sanciones. Cualquiera puede consultar sin
          cuenta, y cualquier persona registrada puede organizar su torneo.
        </p>

        <section aria-labelledby="torneos" className="mt-14">
          <div className="flex items-baseline justify-between gap-4 border-b border-line pb-3">
            <h2 id="torneos" className="text-sm font-medium text-ink-soft">
              Torneos publicados
            </h2>
            <a
              href="https://github.com/Giroz22/Krono"
              className="text-sm text-muted underline decoration-line underline-offset-4 hover:text-ink"
            >
              Código
            </a>
          </div>
          <div className="mt-6">
            <PublicTournaments />
          </div>
        </section>
      </main>

      <footer className="mt-16 border-t border-line pt-5 text-sm text-muted">
        Krono — gestión de torneos de hockey subacuático
      </footer>
    </div>
  )
}

function PublicTournaments() {
  const configured = isSupabaseConfigured
  const query = useQuery({ ...publicTournamentsQuery, enabled: configured })

  let state: TournamentListState
  if (!configured) {
    state = { kind: 'unconfigured' }
  } else if (query.isPending) {
    state = { kind: 'loading' }
  } else if (query.isError) {
    state = { kind: 'error', onRetry: () => void query.refetch() }
  } else {
    state = { kind: 'ready', tournaments: query.data }
  }

  return <TournamentList state={state} />
}
