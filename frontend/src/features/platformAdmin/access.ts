import { queryOptions, useQuery } from '@tanstack/react-query'
import { queryClient } from '@/app/query'
import { getSupabase, isSupabaseConfigured } from '@/lib/supabase'

/**
 * ¿La sesión actual es administradora de plataforma?
 *
 * La fuente de verdad es RLS: `platform_admins` solo devuelve filas a quien ya tiene el rol, así
 * que una respuesta vacía significa "no" sin necesidad de una función extra. Esto decide qué se
 * *muestra*; lo que se *puede hacer* lo decide la base en cada RPC (KR001 si no corresponde).
 */
export const platformAdminQuery = (profileId: string) =>
  queryOptions({
    queryKey: ['platform_admin', profileId],
    queryFn: async (): Promise<boolean> => {
      const { data, error } = await getSupabase()
        .from('platform_admins')
        .select('profile_id')
        .eq('profile_id', profileId)
        .maybeSingle()

      if (error) throw new Error(error.message)
      return data !== null
    },
    staleTime: 5 * 60_000,
  })

export type PlatformAdminFlag = {
  /** `loading` mientras no se sabe: la interfaz no adelanta una respuesta que todavía no tiene. */
  status: 'loading' | 'admin' | 'member' | 'error'
  isAdmin: boolean
  /** Reintento del chequeo de rol, para la pantalla que no pudo confirmarlo. */
  refetch: () => void
}

export function usePlatformAdminFlag(profileId: string | null): PlatformAdminFlag {
  const query = useQuery({
    ...platformAdminQuery(profileId ?? 'no-session'),
    enabled: Boolean(profileId) && isSupabaseConfigured,
  })

  const refetch = () => {
    void query.refetch()
  }

  if (!isSupabaseConfigured || !profileId) return { status: 'member', isAdmin: false, refetch }
  if (query.isPending) return { status: 'loading', isAdmin: false, refetch }
  if (query.isError) return { status: 'error', isAdmin: false, refetch }
  return { status: query.data ? 'admin' : 'member', isAdmin: query.data === true, refetch }
}

/**
 * Guard de ruta. Devuelve `false` solo cuando sabe con certeza que la persona no es
 * administradora; si no hay sesión, si el build no está configurado o si la consulta falla,
 * devuelve `null` y deja que la pantalla muestre su propio estado (nunca un 404 por un corte
 * de red).
 */
export async function resolvePlatformAdmin(): Promise<boolean | null> {
  if (!isSupabaseConfigured) return null
  try {
    const { data } = await getSupabase().auth.getSession()
    const userId = data.session?.user.id
    if (!userId) return false
    return await queryClient.fetchQuery(platformAdminQuery(userId))
  } catch {
    return null
  }
}
