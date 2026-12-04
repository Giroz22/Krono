import { useSession } from '@/features/auth/session'
import { AdminSection } from '@/features/platformAdmin/AdminSection'
import { AdminAccounts } from '@/features/platformAdmin/AdminAccounts'

/**
 * Apartado *Cuentas* de `/admin`: quién está registrado y quién administra la plataforma.
 *
 * La consulta vive adentro de `AdminAccounts` y no en el layout: no se pide desde *Torneos* ni
 * desde *Auditoría*. La cifra del encabezado que había acá se fue: repetía, tres centímetros más
 * arriba, el «4 cuentas registradas · 1 administrador de plataforma» que ya dice el bloque.
 */
export function AdminAccountsPage() {
  const session = useSession()

  // El layout ya cortó el paso sin sesión; el tipo no lo sabe y esta página no tiene nada que
  // decir sin el identificador de quien mira (sus propias acciones van deshabilitadas).
  if (session.status !== 'authenticated') return null

  return (
    <AdminSection title="Cuentas">
      <AdminAccounts currentProfileId={session.user.id} />
    </AdminSection>
  )
}
