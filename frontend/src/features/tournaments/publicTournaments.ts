import { queryOptions } from '@tanstack/react-query'
import { getSupabase } from '@/lib/supabase'
import type { PublicTournament } from '@/lib/labels'

/**
 * Torneos visibles para el público.
 *
 * La fuente de verdad es RLS: la política `tournaments_select_visible` ya esconde borradores
 * y torneos privados. Los filtros de acá son explícitos para no depender de la política y
 * para que la consulta use el índice (status, is_public).
 */
export const publicTournamentsQuery = queryOptions({
  queryKey: ['tournaments', 'public'],
  queryFn: async (): Promise<PublicTournament[]> => {
    const { data, error } = await getSupabase()
      .from('tournaments')
      .select('id, slug, name, category, status, starts_on, ends_on, venue, banner_path')
      .eq('is_public', true)
      .neq('status', 'draft')
      .order('starts_on', { ascending: true, nullsFirst: false })
      .order('name', { ascending: true })

    if (error) {
      throw new Error(error.message)
    }
    return data ?? []
  },
})
