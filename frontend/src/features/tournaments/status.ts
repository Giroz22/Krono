import type { Database } from '@/lib/database.types'

export type TournamentStatus = Database['public']['Enums']['tournament_status']

/**
 * El ciclo de vida del torneo, en un solo lugar.
 *
 * El estado no es una etiqueta que se elige: es un recorrido. La base valida exactamente esta tabla
 * (`set_tournament_status`, KR016) y la pantalla la repite para no ofrecer un paso que va a fallar.
 *
 * ```
 * draft       → published, cancelled
 * published   → draft (sin partidos jugados), in_progress, cancelled
 * in_progress → finished, cancelled
 * finished    → in_progress   (reabrir para corregir)
 * cancelled   → draft         (reactivar)
 * ```
 *
 * El primer partido de un torneo publicado lo pasa a `in_progress` en el servidor; el final y la
 * cancelación los decide el organizador. Retirar a borrador un torneo con partidos jugados se
 * rechaza: esconde resultados.
 */
export const STATUS_TRANSITIONS: Record<TournamentStatus, TournamentStatus[]> = {
  draft: ['published', 'cancelled'],
  published: ['draft', 'in_progress', 'cancelled'],
  in_progress: ['finished', 'cancelled'],
  finished: ['in_progress'],
  cancelled: ['draft'],
}

/** Los estados a los que se puede pasar desde el actual (el actual no se repite). */
export function nextStatuses(status: TournamentStatus): TournamentStatus[] {
  return STATUS_TRANSITIONS[status] ?? []
}

/** ¿Este paso existe en el ciclo de vida? Repetir el estado actual es un no-op válido. */
export function canTransition(from: TournamentStatus, to: TournamentStatus): boolean {
  return from === to || nextStatuses(from).includes(to)
}

/**
 * Cómo se nombra la visibilidad según el estado.
 *
 * En borrador la visibilidad todavía no es efectiva: el torneo no se anunció. Se dice *"Será"* para
 * no prometer una vidriera que no existe; al publicarse, la palabra pasa a *"Público"* o
 * *"Privado"*. Público lo ve cualquiera; privado lo ven el organizador, el staff y las personas
 * invitadas que ya aceptaron.
 */
export function visibilityWord(status: TournamentStatus, isPublic: boolean): string {
  const draft = status === 'draft'
  if (isPublic) return draft ? 'Será público' : 'Público'
  return draft ? 'Será privado' : 'Privado'
}

/** La frase completa de la visibilidad, para el `title` y para quien no ve el icono. */
export function visibilityHint(status: TournamentStatus, isPublic: boolean): string {
  const draft = status === 'draft'
  if (isPublic) {
    return draft ? 'Cualquiera lo verá cuando lo publiques.' : 'Cualquiera puede verlo.'
  }
  return draft
    ? 'Solo lo verán las personas invitadas cuando lo publiques.'
    : 'Solo lo ven las personas invitadas.'
}
