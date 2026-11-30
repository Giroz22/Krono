import { AccountMenu } from './AccountMenu'
import { useSession } from './session'

/**
 * Entrada de sesión: **una sola pieza** para los dos estados. Con cuenta, el menú de la persona;
 * sin cuenta, el mismo menú con el bloque vacío y las dos puertas —*Entrar* y *Crear cuenta*—.
 * Lee el estado global; no abre su propia suscripción a Auth.
 *
 * `scope` decide qué contiene el menú: en el encabezado suma los destinos que ahí no existen y en
 * el riel del área privada solo reúne lo de la persona. La entrada en sí es la misma en los dos
 * lugares, y también lo es para un visitante.
 */
export function SessionEntry({ scope = 'site' }: { scope?: 'site' | 'panel' }) {
  const session = useSession()

  if (session.status === 'loading') {
    // Espacio reservado con la misma altura que el control: el encabezado no salta al llegar.
    return <span aria-hidden className="h-11 w-28" />
  }

  return (
    <AccountMenu
      user={session.status === 'authenticated' ? session.user : null}
      scope={scope}
    />
  )
}
