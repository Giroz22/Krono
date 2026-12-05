import type { Database } from '@/lib/database.types'
import { getSupabase } from '@/lib/supabase'
import type { CreateTournamentInput } from './createTournament'

/**
 * Edición de un torneo (`public.update_tournament`).
 *
 * Manda el torneo completo, no un parche: el formulario siempre tiene todos los campos cargados y
 * un campo vacío significa "borrar el dato". El slug, el estado y el dueño no viajan: no se editan
 * por acá.
 *
 * `id` es la llave estable; el resto del mundo conoce el torneo por su slug, que es la URL.
 */

export type UpdatedTournament = Database['public']['Functions']['update_tournament']['Returns']

export async function updateTournament(
  id: string,
  input: CreateTournamentInput,
): Promise<UpdatedTournament> {
  const venue = input.venue.trim()

  const { data, error } = await getSupabase().rpc('update_tournament', {
    p_id: id,
    p_name: input.name.trim(),
    p_category: input.category,
    p_format: input.format,
    p_starts_on: input.startsOn === '' ? undefined : input.startsOn,
    p_ends_on: input.endsOn === '' ? undefined : input.endsOn,
    p_venue: venue === '' ? undefined : venue,
    p_time_zone: input.timeZone,
  })

  if (error) throw error
  if (!data) throw new Error('update_tournament_no_row')
  return data
}
