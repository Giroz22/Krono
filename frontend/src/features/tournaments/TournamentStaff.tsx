import { useQuery } from '@tanstack/react-query'
import { UserRound } from 'lucide-react'
import { staffRoleLabel } from '@/lib/labels'
import { tournamentStaffQuery } from './staff'

/**
 * El staff del torneo, en una línea por persona.
 *
 * Es información, no administración: quién es staff se decide con el link de staff —que vive en la
 * misma sección, abajo— y se guarda en la base. Sin gente, una sola frase lo dice; no se dibuja una
 * tarjeta vacía.
 */
export function TournamentStaff({ tournamentId }: { tournamentId: string }) {
  const staff = useQuery(tournamentStaffQuery(tournamentId))

  if (staff.isPending) return null

  if (staff.isError) {
    return <p className="text-sm text-frost-dim">No pudimos cargar el staff.</p>
  }

  const members = staff.data ?? []
  if (members.length === 0) {
    return <p className="text-sm text-frost-dim">Sin staff todavía.</p>
  }

  return (
    <ul aria-label="Staff del torneo" className="flex flex-col gap-2">
      {members.map((member) => (
        <li key={member.profileId} className="flex items-center gap-2 text-sm text-frost">
          <UserRound aria-hidden className="icon text-frost-dim" size={16} />
          {member.displayName}
          <span className="text-frost-dim">
            {member.roles.map((role) => staffRoleLabel(role)).join(' · ')}
          </span>
        </li>
      ))}
    </ul>
  )
}
