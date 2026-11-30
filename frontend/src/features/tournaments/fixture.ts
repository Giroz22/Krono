import { queryOptions } from '@tanstack/react-query'
import type { Database } from '@/lib/database.types'
import { getSupabase } from '@/lib/supabase'

/**
 * Fixture del torneo: los cruces generados.
 *
 * Se leen de la tabla porque la RLS ya decide qué partidos existen para quien mira. La generación
 * es una RPC: el cuadro lo arma el servidor, no el cliente.
 */

export type Match = Database['public']['Tables']['matches']['Row']

export const matchesQuery = (tournamentId: string) =>
  queryOptions({
    queryKey: ['panel', 'matches', tournamentId],
    queryFn: async (): Promise<Match[]> => {
      const { data, error } = await getSupabase()
        .from('matches')
        .select('*')
        .eq('tournament_id', tournamentId)
        .order('phase', { ascending: true })
        .order('round', { ascending: true })
        .order('slot', { ascending: true })

      if (error) throw new Error(error.message)
      return data ?? []
    },
  })

export async function generateFixture(tournamentId: string, replace = false): Promise<number> {
  const { data, error } = await getSupabase().rpc('generate_fixture', {
    p_tournament_id: tournamentId,
    p_replace: replace,
  })
  if (error) throw error
  return data ?? 0
}

/** Traducción de los códigos de `generate_fixture`; nunca se muestra el código. */
export function fixtureErrorMessage(failure: unknown): string {
  const code = (failure as { code?: string })?.code
  if (code === 'KR040') return 'Necesitás al menos dos equipos para generar el fixture.'
  if (code === 'KR041') return 'El torneo ya tiene fixture. Regenerarlo lo reemplaza.'
  if (code === 'KR042') return 'Hay resultados cargados: el fixture ya no se puede regenerar.'
  if (code === 'KR013') return 'Solo quien administra el torneo puede generar el fixture.'
  return 'No pudimos generar el fixture. Probá de nuevo.'
}
