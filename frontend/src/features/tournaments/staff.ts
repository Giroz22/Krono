import { queryOptions } from '@tanstack/react-query'
import type { Database } from '@/lib/database.types'
import { getSupabase } from '@/lib/supabase'

/**
 * Quiénes operan el torneo: el staff designado por el organizador.
 *
 * Se lee la tabla y no una vista porque la RLS ya decide quién puede verla: `tournament_staff`
 * selecciona para quien es miembro o para quien administra el torneo. El nombre visible viene de
 * `profiles`, que es público por diseño (no guarda email ni teléfono: eso vive en `auth.users` y no
 * se expone por la Data API).
 */

export type StaffRole = Database['public']['Enums']['staff_role']

export type TournamentStaffMember = {
  profileId: string
  /** Una persona puede tener varios roles de staff; el panel los muestra juntos. */
  roles: StaffRole[]
  displayName: string
}

/** El orden en que se nombran los roles: el que más puede, primero. */
const STAFF_ROLE_ORDER: StaffRole[] = ['admin', 'scorer', 'registrar']

/** El embed se tipa como objeto: `profile_id` apunta a una fila única de `profiles`. */
type StaffRow = {
  profile_id: string
  role: StaffRole
  profiles: { display_name: string } | null
}

export const tournamentStaffQuery = (tournamentId: string) =>
  queryOptions({
    queryKey: ['panel', 'staff', tournamentId],
    queryFn: async (): Promise<TournamentStaffMember[]> => {
      const { data, error } = await getSupabase()
        .from('tournament_staff')
        .select('profile_id, role, profiles ( display_name )')
        .eq('tournament_id', tournamentId)
        .order('created_at', { ascending: true })

      if (error) throw new Error(error.message)

      const members = new Map<string, TournamentStaffMember>()
      for (const row of (data ?? []) as unknown as StaffRow[]) {
        const member = members.get(row.profile_id)
        if (member) {
          member.roles.push(row.role)
        } else {
          members.set(row.profile_id, {
            profileId: row.profile_id,
            roles: [row.role],
            displayName: row.profiles?.display_name ?? 'Sin nombre',
          })
        }
      }

      return [...members.values()].map((member) => ({
        ...member,
        roles: [...member.roles].sort(
          (a, b) => STAFF_ROLE_ORDER.indexOf(a) - STAFF_ROLE_ORDER.indexOf(b),
        ),
      }))
    },
  })
