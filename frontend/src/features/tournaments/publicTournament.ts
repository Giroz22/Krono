import { queryOptions } from '@tanstack/react-query'
import type { Database } from '@/lib/database.types'
import { getSupabase } from '@/lib/supabase'

/**
 * Consulta pública de un torneo, por slug.
 *
 * No hay RPC ni pantalla paralela: se lee la tabla y **la RLS decide**. Un borrador o un torneo
 * privado no existen para quien no tiene sesión (`tournaments_select_visible`), así que la pantalla
 * responde "no encontramos ese torneo en vez de un 403 que confirmaría que existe.
 *
 * Los partidos, equipos, planteles, eventos y el reloj se leen con las consultas del panel
 * (`matchesOverviewQuery`, `teamsQuery`, `playersQuery`, `matchClockQuery`, `matchEventsQuery`):
 * son las mismas filas, con los mismos permisos y el mismo Realtime. Lo que cambia es que acá no
 * hay ningún control de la mesa.
 */
export type PublicTournament = Database['public']['Tables']['tournaments']['Row']

export const publicTournamentBySlugQuery = (slug: string) =>
  queryOptions({
    queryKey: ['public', 'tournament', slug],
    queryFn: async (): Promise<PublicTournament | null> => {
      const { data, error } = await getSupabase()
        .from('tournaments')
        .select('*')
        .eq('slug', slug)
        .maybeSingle()

      if (error) throw new Error(error.message)
      return data
    },
  })
