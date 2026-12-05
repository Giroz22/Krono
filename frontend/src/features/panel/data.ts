import { queryOptions } from '@tanstack/react-query'
import type { Database } from '@/lib/database.types'
import { getSupabase } from '@/lib/supabase'

/**
 * Datos de `/panel`.
 *
 * Los torneos salen de `public.my_tournaments` (`security_invoker`): la vista ya trae solo los
 * torneos donde la persona organiza u opera, con su rol. No se filtra en el cliente ni se
 * recalcula nada: lo que RLS deja ver es exactamente lo que se muestra.
 */

export type MyTournament = Database['public']['Views']['my_tournaments']['Row']

export type MyProfile = Pick<
  Database['public']['Tables']['profiles']['Row'],
  'display_name' | 'locale' | 'avatar_path' | 'banner_path' | 'category'
>

export const myTournamentsQuery = (profileId: string) =>
  queryOptions({
    queryKey: ['panel', 'my-tournaments', profileId],
    queryFn: async (): Promise<MyTournament[]> => {
      const { data, error } = await getSupabase()
        .from('my_tournaments')
        .select('*')
        .order('starts_on', { ascending: true, nullsFirst: false })
        .order('name', { ascending: true })

      if (error) throw new Error(error.message)
      return data ?? []
    },
  })

export const myProfileQuery = (profileId: string) =>
  queryOptions({
    queryKey: ['panel', 'profile', profileId],
    queryFn: async (): Promise<MyProfile | null> => {
      const { data, error } = await getSupabase()
        .from('profiles')
        .select('display_name, locale, avatar_path, banner_path, category')
        .eq('id', profileId)
        .maybeSingle()

      if (error) throw new Error(error.message)
      return data
    },
    // El perfil se pide desde varias piezas de la misma pantalla (entrada de cuenta, panel de
    // ajustes, ficha de la persona): sin `staleTime`, cada montaje vuelve a pedirlo —tres veces en
    // una sola visita—. Los cambios de perfil ya invalidan esta clave (`ProfilePanel`), así que la
    // copia no se queda vieja.
    staleTime: 60_000,
  })

export const PANEL_LOCALES = ['es', 'en'] as const
export type PanelLocale = (typeof PANEL_LOCALES)[number]

export function localeLabel(locale: PanelLocale): string {
  return locale === 'en' ? 'Inglés (en)' : 'Español (es)'
}
