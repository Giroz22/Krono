import { useEffect } from 'react'
import { useNavigate, useSearch } from '@tanstack/react-router'
import { AuthShell } from '@/features/auth/AuthShell'
import { AuthUnavailable } from '@/features/auth/AuthUnavailable'
import { LoginForm } from '@/features/auth/LoginForm'
import { useSession } from '@/features/auth/session'
import { normalizeRedirect } from '@/features/auth/validation'
import { isSupabaseConfigured } from '@/lib/supabase'

export function LoginPage() {
  const search = useSearch({ from: '/login' })
  const redirect = normalizeRedirect(search.redirect)
  const session = useSession()
  const navigate = useNavigate()

  // Una sola salida: con sesión activa, la pantalla de acceso no tiene nada que ofrecer.
  // Cubre tanto al que ya estaba adentro como al que acaba de entrar por el formulario.
  //
  // La excepción es la contraseña provisoria: la cuenta que entró con el número de documento va
  // primero a elegir una propia, sin importar a dónde pensaba ir.
  useEffect(() => {
    if (session.status !== 'authenticated') return
    if (session.user.mustChangePassword) {
      void navigate({ to: '/panel/cambiar-contrasena', replace: true })
      return
    }
    void navigate({ href: redirect, replace: true })
  }, [session, redirect, navigate])

  return (
    <AuthShell
      title="Volvé a tu torneo."
      blocks={[{ text: 'Volvé a tu' }, { text: 'torneo', neon: true }]}
      deck={
        <>
          Entrá con la cuenta con la que organizás torneos, cargás resultados o inscribís tu
          equipo. Consultar el fixture y la tabla es libre: no hace falta cuenta.
        </>
      }
    >
      {isSupabaseConfigured ? <LoginForm redirect={redirect} /> : <AuthUnavailable />}
    </AuthShell>
  )
}
