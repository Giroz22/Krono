import { queryOptions } from '@tanstack/react-query'
import type { Database } from '@/lib/database.types'
import { getSupabase } from '@/lib/supabase'

/**
 * Programación automática.
 *
 * El torneo declara sus días de juego (cada uno con hora de inicio y de fin) y el servidor reparte
 * los partidos pendientes en esas ventanas. Un partido que ya se jugó o empezó no se mueve.
 */

export type TournamentDay = Database['public']['Tables']['tournament_days']['Row']

export const tournamentDaysQuery = (tournamentId: string) =>
  queryOptions({
    queryKey: ['panel', 'tournament-days', tournamentId],
    queryFn: async (): Promise<TournamentDay[]> => {
      const { data, error } = await getSupabase()
        .from('tournament_days')
        .select('*')
        .eq('tournament_id', tournamentId)
        .order('day', { ascending: true })
      if (error) throw new Error(error.message)
      return data ?? []
    },
  })

/** Día editable en la ventana: fecha y ventana horaria. */
export type DayWindow = { day: string; startsAt: string; endsAt: string }

export type TournamentCourt = Database['public']['Tables']['tournament_courts']['Row']

export const tournamentCourtsQuery = (tournamentId: string) =>
  queryOptions({
    queryKey: ['panel', 'tournament-courts', tournamentId],
    queryFn: async (): Promise<TournamentCourt[]> => {
      const { data, error } = await getSupabase()
        .from('tournament_courts')
        .select('*')
        .eq('tournament_id', tournamentId)
        .order('position', { ascending: true })
      if (error) throw new Error(error.message)
      return data ?? []
    },
  })

/**
 * Canchas activas, en orden de grilla.
 *
 * Las que se quitaron quedan en la tabla —inactivas— para no borrar el nombre de lo ya jugado: la
 * ventana solo muestra las que cuentan para programar.
 */
export function activeCourtNames(courts: TournamentCourt[]): string[] {
  return courts
    .filter((court) => court.is_active)
    .sort((a, b) => a.position - b.position)
    .map((court) => court.name)
}

/** Guarda las canchas y reprograma. Devuelve cuántos partidos quedaron programados. */
export async function saveTournamentCourts(
  tournamentId: string,
  names: string[],
): Promise<number> {
  const { data, error } = await getSupabase().rpc('set_tournament_courts', {
    p_tournament_id: tournamentId,
    p_courts: names.map((name) => name.trim()).filter((name) => name !== ''),
  })
  if (error) throw error
  return Number(data ?? 0)
}

/** Guarda los días y reprograma. Devuelve cuántos partidos quedaron programados. */
export async function saveTournamentDays(
  tournamentId: string,
  days: DayWindow[],
): Promise<number> {
  const { data, error } = await getSupabase().rpc('set_tournament_days', {
    p_tournament_id: tournamentId,
    p_days: days.map((day) => ({
      day: day.day,
      starts_at: day.startsAt,
      ends_at: day.endsAt,
    })),
  })
  if (error) throw error
  return Number(data ?? 0)
}

/**
 * Fechas del torneo entre `starts_on` y `ends_on`, con la ventana que ya tengan guardada o la de
 * 09:00 a 18:00. Es la lista que la ventana muestra para editar.
 */
export function tournamentDays(
  startsOn: string | null,
  endsOn: string | null,
  saved: TournamentDay[],
): DayWindow[] {
  if (!startsOn) return []

  const last = endsOn && endsOn >= startsOn ? endsOn : startsOn
  const days: DayWindow[] = []
  const cursor = new Date(`${startsOn}T00:00:00`)
  const end = new Date(`${last}T00:00:00`)

  // Un torneo no tiene 300 días: el tope evita un bucle largo por una fecha mal escrita.
  for (let index = 0; index < 60 && cursor <= end; index += 1) {
    const key = cursor.toISOString().slice(0, 10)
    const existing = saved.find((day) => day.day === key)
    days.push({
      day: key,
      startsAt: existing ? existing.starts_at.slice(0, 5) : '09:00',
      endsAt: existing ? existing.ends_at.slice(0, 5) : '18:00',
    })
    cursor.setDate(cursor.getDate() + 1)
  }

  return days
}

/** Cuántos partidos entran en una ventana, según el hueco de cada partido. */
export function slotsPerDay(
  startsAt: string,
  endsAt: string,
  slotMinutes: number,
): number {
  const [startHour, startMinute] = startsAt.split(':').map(Number)
  const [endHour, endMinute] = endsAt.split(':').map(Number)
  const minutes = (endHour! * 60 + endMinute!) - (startHour! * 60 + startMinute!)
  return minutes <= 0 ? 0 : Math.floor(minutes / Math.max(1, slotMinutes))
}
