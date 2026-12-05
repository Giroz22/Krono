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
    // La lista la comparten varias piezas de la misma pantalla (franja *En vivo*, tabla de partidos,
    // tablero). Sin `staleTime`, cada una que se monta vuelve a pedir la misma vista: la ficha
    // pública pedía `match_overview` tres veces. Con 15 s, la segunda y la tercera leen la copia
    // fresca; Realtime sigue invalidando en cada cambio, así que el dato no se atrasa por esto.
    staleTime: 15_000,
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
