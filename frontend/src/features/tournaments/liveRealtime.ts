import { useEffect, useId, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { getSupabase, isSupabaseConfigured } from '@/lib/supabase'
import { matchClockQuery, matchEventsQuery, nextClockChangeMs, type MatchClock } from './liveMatch'

/**
 * Escucha de cambios del partido por Realtime.
 *
 * La base publica `matches` y `match_events` (migración `20261202400000_realtime.sql`). Cuando algo
 * cambia, el cliente vuelve a pedir la muestra del servidor: el reloj nunca lo inventa el navegador,
 * solo lo **interpola** entre muestras mientras corre (ver `liveElapsedMs`).
 *
 * Al quedar suscripto se vuelve a pedir todo: entre la primera consulta y el canal abierto hay una
 * ventana en la que un cambio no llega a nadie. Vale también para una reconexión después de un corte
 * de red, que es el mismo caso con otra causa.
 *
 * Si Realtime no está disponible —tabla sin publicar, red caída—, el latido del `refetchInterval`
 * sigue trayendo la verdad. El panel degrada a consultas periódicas, no a un reloj congelado.
 *
 * **Un canal por componente, no por partido**: el cliente de Supabase devuelve la misma instancia
 * para un mismo nombre de canal, y agregarle callbacks cuando ya está suscripto rompe
 * (`cannot add postgres_changes callbacks … after subscribe()`). La ficha pública monta el tablero
 * y la lista al mismo tiempo, así que cada hook estrena su propio nombre con `useId`.
 *
 * **Devuelve cómo está la conexión**, para que la pantalla pueda decir que va por latido: `live`
 * con el canal suscripto, `polling` cuando el canal falló o no hay Realtime configurado, y
 * `connecting` mientras se abre. Si el canal no contesta en unos segundos se informa `polling`: una
 * pantalla no puede quedarse muda esperando algo que no va a llegar.
 */
export type RealtimeStatus = 'connecting' | 'live' | 'polling'

export function useMatchRealtime(matchId: string, tournamentId: string): RealtimeStatus {
  const queryClient = useQueryClient()
  const instance = useChannelInstance()
  const { value, bind, on, watch } = useChannelStatus()

  useEffect(() => {
    if (!isSupabaseConfigured) return
    const client = getSupabase()
    const stop = watch()

    const invalidate = () => {
      void queryClient.invalidateQueries({ queryKey: matchClockQuery(matchId).queryKey })
      void queryClient.invalidateQueries({ queryKey: matchEventsQuery(matchId).queryKey })
      void queryClient.invalidateQueries({ queryKey: ['panel', 'match-overview', tournamentId] })
    }
    bind(invalidate)

    const channel = client
      .channel(`match:${matchId}:${instance}`)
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
      .subscribe(on)

    return () => {
      stop()
      void client.removeChannel(channel)
    }
  }, [matchId, tournamentId, instance, queryClient, bind, on, watch])

  return value
}

/**
 * Escucha los partidos del torneo para refrescar la lista.
 *
 * `matches` y `match_events` se filtran por torneo (los eventos guardan su torneo además del
 * partido). La RLS decide igual qué llega; el volumen es el de una mesa operando, no el de un
 * tablero público. Un gol cambia el marcador de la lista: sin este segundo canal, esperaría al latido.
 */
export function useTournamentMatchesRealtime(tournamentId: string): RealtimeStatus {
  const queryClient = useQueryClient()
  const instance = useChannelInstance()
  const { value, bind, on, watch } = useChannelStatus()

  useEffect(() => {
    if (!isSupabaseConfigured || tournamentId === '') return
    const client = getSupabase()
    const stop = watch()

    const invalidate = () => {
      // La lista lee la vista y el mapa lee la tabla: un resultado que resuelve un cruce toca las
      // dos, así que se piden las dos claves. La tabla de posiciones cuelga del mismo movimiento.
      void queryClient.invalidateQueries({ queryKey: ['panel', 'match-overview', tournamentId] })
      void queryClient.invalidateQueries({ queryKey: ['panel', 'matches', tournamentId] })
      void queryClient.invalidateQueries({ queryKey: ['panel', 'standings', tournamentId] })
    }
    bind(invalidate)

    const channel = client
      .channel(`tournament-matches:${tournamentId}:${instance}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'matches', filter: `tournament_id=eq.${tournamentId}` },
        invalidate,
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'match_events',
          filter: `tournament_id=eq.${tournamentId}`,
        },
        invalidate,
      )
      .subscribe(on)

    return () => {
      stop()
      void client.removeChannel(channel)
    }
  }, [tournamentId, instance, queryClient, bind, on, watch])

  return value
}

/**
 * Estado del canal para un componente.
 *
 * Vive en un hook propio para no repetir en los dos canales la misma conversación de estados:
 * `SUBSCRIBED` es `live` y vuelve a pedir todo; un error, un timeout o el cierre es `polling`. Las
 * funciones se crean **una vez**, así los efectos no se re-suscriben en cada render.
 *
 * Si el canal no contesta en unos segundos se informa `polling`: una pantalla no puede quedarse muda
 * esperando algo que no va a llegar. `stop()` apaga la conversación al desmontar.
 */
function useChannelStatus() {
  const [value, setValue] = useState<RealtimeStatus>(() =>
    isSupabaseConfigured ? 'connecting' : 'polling',
  )
  const [handles] = useState(() => {
    let onSubscribed: (() => void) | null = null
    let alive = false

    return {
      /** El `invalidate` de este hook: corre al suscribirse y en cada reconexión. */
      bind(invalidate: () => void) {
        onSubscribed = invalidate
      },
      on(status: string) {
        if (!alive) return
        if (status === 'SUBSCRIBED') {
          setValue('live')
          onSubscribed?.()
          return
        }
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          setValue('polling')
        }
      },
      watch() {
        alive = true
        const timer = setTimeout(() => {
          if (alive) setValue((current) => (current === 'live' ? current : 'polling'))
        }, 6000)
        return () => {
          alive = false
          clearTimeout(timer)
        }
      },
    }
  })

  return { value, ...handles }
}

/**
 * Pide la muestra justo cuando el reloj cambia de estado solo.
 *
 * El fin de período, el entretiempo y el final del partido los deduce el servidor del tiempo, sin
 * que nadie apriete un botón (ver `nextClockChangeMs`). Realtime no avisa porque no hay escritura:
 * se pide la verdad en el instante exacto en que el estado cambia, y así el tablero no muestra
 * «corriendo» un período que ya terminó esperando al latido.
 */
export function useClockBoundary(
  matchId: string,
  clock: MatchClock | null | undefined,
  sampledAt: number,
): void {
  const queryClient = useQueryClient()

  useEffect(() => {
    if (!clock) return
    const ms = nextClockChangeMs(clock, sampledAt, Date.now())
    if (ms === null) return

    const timer = setTimeout(() => {
      void queryClient.invalidateQueries({ queryKey: matchClockQuery(matchId).queryKey })
      void queryClient.invalidateQueries({ queryKey: ['panel', 'match-overview'] })
    }, Math.max(250, ms + 500))

    return () => clearTimeout(timer)
  }, [matchId, clock, sampledAt, queryClient])
}

/** Sufijo estable por componente: dos suscripciones al mismo dato no comparten canal. */
function useChannelInstance(): string {
  return useId().replace(/[^a-zA-Z0-9]/g, '')
}
