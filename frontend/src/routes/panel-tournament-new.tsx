import { useSession } from '@/features/auth/session'
import { BackToTournaments } from '@/features/tournaments/BackToTournaments'
import { NewTournamentForm } from '@/features/tournaments/NewTournamentForm'

/**
 * Alta de un torneo (`/panel/torneos/nuevo`).
 *
 * Una pantalla, una tarea: completar el alta. El formulario es el contenido; la vuelta a mis
 * torneos es navegación discreta y no compite con *Crear torneo*.
 */
export function PanelTournamentNewPage() {
  const session = useSession()
  // El layout ya exige sesión; esto solo le da al tipo un camino hasta `user`.
  if (session.status !== 'authenticated') return null

  return (
    <div>
      <BackToTournaments />

      <h1 className="screen-title rise mt-2">
        Nuevo <span className="accent">torneo</span>
      </h1>

      <p
        className="rise mt-4 max-w-[58ch] text-sm leading-relaxed text-frost-dim"
        style={{ animationDelay: '90ms' }}
      >
        El torneo nace en borrador y no es visible al público. Con el nombre, la categoría y el
        formato ya existe; las fechas y la sede se completan después.
      </p>

      <hr className="rule mt-8" />

      <div className="mt-6 max-w-3xl">
        <NewTournamentForm profileId={session.user.id} />
      </div>
    </div>
  )
}
