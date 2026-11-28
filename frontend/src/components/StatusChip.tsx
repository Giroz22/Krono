import type { Database } from '@/lib/database.types'
import { statusLabel } from '@/lib/labels'

export type StatusChipProps = {
  status: Database['public']['Enums']['tournament_status']
}

/**
 * Estado de un torneo. La palabra manda y la forma del punto la acompaña (anillo, círculo lleno,
 * cuadrado lleno, cuadrado hueco): el color nunca es la única señal.
 */
export function StatusChip({ status }: StatusChipProps) {
  return <span className={`chip chip--${status}`}>{statusLabel(status)}</span>
}
