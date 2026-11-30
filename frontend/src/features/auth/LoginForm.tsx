import { useRef, useState, type FormEvent } from 'react'
import { Link } from '@tanstack/react-router'
import { getSupabase } from '@/lib/supabase'
import { AUTH_MESSAGES, classifyAuthError, type AuthFailure } from './authErrors'
import { resendConfirmationEmail, startGoogleSignIn } from './actions'
import { AuthAlert } from './AuthAlert'
import { TextField } from '@/components/FormField'
import { emailError, passwordError } from './validation'

type Pending = 'password' | 'google' | 'resend' | null

export function LoginForm({ redirect }: { redirect: string }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [touched, setTouched] = useState({ email: false, password: false })
  const [submitted, setSubmitted] = useState(false)
  const [pending, setPending] = useState<Pending>(null)
  const [failure, setFailure] = useState<AuthFailure | null>(null)
  const [resendFeedback, setResendFeedback] = useState<string | null>(null)
  const [resendBlocked, setResendBlocked] = useState(false)

  const emailRef = useRef<HTMLInputElement>(null)
  const passwordRef = useRef<HTMLInputElement>(null)
  const alertRef = useRef<HTMLDivElement>(null)

  const errors = { email: emailError(email), password: passwordError(password) }
  const visible = {
    email: touched.email || submitted ? errors.email : null,
    password: touched.password || submitted ? errors.password : null,
  }

  function focusAlert() {
    requestAnimationFrame(() => alertRef.current?.focus())
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSubmitted(true)
    setFailure(null)
    setResendFeedback(null)

    if (errors.email) {
      emailRef.current?.focus()
      return
    }
    if (errors.password) {
      passwordRef.current?.focus()
      return
    }

    setPending('password')
    const { error } = await getSupabase().auth.signInWithPassword({
      email: email.trim(),
      password,
    })

    // Con sesión, el estado global avanza y la pantalla navega al destino: no se toca nada más.
    if (!error) return

    setPending(null)
    setFailure(classifyAuthError(error))
    focusAlert()
  }

  async function handleResend() {
    setPending('resend')
    setResendFeedback(null)
    const result = await resendConfirmationEmail(email.trim())
    setPending(null)

    if (result.error) {
      setResendFeedback(result.error)
      // Un límite de envío no se reintenta en loop: se apaga la acción hasta la próxima visita.
      if (result.error === AUTH_MESSAGES.mailRateLimit) setResendBlocked(true)
      return
    }
    setResendFeedback('Te enviamos otro correo de confirmación.')
  }

  async function handleGoogle() {
    setFailure(null)
    setResendFeedback(null)
    setPending('google')
    const result = await startGoogleSignIn()
    // Sin error, el navegador ya está saliendo hacia Google y el botón queda ocupado.
    if (!result.error) return
    setPending(null)
    setFailure({ kind: 'provider_unavailable', message: result.error })
    focusAlert()
  }

  return (
    <div className="panel px-5 py-6 sm:px-7 sm:py-7">
      <form noValidate onSubmit={handleSubmit} aria-busy={pending !== null} className="flex flex-col gap-5">
        <TextField
          label="Email"
          type="email"
          value={email}
          onChange={setEmail}
          onBlur={() => setTouched((current) => ({ ...current, email: true }))}
          error={visible.email}
          autoComplete="email"
          inputMode="email"
          spellCheck={false}
          autoCapitalize="none"
          disabled={pending !== null}
          inputRef={emailRef}
        />

        <TextField
          label="Contraseña"
          type="password"
          value={password}
          onChange={setPassword}
          onBlur={() => setTouched((current) => ({ ...current, password: true }))}
          error={visible.password}
          autoComplete="current-password"
          spellCheck={false}
          disabled={pending !== null}
          inputRef={passwordRef}
        />

        {failure ? (
          <AuthAlert
            alertRef={alertRef}
            action={
              failure.kind === 'email_not_confirmed' ? (
                <div className="flex flex-col gap-2">
                  <button
                    type="button"
                    className="control-quiet w-full sm:w-auto"
                    onClick={handleResend}
                    disabled={pending !== null || resendBlocked}
                  >
                    {pending === 'resend' ? 'Enviando…' : 'Reenviar confirmación'}
                  </button>
                  {resendFeedback ? (
                    <p className="note" role="status">
                      {resendFeedback}
                    </p>
                  ) : null}
                </div>
              ) : null
            }
          >
            {failure.message}
          </AuthAlert>
        ) : null}

        <button
          type="submit"
          className="control-primary w-full"
          disabled={pending !== null}
          aria-busy={pending === 'password'}
        >
          {pending === 'password' ? 'Entrando…' : 'Entrar'}
        </button>
        <span className="sr-only" role="status">
          {pending === 'password' ? 'Verificando credenciales' : ''}
        </span>
      </form>

      <hr className="rule mt-6" />

      <button
        type="button"
        className="control-quiet mt-6 w-full"
        onClick={handleGoogle}
        disabled={pending !== null}
        aria-busy={pending === 'google'}
      >
        {pending === 'google' ? 'Abriendo Google…' : 'Continuar con Google'}
      </button>

      <p className="mt-6 text-center text-sm text-frost-dim">
        ¿Todavía no tenés cuenta?{' '}
        <Link to="/register" search={{ redirect }} className="link-quiet">
          Crear una cuenta
        </Link>
      </p>
    </div>
  )
}
