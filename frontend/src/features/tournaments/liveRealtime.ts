import { useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { getSupabase, isSupabaseConfigured } from '@/lib/supabase'
import { matchClockQuery, matchEventsQuery } from './liveMatch'

/**
 * Escucha de cambios del partido por Realtime.
 *
 * La base publica `matches` y `match_events` (migración `20261202400000_realtime.sql`). Cuando algo
 * cambia, el cliente vuelve a pedir la muestra del servidor: el reloj nunca lo inventa el navegador,
 * solo lo **interpola** entre muestras mientras corre (ver `liveElapsedMs`).
 *
 * Si Realtime no está disponible —tabla sin publicar, red caída—, el latido del `refetchInterval`
 * sigue trayendo la verdad. El panel degrada a consultas periódicas, no a un reloj congelado.
 */
export function useMatchRealtime(matchId: string, tournamentId: string): void {
  const queryClient = useQueryClient()

  useEffect(() => {
    if (!isSupabaseConfigured) return
    const client = getSupabase()

    const invalidate = () => {
      void queryClient.invalidateQueries({ queryKey: matchClockQuery(matchId).queryKey })
      void queryClient.invalidateQueries({ queryKey: matchEventsQuery(matchId).queryKey })
      void queryClient.invalidateQueries({ queryKey: ['panel', 'match-overview', tournamentId] })
    }

    const channel = client
      .channel(`match:${matchId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'matches', filter: `id=eq.${matchId}` },
        invalidate,
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'match_events', filter: `match_id=eq.${matchId}` },
        invalidate,
      )
      .subscribe()

    return () => {
      void client.removeChannel(channel)
    }
  }, [matchId, tournamentId, queryClient])
}

/**
 * Escucha los partidos del torneo para refrescar la lista.
 *
 * `matches` se filtra por torneo. `match_events` no tiene torneo —cuelga del partido—, así que se
 * escucha la tabla y la RLS decide qué llega; el volumen es el de una mesa operando, no el de un
 * tablero público. Un gol anula una fila de partido que la lista ya tiene: sin este segundo canal, el
 * marcador de la lista esperaría al latido.
 */
export function useTournamentMatchesRealtime(tournamentId: string): void {
  const queryClient = useQueryClient()

  useEffect(() => {
    if (!isSupabaseConfigured || tournamentId === '') return
    const client = getSupabase()

    const invalidate = () => {
      void queryClient.invalidateQueries({ queryKey: ['panel', 'match-overview', tournamentId] })
    }

    const channel = client
      .channel(`tournament-matches:${tournamentId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'matches', filter: `tournament_id=eq.${tournamentId}` },
        invalidate,
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'match_events' }, invalidate)
      .subscribe()

    return () => {
      void client.removeChannel(channel)
    }
  }, [tournamentId, queryClient])
}
