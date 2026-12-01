import { queryOptions } from '@tanstack/react-query'
import type { Database } from '@/lib/database.types'
import { getSupabase } from '@/lib/supabase'

/**
 * Listado de partidos con reloj y marcador.
 *
 * Sale de `match_overview`, que calcula el reloj y los goles en la base: la lista no hace una
 * consulta por partido ni recalcula nada. La RLS de `matches` sigue decidiendo qué se ve.
 */
export type MatchOverview = Database['public']['Views']['match_overview']['Row']

export const matchesOverviewQuery = (tournamentId: string) =>
  queryOptions({
    queryKey: ['panel', 'match-overview', tournamentId],
    queryFn: async (): Promise<MatchOverview[]> => {
      const { data, error } = await getSupabase()
        .from('match_overview')
        .select('*')
        .eq('tournament_id', tournamentId)
      if (error) throw new Error(error.message)
      return data ?? []
    },
    // Realtime avisa de los cambios del partido; el intervalo es solo el latido de respaldo.
    refetchInterval: (query) =>
      (query.state.data ?? []).some((match) => match.clock_state === 'running') ? 15_000 : 60_000,
  })

export async function updateMatchSchedule(matchId: string, scheduledAt: string): Promise<void> {
  const { error } = await getSupabase().rpc('update_match_schedule', {
    p_match_id: matchId,
    p_scheduled_at: scheduledAt,
  })
  if (error) throw error
}
