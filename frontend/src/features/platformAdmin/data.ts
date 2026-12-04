import { queryOptions } from '@tanstack/react-query'
import type { Database, Json } from '@/lib/database.types'
import { getSupabase } from '@/lib/supabase'

/**
 * Datos de `/admin`, tal como los expone el contrato del backend.
 *
 * Nada de esto se calcula en el cliente: los torneos los devuelve `tournaments` (RLS le da al
 * administrador la política aditiva que ve todo), las cuentas salen de `list_platform_accounts()`
 * y la auditoría es la tabla cruda en orden descendente. Las acciones son RPC `security definer`:
 * si el rol no corresponde, la base responde `KR001` y la interfaz traduce el código.
 */

export type AdminTournament = Pick<
  Database['public']['Tables']['tournaments']['Row'],
  | 'id'
  | 'slug'
  | 'name'
  | 'category'
  | 'status'
  | 'is_public'
  | 'starts_on'
  | 'ends_on'
  | 'venue'
>

export type PlatformAccount =
  Database['public']['Functions']['list_platform_accounts']['Returns'][number]

type AuditRow = Pick<
  Database['public']['Tables']['admin_audit_log']['Row'],
  'id' | 'actor_id' | 'action' | 'target_kind' | 'target_id' | 'detail' | 'created_at'
>

/** Lo que la interfaz necesita para contar una fila de auditoría con nombres, no con uuid. */
export type AuditEntry = AuditRow & {
  actorName: string | null
  targetName: string | null
}

export const AUDIT_PAGE_SIZE = 50

export const adminKeys = {
  tournaments: ['admin', 'tournaments'] as const,
  accounts: ['admin', 'accounts'] as const,
  audit: ['admin', 'audit'] as const,
  publicTournaments: ['tournaments', 'public'] as const,
}

export const adminTournamentsQuery = queryOptions({
  queryKey: adminKeys.tournaments,
  queryFn: async (): Promise<AdminTournament[]> => {
    const { data, error } = await getSupabase()
      .from('tournaments')
      .select('id, slug, name, category, status, is_public, starts_on, ends_on, venue')
      .order('starts_on', { ascending: true, nullsFirst: false })
      .order('name', { ascending: true })

    if (error) throw new Error(error.message)
    return data ?? []
  },
})

export const platformAccountsQuery = queryOptions({
  queryKey: adminKeys.accounts,
  queryFn: async (): Promise<PlatformAccount[]> => {
    const { data, error } = await getSupabase().rpc('list_platform_accounts')
    if (error) throw error
    return data ?? []
  },
})

function detailField(detail: Json, key: string): string | null {
  if (typeof detail !== 'object' || detail === null || Array.isArray(detail)) return null
  const value = detail[key]
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null
}

export const auditLogQuery = queryOptions({
  queryKey: adminKeys.audit,
  queryFn: async (): Promise<AuditEntry[]> => {
    const { data, error } = await getSupabase()
      .from('admin_audit_log')
      .select('id, actor_id, action, target_kind, target_id, detail, created_at')
      .order('created_at', { ascending: false })
      .limit(AUDIT_PAGE_SIZE)

    if (error) throw error
    const rows = data ?? []
    if (rows.length === 0) return []

    // Los nombres se resuelven aparte porque el log guarda uuid (y a propósito no tiene FK al
    // objetivo: la fila sobrevive al borrado). Perfiles y torneos son legibles para el
    // administrador; si un nombre no está, la fila se muestra igual sin inventarlo.
    const profileIds = new Set<string>()
    const tournamentIds = new Set<string>()

    for (const row of rows) {
      if (row.actor_id) profileIds.add(row.actor_id)
      if (row.target_kind === 'tournament') tournamentIds.add(row.target_id)
      if (row.target_kind === 'profile' && !detailField(row.detail, 'display_name')) {
        profileIds.add(row.target_id)
      }
    }

    const profileNames = new Map<string, string>()
    if (profileIds.size > 0) {
      const { data: profiles } = await getSupabase()
        .from('profiles')
        .select('id, display_name')
        .in('id', [...profileIds])
      for (const profile of profiles ?? []) profileNames.set(profile.id, profile.display_name)
    }

    const tournamentNames = new Map<string, string>()
    if (tournamentIds.size > 0) {
      const { data: tournaments } = await getSupabase()
        .from('tournaments')
        .select('id, name')
        .in('id', [...tournamentIds])
      for (const tournament of tournaments ?? []) tournamentNames.set(tournament.id, tournament.name)
    }

    return rows.map((row) => {
      const deletedName = detailField(row.detail, 'display_name')
      const targetName =
        row.target_kind === 'tournament'
          ? (tournamentNames.get(row.target_id) ?? null)
          : (profileNames.get(row.target_id) ?? deletedName)

      return {
        ...row,
        actorName: row.actor_id ? (profileNames.get(row.actor_id) ?? null) : null,
        targetName,
      }
    })
  },
})

/* --- Acciones: cada una es una RPC. El error crudo se propaga para traducir su código. --- */

export async function unpublishTournament(tournamentId: string): Promise<void> {
  const { error } = await getSupabase().rpc('unpublish_tournament', {
    target_tournament_id: tournamentId,
  })
  if (error) throw error
}

/**
 * Borra el torneo y todo lo que cuelga de él (equipos, plantel, fixture, días, canchas, eventos,
 * staff e invitaciones) y deja la fila de auditoría. Irreversible; no hay vuelta desde la interfaz.
 */
export async function deleteTournament(tournamentId: string): Promise<void> {
  const { error } = await getSupabase().rpc('delete_tournament', {
    target_tournament_id: tournamentId,
  })
  if (error) throw error
}

export async function grantPlatformAdmin(profileId: string): Promise<void> {
  const { error } = await getSupabase().rpc('grant_platform_admin', {
    target_profile_id: profileId,
  })
  if (error) throw error
}

export async function revokePlatformAdmin(profileId: string): Promise<void> {
  const { error } = await getSupabase().rpc('revoke_platform_admin', {
    target_profile_id: profileId,
  })
  if (error) throw error
}

export async function deletePlatformAccount(profileId: string): Promise<void> {
  const { error } = await getSupabase().rpc('delete_platform_account', {
    target_profile_id: profileId,
  })
  if (error) throw error
}
