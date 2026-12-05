import type { Database } from '@/lib/database.types'

/**
 * Estado del partido, deducido del reloj.
 *
 * El cronograma manda: un partido programado a las 19:00 está **programado** hasta que la hora se
 * acerca, pasa a **próximo a iniciar** cuando falta poco y a **retrasado** cinco minutos después de
 * la hora si nadie lo arrancó. Nadie cambia el estado a mano y no se guarda en ningún lado: sale de
 * comparar el reloj con la hora del partido, así que cambia solo mientras la pantalla está abierta.
 *
 * Los husos y los umbrales **no** se calculan acá. La base ya convierte la hora de pared de la sede
 * en el instante `scheduled_at_utc` (con el huso del torneo) y entrega los dos umbrales
 * (`starts_soon_at`, `late_at`). Este módulo solo compara instantes: si el huso estuviera
 * reimplementado en el navegador, dos personas en provincias distintas verían dos estados distintos.
 *
 * docs/SCOPE-V1.md §4.0.
 */

export type MatchStatus =
  | 'finished'
  | 'running'
  | 'paused'
  | 'unscheduled'
  | 'scheduled'
  | 'upcoming'
  | 'delayed'

/** Lo que la vista de partidos (`match_overview`) entrega para deducir el estado. */
export type ScheduleSnapshot = {
  clock_state: Database['public']['Enums']['match_clock_state'] | null
  /** Instante de la hora programada. `null` cuando el partido no tiene horario. */
  scheduled_at_utc: string | null
  /** Desde cuándo el partido está «próximo a iniciar». */
  starts_soon_at: string | null
  /** Desde cuándo el partido está «retrasado». */
  late_at: string | null
}

/**
 * El estado del partido en este instante.
 *
 * El orden importa: lo que ya pasó en la cancha manda sobre el horario. Un partido terminado no
 * vuelve a «programado» aunque su hora siga en el futuro, y uno que arrancó antes de hora no se
 * reporta como programado.
 */
export function matchStatus(match: ScheduleSnapshot, now: number): MatchStatus {
  const clock = match.clock_state ?? 'idle'
  if (clock === 'finished') return 'finished'
  if (clock === 'running') return 'running'
  if (clock === 'paused') return 'paused'

  const startsSoon = instant(match.starts_soon_at)
  const late = instant(match.late_at)
  if (startsSoon === null || late === null) return 'unscheduled'

  if (now < startsSoon) return 'scheduled'
  if (now < late) return 'upcoming'
  return 'delayed'
}

const STATUS_LABELS: Record<MatchStatus, string> = {
  finished: 'Finalizado',
  running: 'En juego',
  paused: 'Pausa',
  unscheduled: 'Sin programar',
  scheduled: 'Programado',
  upcoming: 'Próximo a iniciar',
  delayed: 'Retrasado',
}

export function matchStatusLabel(status: MatchStatus): string {
  return STATUS_LABELS[status]
}

/**
 * Cómo se pinta cada estado.
 *
 * Lo que reclama atención se pinta: «próximo a iniciar» en verde y «retrasado» en el dorado de los
 * avisos. Lo demás queda en el gris de los datos de contexto, porque no pide nada.
 */
export function matchStatusTone(status: MatchStatus): string {
  if (status === 'upcoming') return 'text-emerald'
  if (status === 'delayed') return 'text-gold'
  if (status === 'finished' || status === 'unscheduled' || status === 'scheduled') {
    return 'text-frost-dim'
  }
  return 'text-frost'
}

/**
 * Cuánto falta para la hora, en el idioma de la mesa: «en 12 min», «ahora», «7 min».
 *
 * Solo hay número cuando el dato sirve para decidir: dentro de la ventana de arranque o con el
 * partido ya atrasado. Un «en 143 410 min» a dos meses del torneo no informa nada —para eso está la
 * columna de horario— y ensucia la tabla.
 *
 * Se redondea hacia arriba para que el minuto que está por empezar cuente: a las 18:59:30 un partido
 * de las 19:00 todavía es «en 1 min», no «ahora».
 */
export function startHint(match: ScheduleSnapshot, now: number): string | null {
  const status = matchStatus(match, now)
  if (status !== 'upcoming' && status !== 'delayed') return null

  const scheduled = instant(match.scheduled_at_utc)
  if (scheduled === null) return null

  const minutes = Math.ceil((scheduled - now) / 60_000)
  if (minutes > 0) return `en ${minutes} min`
  if (minutes === 0) return 'ahora'
  return `${-minutes} min`
}

/** Texto del instante, o `null` si no hay: una fecha que no vino no es una fecha inválida. */
function instant(value: string | null): number | null {
  if (!value) return null
  const parsed = Date.parse(value)
  return Number.isNaN(parsed) ? null : parsed
}
