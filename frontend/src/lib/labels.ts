import type { Database } from './database.types'

export type PublicTournament = Pick<
  Database['public']['Tables']['tournaments']['Row'],
  'id' | 'slug' | 'name' | 'category' | 'status' | 'starts_on' | 'ends_on' | 'venue' | 'banner_path'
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
  custom: 'Personalizado',
}

/**
 * Opciones de los formularios de torneo, en el orden en que se ofrecen.
 *
 * Salen de acá y no del JSX: el formulario de alta y cualquier otro editor tienen que ofrecer
 * las mismas opciones con las mismas palabras, y un valor nuevo del enum se agrega en un solo
 * lugar.
 */
export const TOURNAMENT_CATEGORIES = [
  'men',
  'women',
  'mixed',
  'master',
  'youth',
] as const satisfies readonly Database['public']['Enums']['tournament_category'][]

export const TOURNAMENT_FORMATS = [
  'round_robin',
  'single_elimination',
  'groups_playoff',
  'custom',
] as const satisfies readonly Database['public']['Enums']['tournament_format'][]

const statusLabels: Record<Database['public']['Enums']['tournament_status'], string> = {
  draft: 'Borrador',
  published: 'Publicado',
  in_progress: 'En curso',
  finished: 'Finalizado',
  cancelled: 'Cancelado',
}

/**
 * `my_tournaments.my_role`: `owner`, el `staff_role` (`admin` | `scorer` | `registrar`) o el rol de
 * participación (delegado, capitán, vicecapitán, jugador).
 *
 * Se escribe completo: "staff" a secas no le dice a nadie qué puede hacer en la mesa, y un torneo se
 * puede jugar sin administrarlo.
 */
const staffRoleLabels: Record<string, string> = {
  admin: 'Administración',
  scorer: 'Anotador',
  registrar: 'Registrador',
}

/** El rol del staff, sin el prefijo: en una lista de staff la palabra «staff» sobra. */
export function staffRoleLabel(role: string): string {
  return staffRoleLabels[role] ?? role
}

export function statusLabel(status: Database['public']['Enums']['tournament_status']): string {
  return statusLabels[status]
}

export function myRoleLabel(role: string | null): string {
  if (!role) return 'Sin rol asignado'
  if (role === 'owner') return 'Organizador'
  // El administrador de plataforma no es dueño ni staff: manda sobre todos los torneos.
  if (role === 'platform_admin') return 'Administración de plataforma'
  // Los roles de la mesa se aclaran con el prefijo «Staff»; los de participación se dicen solos.
  if (role in staffRoleLabels) return `Staff · ${staffRoleLabel(role).toLowerCase()}`
  return teamRoleLabel(role)
}

/**
 * `my_teams.my_role`: el rol de la persona dentro del equipo.
 *
 * Es una palabra distinta de la del staff del torneo (`myRoleLabel`): un equipo no tiene
 * «anotador» y un torneo no tiene «capitán». Una sola fuente para cada vocabulario.
 */
const teamRoleLabels: Record<string, string> = {
  organizer: 'Organizador',
  delegate: 'Delegado',
  captain: 'Capitán',
  vice_captain: 'Vicecapitán',
  player: 'Jugador',
}

export function teamRoleLabel(role: string | null | undefined): string {
  if (!role) return 'Sin rol asignado'
  return teamRoleLabels[role] ?? role
}

export function categoryLabel(category: PublicTournament['category']): string {
  return categoryLabels[category]
}

export function formatLabel(format: Database['public']['Enums']['tournament_format']): string {
  return formatLabels[format]
}

export const categoryOptions = TOURNAMENT_CATEGORIES.map((value) => ({
  value,
  label: categoryLabels[value],
}))

export const formatOptions = TOURNAMENT_FORMATS.map((value) => ({
  value,
  label: formatLabels[value],
}))

const dateFormatter = new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short' })
const dateWithYearFormatter = new Intl.DateTimeFormat('es', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
})

/**
 * Rango de fechas del torneo.
 *
 * El año aparece cuando el dato lo necesita: un torneo de marzo de 2027 no puede leerse como
 * "12 mar" y confundirse con el de este año. Si el rango cruza el cambio de año, las dos puntas
 * lo llevan, porque "30 dic – 2 ene" sin años no dice qué enero es.
 *
 * Sin fecha de inicio no hay rango: el torneo está en borrador y decirlo con una frase es más
 * honesto que mostrar dos guiones.
 */
