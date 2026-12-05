import { queryOptions } from '@tanstack/react-query'
import type { Database } from '@/lib/database.types'
import { getSupabase } from '@/lib/supabase'

/**
 * Deportistas del torneo.
 *
 * La RLS decide qué planteles existen para quien mira; el alta, la corrección y la baja pasan por
 * RPC porque el servidor valida gorro único por equipo, capitanías y el cupo del torneo
 * (`squad_max`, regla 3.1.1). El cliente no inserta filas.
 */

export type Player = Database['public']['Tables']['players']['Row']
export type PlayerStatus = Database['public']['Enums']['player_status']

export const playersQuery = (tournamentId: string) =>
  queryOptions({
    queryKey: ['panel', 'players', tournamentId],
    queryFn: async (): Promise<Player[]> => {
      const { data, error } = await getSupabase()
        .from('players')
        .select('*')
        .eq('tournament_id', tournamentId)
        .order('cap_number', { ascending: true })

      if (error) throw new Error(error.message)
      return data ?? []
    },
  })

export type PlayerInput = {
  /** Vacío = registrado en el torneo, todavía sin equipo: el gorro tampoco existe. */
  teamId: string | null
  firstName: string
  lastName: string
  capNumber: number | null
  /** Categoría del torneo. Obligatoria; el servidor la valida (KR037). */
  category: string
  isCaptain: boolean
  isViceCaptain: boolean
}

export async function createPlayer(tournamentId: string, input: PlayerInput): Promise<Player> {
  const { data, error } = await getSupabase().rpc('create_player', {
    p_tournament_id: tournamentId,
    // Los tipos generados no reflejan el null del argumento uuid; PostgREST lo envía igual.
    p_team_id: input.teamId as string,
    p_first_name: input.firstName.trim(),
    // El vacío viaja como cadena vacía: el servidor la guarda como NULL.
    p_last_name: input.lastName.trim(),
    p_cap_number: input.capNumber as number,
    p_category: input.category.trim(),
    p_is_captain: input.isCaptain,
    p_is_vice_captain: input.isViceCaptain,
  })
  if (error) throw error
  if (!data) throw new Error('create_player_no_row')
  return data
}

export async function updatePlayer(
  playerId: string,
  input: PlayerInput & { status: PlayerStatus },
): Promise<Player> {
  const { data, error } = await getSupabase().rpc('update_player', {
    p_player_id: playerId,
    // Los tipos generados no reflejan el null del argumento uuid; PostgREST lo envía igual.
    p_team_id: input.teamId as string,
    p_first_name: input.firstName.trim(),
    // El vacío viaja como cadena vacía: el servidor la guarda como NULL.
    p_last_name: input.lastName.trim(),
    p_cap_number: input.capNumber as number,
    p_category: input.category.trim(),
    p_is_captain: input.isCaptain,
    p_is_vice_captain: input.isViceCaptain,
    p_status: input.status,
  })
  if (error) throw error
  if (!data) throw new Error('update_player_no_row')
  return data
}

export async function deletePlayer(playerId: string): Promise<void> {
  const { error } = await getSupabase().rpc('delete_player', { p_player_id: playerId })
  if (error) throw error
}

/**
 * El gorro, solo el gorro: la puerta del capitán y del vice, y la de la propia persona.
 *
 * `update_player` mueve de equipo, cambia capitanías y el estado, y exige administrar el torneo;
 * esta función existe para que el autoservicio (SCOPE-V1 §10) no tenga que repartir ese poder.
 *
 * El gorro puede ir vacío: el equipo se arma antes de saber los números, así que vacío deja el
 * número pendiente en lugar de obligar a inventarlo.
 */
export async function setPlayerCap(playerId: string, capNumber: number | null): Promise<Player> {
  const { data, error } = await getSupabase().rpc('set_player_cap', {
    p_player_id: playerId,
    // Los tipos generados no reflejan el null del argumento integer; PostgREST lo envía igual.
    p_cap_number: capNumber as number,
  })
  if (error) throw error
  if (!data) throw new Error('set_player_cap_no_row')
  return data
}

export async function updateTeam(input: { teamId: string; name: string }): Promise<void> {
  const { error } = await getSupabase().rpc('update_team', {
    // Los tipos generados no reflejan el null del argumento uuid; PostgREST lo envía igual.
    p_team_id: input.teamId as string,
    p_name: input.name.trim(),
  })
  if (error) throw error
}

export const PLAYER_STATUS_LABELS: Record<PlayerStatus, string> = {
  enabled: 'Habilitado',
  suspended: 'Suspendido',
  inactive: 'Dado de baja',
}

/** Traducción de los códigos del plantel; ningún código crudo llega a la pantalla. */
export function playerErrorMessage(failure: unknown): string {
  const code = (failure as { code?: string })?.code
  if (code === 'KR060') return 'El nombre necesita entre 2 y 40 caracteres.'
  if (code === 'KR061') return 'El número de gorro va del 1 al 99.'
  if (code === 'KR062') return 'Ese gorro ya lo usa otro jugador del equipo.'
  if (code === 'KR063') return 'El equipo ya llegó al máximo de jugadores del torneo.'
  if (code === 'KR064') return 'El equipo ya tiene capitán.'
  if (code === 'KR065') return 'El equipo ya tiene vicecapitán.'
  if (code === 'KR037') return 'Elegí la categoría del deportista.'
  if (code === 'KR038') return 'El gorro y la capitanía se asignan cuando el deportista tiene equipo.'
  if (code === 'KR067') return 'El equipo elegido no pertenece a este torneo.'
  if (code === 'KR068') return 'Ese nombre de equipo ya existe en el torneo.'
  if (code === 'KR098') return 'El torneo ya terminó y no se edita.'
  if (code === 'KR013') return 'Solo quien administra el torneo puede cambiar el plantel.'
  return 'No pudimos guardar el cambio.'
}
