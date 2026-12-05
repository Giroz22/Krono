import { queryOptions } from '@tanstack/react-query'
import type { Database } from '@/lib/database.types'
import { getSupabase } from '@/lib/supabase'
import type { PlayerWithProfile } from '@/features/tournaments/players'

/**
 * Equipos de la persona y la página de un equipo.
 *
 * `my_teams` es la vista que abre el apartado *Equipos*: los equipos donde la persona
 * participa —como organizadora, delegada, capitana, vice o jugadora— con su rol. La vista corre
 * con `security_invoker`, así que la RLS de `teams` es la que decide qué filas existen; acá no se
 * filtra nada.
 *
 * La página del equipo lee la tabla `teams` por id. Es la misma fila para el panel y para el
 * público: cuando el torneo no es visible, la consulta no devuelve nada y la pantalla responde
 * "no encontramos ese equipo" sin distinguir "no existe" de "no podés verlo".
 */

export type MyTeam = Database['public']['Views']['my_teams']['Row']
export type TeamRow = Database['public']['Tables']['teams']['Row']
export type TeamPlayer = PlayerWithProfile

/** Lo mínimo del torneo para volver a él desde la página del equipo. */
export type TeamTournament = Pick<
  Database['public']['Tables']['tournaments']['Row'],
  'id' | 'slug' | 'name' | 'status' | 'is_public'
>

export const myTeamsQuery = (profileId: string) =>
  queryOptions({
    queryKey: ['panel', 'my-teams', profileId],
    queryFn: async (): Promise<MyTeam[]> => {
      const { data, error } = await getSupabase()
        .from('my_teams')
        .select('*')
        .order('tournament_name', { ascending: true })
        .order('name', { ascending: true })

      if (error) throw new Error(error.message)
      return data ?? []
    },
  })

export const teamQuery = (teamId: string) =>
  queryOptions({
    queryKey: ['team', teamId],
    queryFn: async (): Promise<TeamRow | null> => {
      const { data, error } = await getSupabase()
        .from('teams')
        .select('*')
        .eq('id', teamId)
        .maybeSingle()

      if (error) throw new Error(error.message)
      return data
    },
  })

export const teamPlayersQuery = (teamId: string) =>
  queryOptions({
    queryKey: ['team', teamId, 'players'],
    queryFn: async (): Promise<TeamPlayer[]> => {
      const { data, error } = await getSupabase()
        .from('players')
        .select('*, profiles ( avatar_path, display_name )')
        .eq('team_id', teamId)
        .order('cap_number', { ascending: true })

      if (error) throw new Error(error.message)
      return (data ?? []) as TeamPlayer[]
    },
  })

export const tournamentHeaderQuery = (tournamentId: string) =>
  queryOptions({
    queryKey: ['team-tournament', tournamentId],
    queryFn: async (): Promise<TeamTournament | null> => {
      const { data, error } = await getSupabase()
        .from('tournaments')
        .select('id, slug, name, status, is_public')
        .eq('id', tournamentId)
        .maybeSingle()

      if (error) throw new Error(error.message)
      return data
    },
  })

/**
 * Quién puede editar el equipo desde la pantalla: organizador, delegado, capitán y vice.
 * La lista viaja en `my_teams.my_role`; la base lo vuelve a decidir en cada RPC.
 */
export function canManageTeam(role: string | null | undefined): boolean {
  return (
    role === 'organizer' ||
    role === 'delegate' ||
    role === 'captain' ||
    role === 'vice_captain' ||
    // El administrador de plataforma manda en cualquier equipo, como en el torneo.
    role === 'platform_admin'
  )
}
