import { Ban, FilePen, Flag, Megaphone, Play, type LucideIcon } from 'lucide-react'
import type { Database } from '@/lib/database.types'
import { statusLabel } from '@/lib/labels'

/**
 * Estado del torneo en la línea de datos: el icono dice qué es y la palabra lo confirma.
 *
 * Misma pieza que el resto de la información —icono + texto, sin chip ni caja—: el estado es un
 * dato del torneo, no una acción ni una alerta. El chip queda para las listas, donde el estado se
 * compara entre filas.
 */
const STATUS_ICONS: Record<Database['public']['Enums']['tournament_status'], LucideIcon> = {
  draft: FilePen,
  published: Megaphone,
  in_progress: Play,
  finished: Flag,
  cancelled: Ban,
}

export function TournamentStatusLine({
  status,
}: {
  status: Database['public']['Enums']['tournament_status']
}) {
  const Icon = STATUS_ICONS[status]

  return (
    <>
      <Icon aria-hidden className="icon shrink-0" size={16} />
      {statusLabel(status)}
    </>
  )
}