export function dateRangeLabel(startsOn: string | null, endsOn: string | null): string {
  if (!startsOn) return 'Fecha a confirmar'

  const start = new Date(`${startsOn}T12:00:00`)
  const end = endsOn && endsOn !== startsOn ? new Date(`${endsOn}T12:00:00`) : null
  const currentYear = new Date().getFullYear()
  const spansYears = end !== null && end.getFullYear() !== start.getFullYear()

  const format = (value: Date) =>
    value.getFullYear() === currentYear && !spansYears
      ? dateFormatter.format(value)
      : dateWithYearFormatter.format(value)

  // Un torneo de fin de semana no repite el mes ni el año: `14–15 mar 2027`. El rango completo
  // se escribe cuando el dato lo necesita.
  if (end && !spansYears && start.getMonth() === end.getMonth()) {
    const day = new Intl.DateTimeFormat('es', { day: 'numeric' })
    const monthYear = new Intl.DateTimeFormat('es', {
      month: 'short',
      ...(start.getFullYear() === currentYear ? {} : { year: 'numeric' }),
    })
    return `${day.format(start)}–${day.format(end)} ${monthYear.format(end)}`
  }

  const startText = format(start)
  if (!end) return startText
  return `${startText} – ${format(end)}`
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

/**
 * Fecha y hora del partido **en la pared de la sede**.
 *
 * `matches.scheduled_at` es un `timestamp` sin zona: la hora que el organizador escribió en el
 * calendario, no un instante. Se formatea en UTC a propósito para que ningún navegador la corra a su
 * huso: la mesa, el público de otra provincia y el que abre el link desde otro país leen la misma
 * hora, que es la de la pileta.
 */
const scheduleTimeFormatter = new Intl.DateTimeFormat('es', {
  day: '2-digit',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'UTC',
})

const scheduleDayFormatter = new Intl.DateTimeFormat('es', {
  day: '2-digit',
  month: 'short',
  timeZone: 'UTC',
})

/**
 * Fecha sin zona a partir del texto de la base (`2027-03-14T09:00:00`, o `2027-03-14` en una
 * columna `date`).
 *
 * Se arma como UTC para que el valor no dependa del huso de quien mira ni del de la máquina que
 * corre los tests. Devuelve `null` si el texto no tiene la forma esperada.
 */
export function wallClockDate(value: string | null): Date | null {
  if (!value) return null
  const naive = value.replace(' ', 'T').slice(0, 19)
  if (/^\d{4}-\d{2}-\d{2}$/.test(naive)) return new Date(`${naive}T00:00:00Z`)
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(naive)) return null
  return new Date(`${naive}Z`)
}

/** `14 mar, 09:00`. Sin fecha, «Sin programar»: es un partido que todavía no tiene horario. */
export function scheduleTimeLabel(value: string | null): string {
  const date = wallClockDate(value)
  return date ? scheduleTimeFormatter.format(date) : 'Sin programar'
}

const scheduleClockFormatter = new Intl.DateTimeFormat('es', {
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'UTC',
})

/**
 * `09:00`, solo la hora de la sede.
 *
 * En el mapa del torneo la hora sola alcanza: el día ya lo dice la fecha del cruce, y repetirlo en
 * cada nodo agrega un dato que nadie compara. Es la misma hora de pared que el resto del sistema.
 */
export function scheduleClockLabel(value: string | null): string | null {
  const date = wallClockDate(value)
  return date ? scheduleClockFormatter.format(date) : null
}

/** `14 mar`, solo el día: el historial de un deportista no necesita el minuto. */
export function scheduleDayLabel(value: string | null): string {
  const date = wallClockDate(value)
  return date ? scheduleDayFormatter.format(date) : 'Sin programar'
}

/** Fecha de alta de una cuenta, sin hora: es un dato de contexto, no un evento. */
export function dayLabel(iso: string | null): string {
  if (!iso) return '—'
  const value = new Date(iso)
  if (Number.isNaN(value.getTime())) return '—'
  return dayFormatter.format(value)
}
