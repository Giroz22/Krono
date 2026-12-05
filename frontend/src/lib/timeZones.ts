/**
 * Husos horarios de la sede.
 *
 * El calendario guarda hora de pared («19:00 en la pileta»), no un instante. Para saber si un
 * partido está por empezar hace falta el huso de la sede: se guarda por torneo
 * (`tournaments.time_zone`, formato IANA) y lo aplica la base. Acá viven las dos cosas que el
 * navegador sí sabe: cuál es el huso de quien está creando el torneo y cómo nombrar la lista.
 */

/**
 * Huso del producto.
 *
 * Decisión del usuario (4/12): por ahora los torneos se juegan en **Bogotá, Colombia**, así que es
 * el valor por defecto del alta y de la columna en la base. No se deduce del navegador: el torneo de
 * una sede en otra zona se corrige en sus datos y nada más.
 */
export const DEFAULT_TIME_ZONE = 'America/Bogota'

/**
 * Husos de reserva para navegadores sin `Intl.supportedValuesOf` (Safari < 15.4).
 *
 * Es la lista corta de la región; el resto del mundo queda sin elegir, pero el torneo funciona con
 * el que ya tenga guardado.
 */
const FALLBACK_TIME_ZONES: readonly string[] = [
  DEFAULT_TIME_ZONE,
  'America/Montevideo',
  'America/Santiago',
  'America/Sao_Paulo',
  'America/Asuncion',
  'America/La_Paz',
  'America/Lima',
  'America/Bogota',
  'America/Caracas',
  'America/Mexico_City',
  'Europe/Madrid',
  'UTC',
]

/** Todos los husos que el navegador conoce, con su nombre legible, para el selector. */
export function timeZoneOptions(now = new Date()): { value: string; label: string }[] {
  return supportedTimeZones().map((zone) => ({ value: zone, label: timeZoneLabel(zone, now) }))
}

/**
 * `Buenos Aires · UTC−03:00`.
 *
 * El nombre del lugar se lee antes que el del huso: `America/Argentina/Buenos_Aires` es preciso y
 * también ilegible para quien solo quiere decir en qué ciudad se juega. El desfase al lado
 * desambigua las ciudades homónimas (Córdoba, Santiago…) y cambia solo si el huso lo hace.
 */
export function timeZoneLabel(timeZone: string, now = new Date()): string {
  const city = timeZone.split('/').slice(-1)[0]?.replace(/_/g, ' ') ?? timeZone
  const offset = offsetLabel(timeZone, now)
  return offset === null ? city : `${city} · ${offset}`
}

function supportedTimeZones(): string[] {
  const supported = (
    Intl as unknown as { supportedValuesOf?: (key: string) => string[] }
  ).supportedValuesOf
  const list = typeof supported === 'function' ? supported('timeZone') : []
  const zones = list.length > 0 ? list : [...FALLBACK_TIME_ZONES]
  return zones.includes(DEFAULT_TIME_ZONE) ? zones : [DEFAULT_TIME_ZONE, ...zones]
}

/** `UTC−03:00`. `null` cuando el navegador no sabe decirlo. */
function offsetLabel(timeZone: string, now: Date): string | null {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      timeZoneName: 'longOffset',
    }).formatToParts(now)
    const name = parts.find((part) => part.type === 'timeZoneName')?.value
    if (!name) return null
    // `longOffset` devuelve «GMT» para UTC y «GMT−03:00» para el resto.
    return name.replace('GMT', 'UTC').replace('UTC+00:00', 'UTC').replace('UTC-00:00', 'UTC')
  } catch {
    return null
  }
}
