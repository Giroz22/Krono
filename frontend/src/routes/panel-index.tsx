import { useQuery } from '@tanstack/react-query'
import { useSession } from '@/features/auth/session'
import { MyTournaments } from '@/features/panel/MyTournaments'
import { myTournamentsQuery } from '@/features/panel/data'

/**
 * Mis torneos: el primer apartado del panel (`/panel`).
 *
 * Los torneos salen de `public.my_tournaments`, que ya filtra por RLS. Acá solo se presenta: la
 * tabla, su vacío y su error. El resto de la cuenta vive en `/panel/ajustes`.
 */
export function PanelIndexPage() {
  const session = useSession()
  // El layout ya exige sesión; esto solo le da al tipo un camino hasta `user`.
  if (session.status !== 'authenticated') return null

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
        <h1 className="screen-title rise">
          Mis <span className="accent">torneos</span>
        </h1>
        <TournamentCounter profileId={session.user.id} />
      </div>

      <p
        className="rise mt-4 max-w-[58ch] text-sm leading-relaxed text-frost-dim"
        style={{ animationDelay: '90ms' }}
      >
        Los torneos que organizás y aquellos donde trabajás como staff, con su estado y sus
        fechas.
      </p>

      <hr className="rule mt-8" />

      <div className="mt-6">
        <MyTournaments profileId={session.user.id} />
      </div>
    </div>
  )
}

/**
 * Único detalle en dorado de la pantalla. Cuando el dato todavía no está, una raya: un cero
 * mentiría.
 */
function TournamentCounter({ profileId }: { profileId: string }) {
  const query = useQuery(myTournamentsQuery(profileId))
  const value = query.data ? String(query.data.length) : '—'

  return (
    <span
      className="font-display text-xs tabular-nums tracking-[0.2em] text-gold"
      aria-label={`${value} torneos en tu panel`}
    >
      {value}
    </span>
  )
}
