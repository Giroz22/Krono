import { Link } from '@tanstack/react-router'
import { LogIn } from 'lucide-react'
import { AccountMenu } from './AccountMenu'
import { useSession } from './session'

/**
 * Entrada de sesión: `Entrar` si no hay cuenta y, si la hay, la única entrada de cuenta de la
 * pantalla (avatar + nombre que abren el menú). Lee el estado global; no abre su propia
 * suscripción a Auth.
 *
 * `scope` decide qué contiene el menú: en el encabezado navega y en el riel del área privada
 * solo reúne lo de la persona. La entrada en sí es la misma en los dos lugares.
 */
export function SessionEntry({ scope = 'site' }: { scope?: 'site' | 'panel' }) {
  const session = useSession()

  if (session.status === 'authenticated') {
    return <AccountMenu user={session.user} scope={scope} />
  }

  if (session.status === 'loading') {
    // Espacio reservado con la misma altura que el enlace: el encabezado no salta al llegar.
    return <span aria-hidden className="h-11 w-16" />
  }

  return (
    <Link to="/login" className="header-link">
      <LogIn aria-hidden className="icon" size={14} />
      Entrar
    </Link>
  )
}
