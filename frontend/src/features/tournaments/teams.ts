import { queryOptions } from '@tanstack/react-query'
import type { Database } from '@/lib/database.types'
import { getSupabase } from '@/lib/supabase'

/**
 * Equipos de un torneo.
 *
 * Se leen de la tabla y no de una vista: la RLS ya decide qué equipos existen para quien mira
 * —los de un torneo propio, el del delegado, o los de un torneo publicado— y no hay nada que
 * recalcular en el cliente.
 *
 * El alta y la baja pasan por RPC porque el servidor valida el permiso, el nombre único dentro del
 * torneo y los límites de longitud. El cliente no inserta filas a mano.
 */

export type Team = Database['public']['Tables']['teams']['Row']

export const teamsQuery = (tournamentId: string) =>
  queryOptions({
    queryKey: ['panel', 'teams', tournamentId],
    queryFn: async (): Promise<Team[]> => {
      const { data, error } = await getSupabase()
        .from('teams')
        .select('*')
        .eq('tournament_id', tournamentId)
        .order('name', { ascending: true })

      if (error) throw new Error(error.message)
      return data ?? []
    },
  })

export type CreateTeamInput = { name: string }

export async function createTeam(
  tournamentId: string,
  input: CreateTeamInput,
): Promise<Team> {
  const { data, error } = await getSupabase().rpc('create_team', {
    p_tournament_id: tournamentId,
    p_name: input.name.trim(),
  })

  if (error) throw error
  if (!data) throw new Error('create_team_no_row')
  return data
}

export async function deleteTeam(teamId: string): Promise<void> {
  const { error } = await getSupabase().rpc('delete_team', { p_team_id: teamId })
  if (error) throw error
}

/** Traducción de los códigos de equipo; ningún código crudo llega a la pantalla. */
export function teamErrorMessage(failure: unknown): string {
  const code = (failure as { code?: string })?.code
  if (code === 'KR022') return 'Ya hay un equipo con ese nombre en este torneo.'
  if (code === 'KR020') return 'El nombre del equipo necesita entre 2 y 60 caracteres.'
  if (code === 'KR013') return 'Solo quien administra el torneo puede agregar equipos.'
  if (code === 'KR098') return 'El torneo ya terminó y no se edita.'
  return 'No pudimos crear el equipo. Probá de nuevo.'
}
