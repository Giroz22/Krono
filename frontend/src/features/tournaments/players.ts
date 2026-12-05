import { queryOptions } from '@tanstack/react-query'
import type { Database } from '@/lib/database.types'
import { MEDIA_BUCKETS, type MediaBucket } from '@/lib/media'
import { getSupabase } from '@/lib/supabase'
import type { StaffRole } from './staff'

/**
 * Deportistas del torneo.
 *
 * La RLS decide qué planteles existen para quien mira; el alta, la corrección y la baja pasan por
 * RPC porque el servidor valida gorro único por equipo, capitanías y el cupo del torneo
 * (`squad_max`, regla 3.1.1). El cliente no inserta filas.
 */

export type Player = Database['public']['Tables']['players']['Row']
export type PlayerStatus = Database['public']['Enums']['player_status']

/** La cuenta vinculada a la fila del plantel, con lo que el torneo toma de ella. */
export type PlayerProfile = {
  avatar_path: string | null
  display_name: string
}

/** Fila del plantel con su cuenta: la foto y el apodo público viajan con el deportista. */
export type PlayerWithProfile = Player & { profiles?: PlayerProfile | null }

export const playersQuery = (tournamentId: string) =>
  queryOptions({
    queryKey: ['panel', 'players', tournamentId],
    queryFn: async (): Promise<PlayerWithProfile[]> => {
      const { data, error } = await getSupabase()
        .from('players')
        .select('*, profiles ( avatar_path, display_name )')
        .eq('tournament_id', tournamentId)
        .order('cap_number', { ascending: true })

      if (error) throw new Error(error.message)
      return (data ?? []) as PlayerWithProfile[]
    },
  })

/**
 * La foto que se muestra: la de la fila del torneo y, si no tiene, la de la cuenta.
 *
 * Son buckets distintos (`player-photos` y `avatars`): la ruta de una no sirve en el otro, así que
 * el respaldo viaja con su bucket. La foto de perfil nunca se copia a la fila; se resuelve al leer
 * y sigue a la persona cuando la cambia.
 */
export type PlayerPhoto = { bucket: MediaBucket; path: string }

export function playerPhoto(player: PlayerWithProfile): PlayerPhoto | null {
  if (player.photo_path) {
    return { bucket: MEDIA_BUCKETS.playerPhoto, path: player.photo_path }
  }
  if (player.profiles?.avatar_path) {
    return { bucket: MEDIA_BUCKETS.profileAvatar, path: player.profiles.avatar_path }
  }
  return null
}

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
  input: PlayerInput & { status: PlayerStatus; isParticipant: boolean },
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
    p_is_participant: input.isParticipant,
  })
  if (error) throw error
  if (!data) throw new Error('update_player_no_row')
  return data
}

/**
 * Los roles de staff de una persona del torneo: se reemplazan de una vez.
 *
 * La puerta es del dueño del torneo y de la administración de plataforma; el staff `admin`
 * administra datos, no permisos. La cuenta tiene que estar vinculada: un invitado no es staff.
 */
export async function setPlayerStaffRoles(
  playerId: string,
  roles: StaffRole[],
): Promise<Player> {
  const { data, error } = await getSupabase().rpc('set_player_staff_roles', {
    p_player_id: playerId,
    p_roles: roles,
  })
  if (error) throw error
  if (!data) throw new Error('set_player_staff_roles_no_row')
  return data
}

/**
 * Corrección desde el equipo: nombre, apellido, gorro, categoría, apodo y capitanías.
 *
 * Es la puerta del capitán, el vice y el delegado (y también del torneo). No mueve de equipo ni
 * cambia el estado: eso sigue siendo de quien administra el torneo (`update_player`).
 */
export type TeamPlayerInput = {
  firstName: string
  lastName: string
  capNumber: number | null
  category: string
  nickname: string
  isCaptain: boolean
  isViceCaptain: boolean
}

export async function updateTeamPlayer(
  playerId: string,
  input: TeamPlayerInput,
): Promise<Player> {
  const { data, error } = await getSupabase().rpc('update_team_player', {
    p_player_id: playerId,
    p_first_name: input.firstName.trim(),
    p_last_name: input.lastName.trim(),
    // Los tipos generados no reflejan el null del argumento integer; PostgREST lo envía igual.
    p_cap_number: input.capNumber as number,
    p_category: input.category.trim(),
    p_nickname: input.nickname.trim(),
    p_is_captain: input.isCaptain,
    p_is_vice_captain: input.isViceCaptain,
  })
  if (error) throw error
  if (!data) throw new Error('update_team_player_no_row')
  return data
}

export async function deletePlayer(playerId: string): Promise<void> {
  const { error } = await getSupabase().rpc('delete_player', { p_player_id: playerId })
  if (error) throw error
}

/**
 * Apodo del deportista en el torneo. Vacío lo borra.
 *
 * La puerta es angosta a propósito: la persona vinculada edita el suyo y quien administra el
 * torneo edita el de cualquiera. El nombre del plantel no cambia.
 */
export async function setPlayerNickname(
  playerId: string,
  nickname: string | null,
): Promise<Player> {
  const { data, error } = await getSupabase().rpc('set_player_nickname', {
    p_player_id: playerId,
    p_nickname: nickname ?? '',
  })
  if (error) throw error
  if (!data) throw new Error('set_player_nickname_no_row')
  return data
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
  if (code === 'KR099') return 'El apodo admite hasta 30 caracteres.'
  if (code === 'KR100') return 'Solo el organizador del torneo reparte roles.'
  if (code === 'KR101') return 'Para darle un rol de staff, primero vinculá una cuenta.'
  if (code === 'KR102') return 'La persona necesita al menos un rol.'
  if (code === 'KR103') return 'Un staff sin rol de jugador no puede tener equipo ni gorro.'
  if (code === 'KR013') return 'Solo quien administra el torneo puede cambiar el plantel.'
  return 'No pudimos guardar el cambio.'
}
