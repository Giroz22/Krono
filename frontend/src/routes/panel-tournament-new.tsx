import { EyeOff } from 'lucide-react'
import { StatusChip } from '@/components/StatusChip'
import { useSession } from '@/features/auth/session'
import { BackToTournaments } from '@/features/tournaments/BackToTournaments'
import { TournamentForm } from '@/features/tournaments/TournamentForm'

/**
 * Alta de un torneo (`/panel/torneos/nuevo`).
 *
 * Una pantalla, una tarea: completar el alta. El formulario es el contenido; la vuelta a mis
 * torneos es navegación discreta y no compite con *Crear torneo*.
 *
 * El estado inicial no se explica con una frase: el chip *Borrador* y el icono de ojo cerrado
 * dicen que el torneo nace sin visibilidad pública. Una línea de texto menos que leer antes de
 * empezar a escribir.
 */
export function PanelTournamentNewPage() {
  const session = useSession()
  // El layout ya exige sesión; esto solo le da al tipo un camino hasta `user`.
  if (session.status !== 'authenticated') return null

  return (
    <div>
      <BackToTournaments />

      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <h1 className="screen-title rise">
          Nuevo <span className="accent">torneo</span>
        </h1>
        <span className="rise flex items-center gap-2" style={{ animationDelay: '90ms' }}>
          <EyeOff aria-hidden className="icon text-frost-dim" size={16} />
          <span className="sr-only">No es visible al público</span>
          <StatusChip status="draft" />
        </span>
      </div>

      <div className="mt-6 max-w-3xl">
        <TournamentForm mode="create" profileId={session.user.id} />
      </div>
    </div>
  )
}
