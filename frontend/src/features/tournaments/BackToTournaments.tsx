import { Link } from '@tanstack/react-router'
import { ArrowLeft } from 'lucide-react'

/**
 * Vuelta al apartado de torneos desde una pantalla hija (alta o detalle).
 *
 * El riel ya lleva a `Mis torneos`, pero en pantalla angosta está cerrado y en el detalle hace
 * falta una salida visible: es un enlace discreto, con el alto táctil del sistema, no un botón
 * que compita con la acción dominante de la pantalla.
 */
export function BackToTournaments() {
  return (
    <Link to="/panel" className="link-quiet inline-flex min-h-[44px] items-center gap-1.5 text-sm">
      <ArrowLeft aria-hidden className="icon" size={14} />
      Mis torneos
    </Link>
  )
}
