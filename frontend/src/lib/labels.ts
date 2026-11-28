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
