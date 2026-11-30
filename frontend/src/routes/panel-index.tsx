import { useQuery } from '@tanstack/react-query'
import { useSession } from '@/features/auth/session'
import { MyTournaments } from '@/features/panel/MyTournaments'
import { CreateTournamentLink } from '@/features/panel/CreateTournamentLink'
import { myTournamentsQuery } from '@/features/panel/data'

/**
 * Mis torneos: el primer apartado del panel (`/panel`).
 *
 * Los torneos salen de `public.my_tournaments`, que ya filtra por RLS. Acá solo se presenta: la
 * tabla, su vacío y su error. El resto de la cuenta vive en `/panel/ajustes`.
 *
 * *Crear torneo* es la acción dominante del apartado y se dibuja una sola vez: en la cabecera
 * cuando ya hay torneos, y adentro del vacío cuando la lista está en cero (ahí el vacío es la
 * pantalla). Nunca en los dos lugares.
 */
export function PanelIndexPage() {
  const session = useSession()
  // El layout ya exige sesión; esto solo le da al tipo un camino hasta `user`.
  if (session.status !== 'authenticated') return null

  return <PanelTournaments profileId={session.user.id} />
}

function PanelTournaments({ profileId }: { profileId: string }) {
  const query = useQuery(myTournamentsQuery(profileId))
  // La misma consulta que alimenta la tabla y el contador: no hay un pedido extra por esto.
  const hasTournaments = (query.data?.length ?? 0) > 0

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        {/* El contador se lee junto al titular, en los dos anchos: es el tamaño de la lista, no
            una pieza del encabezado. La acción, cuando existe, ocupa el borde derecho. */}
        <div className="flex w-full items-end justify-between gap-4 sm:w-auto sm:justify-start sm:gap-6">
          <h1 className="screen-title rise">
            Mis <span className="accent">torneos</span>
          </h1>
          <TournamentCounter profileId={profileId} />
        </div>
        {hasTournaments ? <CreateTournamentLink /> : null}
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
        <MyTournaments profileId={profileId} />
      </div>
    </div>
  )
}

/**
 * Único detalle en dorado de la pantalla: cuántos torneos tiene el panel. Dice el sustantivo
 * (`3 torneos`), no solo el número: un numeral suelto al lado de un titular se lee como una nota
 * al pie o como un error de tipeo. En cero no se dibuja —el vacío ya lo dice con palabras— y
 * mientras el dato no llegó, una raya, porque un cero mentiría.
 */
function TournamentCounter({ profileId }: { profileId: string }) {
  const query = useQuery(myTournamentsQuery(profileId))
  const count = query.data?.length
  const noun = count === 1 ? 'torneo' : 'torneos'

  if (count !== undefined && count === 0) return null

  const value = count === undefined ? '—' : String(count)

  return (
    <span
      className="font-display text-xs tabular-nums tracking-[0.2em] text-gold"
      aria-label={`${value} ${noun} en tu panel`}
    >
      {value} {noun}
    </span>
  )
}
