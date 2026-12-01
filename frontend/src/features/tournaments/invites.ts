import { queryOptions } from '@tanstack/react-query'
import type { Database } from '@/lib/database.types'
import { getSupabase } from '@/lib/supabase'
import type { CreateTeamInput } from './teams'

/**
 * Publicación, inscripción y links de invitación de un torneo.
 *
 * Todo pasa por RPC: el token se genera en el servidor, la ventana de inscripción se valida allá y
 * los links no se pueden listar desde el cliente (la RLS de `tournament_invites` solo se la abre a
 * quien administra el torneo).
 */

export type TournamentInvite = Database['public']['Tables']['tournament_invites']['Row']
export type InviteKind = Database['public']['Enums']['invite_kind']
export type TeamMode = Database['public']['Enums']['team_mode']
export type ResolvedInvite = Database['public']['Functions']['resolve_invite']['Returns'][number]

export const invitesQuery = (tournamentId: string) =>
  queryOptions({
    queryKey: ['panel', 'invites', tournamentId],
    queryFn: async (): Promise<TournamentInvite[]> => {
      const { data, error } = await getSupabase()
        .from('tournament_invites')
        .select('*')
        .eq('tournament_id', tournamentId)
        .is('revoked_at', null)
        .order('created_at', { ascending: false })

      if (error) throw new Error(error.message)
      return data ?? []
    },
  })

export async function publishTournament(id: string) {
  const { data, error } = await getSupabase().rpc('publish_tournament', { p_id: id })
  if (error) throw error
  return data
}

export async function withdrawTournament(id: string) {
  const { data, error } = await getSupabase().rpc('withdraw_tournament', { p_id: id })
  if (error) throw error
  return data
}

export async function updateTournamentSettings(input: {
  id: string
  teamMode: TeamMode
  registrationOpen: boolean
  registrationClosesOn: string
  periodMinutes?: number
  timeoutSeconds?: number
  intermissionMinutes?: number
  timeoutsPerPeriod?: number
  slotBufferMinutes?: number
}) {
  const { data, error } = await getSupabase().rpc('update_tournament_settings', {
    p_id: input.id,
    p_team_mode: input.teamMode,
    p_registration_open: input.registrationOpen,
    p_registration_closes_on:
      input.registrationClosesOn === '' ? undefined : input.registrationClosesOn,
    p_period_minutes: input.periodMinutes,
    p_timeout_seconds: input.timeoutSeconds,
    p_intermission_minutes: input.intermissionMinutes,
    p_timeouts_per_period: input.timeoutsPerPeriod,
    p_slot_buffer_minutes: input.slotBufferMinutes,
  })
  if (error) throw error
  return data
}

export async function createInvite(input: {
  tournamentId: string
  kind: InviteKind
  role?: 'scorer' | 'registrar'
}) {
  const { data, error } = await getSupabase().rpc('create_invite', {
    p_tournament_id: input.tournamentId,
    p_kind: input.kind,
    p_role: input.kind === 'staff' ? (input.role ?? 'scorer') : undefined,
  })
  if (error) throw error
  return data
}

export async function revokeInvite(inviteId: string) {
  const { error } = await getSupabase().rpc('revoke_invite', { p_invite_id: inviteId })
  if (error) throw error
}

export async function resolveInvite(token: string): Promise<ResolvedInvite | null> {
  const { data, error } = await getSupabase().rpc('resolve_invite', { p_token: token })
  if (error) throw error
  return data?.[0] ?? null
}

export async function joinStaffWithToken(token: string): Promise<string> {
  const { data, error } = await getSupabase().rpc('join_staff_with_token', { p_token: token })
  if (error) throw error
  return data
}

export async function registerTeamWithToken(token: string, input: CreateTeamInput) {
  const club = input.club.trim()
  const { data, error } = await getSupabase().rpc('register_team_with_token', {
    p_token: token,
    p_name: input.name.trim(),
    p_club: club === '' ? undefined : club,
  })
  if (error) throw error
  return data
}

/** URL pública del link, con el base path de Pages incluido. */
export function inviteUrl(token: string): string {
  const base = import.meta.env.BASE_URL.replace(/\/$/, '')
  return `${window.location.origin}${base}/invitacion/${token}`
}

/** Estado del torneo: cinco estados, no solo borrador y publicado. */
export async function setTournamentStatus(
  id: string,
  status: Database['public']['Enums']['tournament_status'],
): Promise<void> {
  const { error } = await getSupabase().rpc('set_tournament_status', {
    p_id: id,
    p_status: status,
  })
  if (error) throw error
}

/** Visibilidad: público o privado, independiente del estado. */
export async function setTournamentPublic(id: string, isPublic: boolean): Promise<void> {
  const { error } = await getSupabase().rpc('set_tournament_public', {
    p_id: id,
    p_is_public: isPublic,
  })
  if (error) throw error
}
