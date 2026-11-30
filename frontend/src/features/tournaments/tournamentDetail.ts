import { queryOptions } from '@tanstack/react-query'
import type { Database } from '@/lib/database.types'
import { getSupabase } from '@/lib/supabase'

/**
 * Detalle de un torneo propio, por slug.
 *
 * Sale de `public.my_tournaments` (`security_invoker`) y no de la tabla: es la misma fila que ya
 * usa el listado del panel, con `my_role` incluido. La vista —y debajo la RLS de `tournaments`—
 * es el límite de lo que se ve, así que un borrador ajeno **no existe** para esta consulta: la
 * pantalla responde "no encontramos ese torneo" sin inventar un 403 que revelaría que sí existe.
 */

export type TournamentDetail = Database['public']['Views']['my_tournaments']['Row']

export const tournamentBySlugQuery = (slug: string) =>
  queryOptions({
    queryKey: ['panel', 'tournament', slug],
    queryFn: async (): Promise<TournamentDetail | null> => {
      const { data, error } = await getSupabase()
        .from('my_tournaments')
        .select('*')
        .eq('slug', slug)
        .maybeSingle()

      if (error) throw new Error(error.message)
      return data
    },
  })
