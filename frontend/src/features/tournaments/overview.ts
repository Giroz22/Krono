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

/** El lado del partido que viste gorros blancos; el otro viste negro. */
export type WhiteSide = Database['public']['Enums']['match_side']

/**
 * Cambia el lado que viste gorros blancos de un partido.
 *
 * No mueve horario ni cancha: el color es un atributo del partido, igual que la cancha o el reloj.
 * La base decide si se puede —quien administra el torneo y solo antes de que el partido arranque—
 * y acá solo se manda la decisión.
 */
export async function setMatchWhiteSide(matchId: string, whiteSide: WhiteSide): Promise<void> {
  const { error } = await getSupabase().rpc('set_match_white_side', {
    p_match_id: matchId,
    p_white_side: whiteSide,
  })
  if (error) throw error
}

/**
 * Traducción de los rechazos de `set_match_white_side`. Nunca se muestra el código.
 *
 * Cada frase dice el motivo y, cuando lo hay, la salida: el partido está en juego, el torneo es de
 * otra persona, la sesión venció. La base vuelve a decidir; acá se explica sin repetir su lógica.
 */
export function whiteSideErrorMessage(
  failure: unknown,
  fallback = 'No pudimos cambiar los gorros. Probá de nuevo.',
): string {
  const code = (failure as { code?: string })?.code
  switch (code) {
    case 'KR012':
      return 'Tu sesión venció: volvé a entrar para cambiar los gorros.'
    case 'KR013':
      return 'Solo quien administra el torneo puede cambiar los gorros.'
    case 'KR050':
      return 'Ese partido ya no existe. Puede que lo hayan borrado.'
    case 'KR051':
      return 'El partido está en juego: los gorros se cambian antes de arrancar o después de terminar.'
    case 'KR055':
      return 'Elegí un lado del partido: local o visitante.'
    default:
      return fallback
  }
}
