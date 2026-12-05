import { getSupabase } from '@/lib/supabase'

/**
 * Imágenes de identidad: las escrituras van por RPC porque la RLS no deja un `update` suelto.
 *
 * `teams` sólo se deja escribir a quien administra el torneo y `players` no tiene política de
 * update, así que la puerta del capitán, del delegado y de la propia persona es una función
 * (`set_team_photo`, `set_team_banner`, `set_player_photo`, `set_player_banner`). La ruta que se
 * manda ya viene validada por el bucket: `<id del dueño>/<archivo>`.
 */

/**
 * Banner del torneo: va directo a `tournaments` porque la RLS ya deja escribir a quien administra
 * y el constraint valida que la ruta sea de este torneo. Pasar vacío lo quita.
 */
export async function setTournamentBanner(tournamentId: string, path: string): Promise<void> {
  const { error } = await getSupabase()
    .from('tournaments')
    .update({ banner_path: path === '' ? null : path })
    .eq('id', tournamentId)
  if (error) throw error
}

export async function setTeamPhoto(teamId: string, path: string): Promise<void> {
  const { error } = await getSupabase().rpc('set_team_photo', {
    p_team_id: teamId,
    p_path: path,
  })
  if (error) throw error
}

export async function setTeamBanner(teamId: string, path: string): Promise<void> {
  const { error } = await getSupabase().rpc('set_team_banner', {
    p_team_id: teamId,
    p_path: path,
  })
  if (error) throw error
}

export async function setPlayerBanner(playerId: string, path: string): Promise<void> {
  const { error } = await getSupabase().rpc('set_player_banner', {
    p_player_id: playerId,
    p_path: path,
  })
  if (error) throw error
}

export async function setPlayerPhoto(playerId: string, path: string): Promise<void> {
  const { error } = await getSupabase().rpc('set_player_photo', {
    p_player_id: playerId,
    p_path: path,
  })
  if (error) throw error
}

/**
 * Banner personal: va directo a `profiles` porque la RLS ya deja escribir la fila propia y el
 * constraint valida que la ruta viva en la carpeta de la persona. No hace falta una función.
 */
export async function setProfileBanner(profileId: string, path: string): Promise<void> {
  const { error } = await getSupabase()
    .from('profiles')
    .update({ banner_path: path === '' ? null : path })
    .eq('id', profileId)
  if (error) throw error
}

/** Traducción de los códigos de imagen; ningún código crudo llega a la pantalla. */
export function mediaErrorMessage(failure: unknown): string {
  const code = (failure as { code?: string })?.code
  if (code === 'KR097') return 'La imagen quedó en una carpeta que no es de este equipo.'
  if (code === 'KR013') return 'Sólo quien administra el equipo puede cambiar sus imágenes.'
  if (code === 'KR041') return 'Sólo el equipo o la propia persona pueden cambiar esta imagen.'
  if (code === 'KR098') return 'El torneo ya terminó y no se edita.'
  return 'No pudimos guardar la imagen. Probá de nuevo.'
}
