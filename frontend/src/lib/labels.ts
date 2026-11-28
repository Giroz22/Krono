import type { Database } from './database.types'

export type PublicTournament = Pick<
  Database['public']['Tables']['tournaments']['Row'],
  'id' | 'slug' | 'name' | 'category' | 'status' | 'starts_on' | 'ends_on' | 'venue'
>

const categoryLabels: Record<
  Database['public']['Enums']['tournament_category'],
  string
> = {
  men: 'Masculino',
  women: 'Femenino',
  mixed: 'Mixto',
  master: 'Master',
  youth: 'Formativo',
}

const formatLabels: Record<Database['public']['Enums']['tournament_format'], string> = {
  round_robin: 'Todos contra todos',
  single_elimination: 'Eliminación directa',
  groups_playoff: 'Grupos y playoff',
}

const statusLabels: Record<Database['public']['Enums']['tournament_status'], string> = {
  draft: 'Borrador',
  published: 'Publicado',
  in_progress: 'En curso',
  finished: 'Finalizado',
}

/**
 * `my_tournaments.my_role`: `owner` o el `staff_role` (`admin` | `scorer` | `registrar`).
 * Se escribe completo: "staff" a secas no le dice a nadie qué puede hacer en la mesa.
 */
const roleLabels: Record<string, string> = {
  owner: 'Organizador',
  admin: 'Staff · administración',
  scorer: 'Staff · anotador',
  registrar: 'Staff · registrador',
}

export function statusLabel(status: Database['public']['Enums']['tournament_status']): string {
  return statusLabels[status]
}

export function myRoleLabel(role: string | null): string {
  if (!role) return 'Sin rol asignado'
  return roleLabels[role] ?? role
}

export function categoryLabel(category: PublicTournament['category']): string {
  return categoryLabels[category]
}

export function formatLabel(format: Database['public']['Enums']['tournament_format']): string {
  return formatLabels[format]
}

const dateFormatter = new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short' })

export function dateRangeLabel(startsOn: string | null, endsOn: string | null): string {
  if (!startsOn) return 'Fecha a confirmar'
  const start = dateFormatter.format(new Date(`${startsOn}T12:00:00`))
  if (!endsOn || endsOn === startsOn) return start
  return `${start} – ${dateFormatter.format(new Date(`${endsOn}T12:00:00`))}`
}

const dateTimeFormatter = new Intl.DateTimeFormat('es', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
})

/** Fecha con hora para el registro de auditoría: el orden importa, la hora decide. */
export function dateTimeLabel(iso: string | null): string {
  if (!iso) return '—'
  const value = new Date(iso)
  if (Number.isNaN(value.getTime())) return '—'
  return dateTimeFormatter.format(value)
}

const dayFormatter = new Intl.DateTimeFormat('es', { day: '2-digit', month: 'short', year: 'numeric' })

/** Fecha de alta de una cuenta, sin hora: es un dato de contexto, no un evento. */
export function dayLabel(iso: string | null): string {
  if (!iso) return '—'
  const value = new Date(iso)
  if (Number.isNaN(value.getTime())) return '—'
  return dayFormatter.format(value)
}
