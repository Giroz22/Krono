import { Link } from '@tanstack/react-router'
import { LogIn } from 'lucide-react'
import { AccountMenu } from './AccountMenu'
import { useSession } from './session'

/**
 * Entrada de sesión del encabezado: `Entrar` si no hay cuenta y, si la hay, la única entrada de
 * cuenta de la pantalla (avatar + nombre que abren el menú). Lee el estado global; no abre su
 * propia suscripción a Auth.
 */
export function SessionEntry() {
  const session = useSession()

  if (session.status === 'authenticated') {
    return <AccountMenu user={session.user} />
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
