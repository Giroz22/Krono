import { AdminSection } from '@/features/platformAdmin/AdminSection'
import { AdminTournaments } from '@/features/platformAdmin/AdminTournaments'

/**
 * Apartado *Torneos* de `/admin`: todos los torneos de la plataforma.
 *
 * Es la página por defecto del panel (el índice de `/admin` redirige acá), así que es también la
 * única que consulta al entrar. Cuentas y auditoría no piden nada hasta que se entra a ellas.
 */
export function AdminTournamentsPage() {
  return (
    <AdminSection title="Torneos" note={<span className="note">Incluye borradores y privados</span>}>
      <AdminTournaments />
    </AdminSection>
  )
}
