import { useQuery } from '@tanstack/react-query'
import { AppShell } from '@/components/AppShell'
import { TournamentList, type TournamentListState } from '@/features/tournaments/TournamentList'
import { PublicTournamentsMenu } from '@/features/tournaments/PublicTournamentsMenu'
import { publicTournamentsQuery } from '@/features/tournaments/publicTournaments'
import { isSupabaseConfigured } from '@/lib/supabase'

const facts = [
  { term: 'Deporte', detail: 'Hockey subacuático' },
  { term: 'Reglamento', detail: 'CMAS Rules of Play v13.0' },
  { term: 'Categorías', detail: 'Masculino, femenino, mixto, master, formativo' },
]

export function HomePage() {
  return (
    <AppShell headerNav={<PublicTournamentsMenu />}>
      <main>
        <section className="grid gap-10 pt-10 sm:pt-14 lg:grid-cols-12 lg:items-start lg:gap-12">
          <div className="lg:col-span-7">
            <h1
              className="display-title rise"
              aria-label="Los torneos de hockey subacuático, en un solo lugar."
            >
              <span aria-hidden className="block">
                Los torneos de hockey
              </span>
              <span aria-hidden className="neon-word block w-fit">
                subacuático
              </span>
              <span aria-hidden className="block">
                en un solo lugar
              </span>
            </h1>
            <p
              className="rise mt-6 max-w-[56ch] text-base leading-relaxed text-frost-dim"
              style={{ animationDelay: '90ms' }}
            >
              Fixture, resultados, tabla de posiciones y sanciones. Cualquiera puede consultar sin
              cuenta, y cualquier persona registrada puede organizar su torneo.
            </p>
          </div>

          <aside
            className="rise lg:col-span-5 lg:border-l lg:border-emerald/20 lg:pl-10"
            style={{ animationDelay: '180ms' }}
          >
            <dl className="panel divide-y divide-emerald/15 overflow-hidden">
              {facts.map((fact) => (
                <div key={fact.term} className="px-5 py-4">
                  <dt className="label">{fact.term}</dt>
                  <dd className="mt-1.5 text-sm leading-relaxed text-frost">{fact.detail}</dd>
                </div>
              ))}
            </dl>
          </aside>
        </section>

        <section aria-labelledby="torneos" className="mt-12 pb-4 sm:mt-16">
          <div className="flex items-end justify-between gap-4 pb-3">
            <h2 id="torneos" className="label">
              Torneos publicados
            </h2>
            <Counter />
          </div>
          <hr className="rule" />
          <div className="mt-6">
            <PublicTournaments />
          </div>
        </section>
      </main>
    </AppShell>
  )
}

function Counter() {
  const configured = isSupabaseConfigured
  const query = useQuery({ ...publicTournamentsQuery, enabled: configured })

  const value = !configured || query.isPending || query.isError ? '—' : String(query.data.length)

  return (
    <span
      className="font-display text-xs tabular-nums tracking-[0.2em] text-gold"
      aria-label={`${value} torneos publicados`}
    >
      {value}
    </span>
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
