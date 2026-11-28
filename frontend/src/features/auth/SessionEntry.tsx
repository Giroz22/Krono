import { Link } from '@tanstack/react-router'
import { LogIn, LogOut } from 'lucide-react'
import { signOutCurrentUser, useSession } from './session'

/**
 * Entrada de sesión del encabezado: enlace a /login si no hay cuenta, nombre del perfil y
 * acción de salir si la hay. Lee el estado global; no abre su propia suscripción a Auth.
 */
export function SessionEntry() {
  const session = useSession()

  if (session.status === 'authenticated') {
    const name = session.user.displayName ?? session.user.email ?? 'Tu cuenta'

    return (
      <div className="flex min-w-0 items-center gap-3">
        <span
          className="max-w-[7.5rem] truncate text-sm text-frost sm:max-w-[14rem]"
          title={name}
        >
          {name}
        </span>
        <button
          type="button"
          onClick={() => void signOutCurrentUser()}
          className="link-quiet inline-flex items-center gap-1.5 text-sm"
        >
          <LogOut aria-hidden className="icon" size={14} />
          Salir
        </button>
      </div>
    )
  }

  if (session.status === 'loading') {
    // Espacio reservado con la misma altura que el enlace: el encabezado no salta al llegar.
    return <span aria-hidden className="h-5 w-14" />
  }

  return (
    <Link to="/login" className="link-quiet inline-flex items-center gap-1.5 text-sm">
      <LogIn aria-hidden className="icon" size={14} />
      Entrar
    </Link>
  )
}
