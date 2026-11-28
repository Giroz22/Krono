import { useEffect } from 'react'
import { useNavigate, useSearch } from '@tanstack/react-router'
import { AuthShell } from '@/features/auth/AuthShell'
import { AuthUnavailable } from '@/features/auth/AuthUnavailable'
import { RegisterForm } from '@/features/auth/RegisterForm'
import { useSession } from '@/features/auth/session'
import { normalizeRedirect } from '@/features/auth/validation'
import { isSupabaseConfigured } from '@/lib/supabase'

export function RegisterPage() {
  const search = useSearch({ from: '/register' })
  const redirect = normalizeRedirect(search.redirect)
  const session = useSession()
  const navigate = useNavigate()

  useEffect(() => {
    if (session.status !== 'authenticated') return
    void navigate({ href: redirect, replace: true })
  }, [session.status, redirect, navigate])

  return (
    <AuthShell
      title="Tu lugar en el torneo."
      blocks={[{ text: 'Tu lugar' }, { text: 'en el torneo', neon: true }]}
      deck={
        <>
          Con una cuenta creás torneos, cargás resultados, inscribís equipos y administrás
          planteles. La cuenta es una sola, con email, contraseña o Google.
        </>
      }
    >
      {isSupabaseConfigured ? <RegisterForm redirect={redirect} /> : <AuthUnavailable />}
    </AuthShell>
  )
}
