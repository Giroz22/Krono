import type { Database } from '@/lib/database.types'
import { getSupabase } from '@/lib/supabase'
import type { TournamentCategory, TournamentFormat } from './tournamentValidation'

/**
 * Alta de un torneo (RPC `public.create_tournament`).
 *
 * El cliente manda **solo lo que la persona completó**. El dueño lo pone el servidor
 * (`auth.uid()`) y el estado también: el torneo nace en `draft`. Mandar `owner_id` o `status`
 * desde acá sería pedirle a la base que confíe en el navegador.
 *
 * Los vacíos viajan como ausentes y no como cadena vacía: la RPC guarda `NULL` y un borrador sin
 * fechas ni sede sigue siendo un borrador válido.
 */

export type CreatedTournament = Database['public']['Functions']['create_tournament']['Returns']

export type CreateTournamentInput = {
  name: string
  category: TournamentCategory
  format: TournamentFormat
  startsOn: string
  endsOn: string
  venue: string
  /** Huso IANA de la sede: con él, la hora del calendario se vuelve un instante. */
  timeZone: string
}

export async function createTournament(input: CreateTournamentInput): Promise<CreatedTournament> {
  const venue = input.venue.trim()

  const { data, error } = await getSupabase().rpc('create_tournament', {
    p_name: input.name.trim(),
    p_category: input.category,
    p_format: input.format,
    p_starts_on: input.startsOn === '' ? undefined : input.startsOn,
    p_ends_on: input.endsOn === '' ? undefined : input.endsOn,
    p_venue: venue === '' ? undefined : venue,
    p_time_zone: input.timeZone,
  })

  if (error) throw error
  if (!data) throw new Error('create_tournament_no_row')
  return data
}
