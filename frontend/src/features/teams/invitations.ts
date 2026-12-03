import { queryOptions } from '@tanstack/react-query'
import type { Database } from '@/lib/database.types'
import { getSupabase } from '@/lib/supabase'

/**
 * Invitaciones por correo: la bandeja de la persona y la puerta del plantel.
 *
 * Nadie queda vinculado por decisión de otro: quien administra el equipo pide el correo, el
 * servidor busca la cuenta y devuelve una invitación pendiente; la persona la acepta o la rechaza
 * desde su bandeja (`respond_player_invite`). Toda la escritura pasa por RPC.
 */

export type PlayerInvite = Database['public']['Functions']['my_player_invites']['Returns'][number]

export const myPlayerInvitesQuery = (profileId: string) =>
  queryOptions({
    queryKey: ['panel', 'player-invites', profileId],
    queryFn: async (): Promise<PlayerInvite[]> => {
      const { data, error } = await getSupabase().rpc('my_player_invites')
      if (error) throw error
      return data ?? []
    },
  })

/** Invita a la cuenta dueña de ese correo a hacerse cargo de una fila del plantel. */
export async function invitePlayerByEmail(playerId: string, email: string): Promise<void> {
  const { error } = await getSupabase().rpc('invite_player_by_email', {
    p_player_id: playerId,
    p_email: email.trim(),
  })
  if (error) throw error
}

/** La decisión es de la persona invitada, nunca de quien invita. */
export async function respondPlayerInvite(inviteId: string, accept: boolean): Promise<void> {
  const { error } = await getSupabase().rpc('respond_player_invite', {
    p_invite_id: inviteId,
    p_accept: accept,
  })
  if (error) throw error
}

/** Traducción de los códigos de la invitación; ningún código crudo llega a la pantalla. */
export function inviteErrorMessage(failure: unknown): string {
  const code = (failure as { code?: string })?.code
  if (code === 'KR090') return 'Ese correo no tiene forma de correo.'
  if (code === 'KR091') return 'No hay una cuenta de Krono con ese correo.'
  if (code === 'KR092') return 'Esa persona ya tiene una invitación pendiente para este equipo.'
  if (code === 'KR093') return 'La invitación ya no está disponible: se respondió o se canceló.'
  if (code === 'KR094') return 'Esa fila del plantel ya está vinculada a una cuenta.'
  if (code === 'KR095') return 'Esa cuenta ya juega en otro equipo de este torneo.'
  if (code === 'KR096') return 'Ese deportista no pertenece a este equipo.'
  if (code === 'KR013') return 'Sólo quien administra el equipo puede invitar.'
  if (code === 'KR098') return 'El torneo ya terminó: no se edita el plantel.'
  return 'No pudimos completar la invitación. Probá de nuevo.'
}
