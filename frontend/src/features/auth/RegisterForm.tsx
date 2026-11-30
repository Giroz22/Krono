import { useRef, useState, type FormEvent } from 'react'
import { Link } from '@tanstack/react-router'
import { Mail } from 'lucide-react'
import { getSupabase } from '@/lib/supabase'
import {
  AUTH_MESSAGES,
  classifyAuthError,
  isExistingAccountError,
  type AuthFailure,
} from './authErrors'
import { absoluteHomeUrl, resendConfirmationEmail, startGoogleSignIn } from './actions'
import { AuthAlert } from './AuthAlert'
import { TextField } from '@/components/FormField'
import {
  MIN_PASSWORD_LENGTH,
  displayNameError,
  emailError,
  newPasswordError,
  repeatPasswordError,
} from './validation'

type Pending = 'signup' | 'google' | 'resend' | null

export function RegisterForm({ redirect }: { redirect: string }) {
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [repeat, setRepeat] = useState('')
  const [touched, setTouched] = useState({
    name: false,
    email: false,
    password: false,
    repeat: false,
  })
  const [submitted, setSubmitted] = useState(false)
  const [pending, setPending] = useState<Pending>(null)
  const [failure, setFailure] = useState<AuthFailure | null>(null)
  /** Email al que se mandó la confirmación. Si tiene valor, la pantalla cambia de estado. */
  const [sentTo, setSentTo] = useState<string | null>(null)
  const [resendFeedback, setResendFeedback] = useState<string | null>(null)
  const [resendBlocked, setResendBlocked] = useState(false)

  const nameRef = useRef<HTMLInputElement>(null)
  const emailRef = useRef<HTMLInputElement>(null)
  const passwordRef = useRef<HTMLInputElement>(null)
  const repeatRef = useRef<HTMLInputElement>(null)
  const alertRef = useRef<HTMLDivElement>(null)

  const errors = {
    name: displayNameError(name),
    email: emailError(email),
    password: newPasswordError(password),
    repeat: repeatPasswordError(repeat, password),
  }
  const show = (field: keyof typeof errors) => (touched[field] || submitted ? errors[field] : null)

  function focusAlert() {
    requestAnimationFrame(() => alertRef.current?.focus())
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSubmitted(true)
    setFailure(null)
    setResendFeedback(null)

    if (errors.name) {
      nameRef.current?.focus()
      return
    }
    if (errors.email) {
      emailRef.current?.focus()
      return
    }
    if (errors.password) {
      passwordRef.current?.focus()
      return
    }
    if (errors.repeat) {
      repeatRef.current?.focus()
      return
    }

    setPending('signup')
    const trimmedName = name.trim()
    const { data, error } = await getSupabase().auth.signUp({
      email: email.trim(),
      password,
      options: {
        data: trimmedName === '' ? undefined : { full_name: trimmedName },
        emailRedirectTo: absoluteHomeUrl(),
      },
    })
    setPending(null)

    if (error) {
      // Una cuenta que ya existe se responde igual que un alta nueva: nunca se revela.
      if (isExistingAccountError(error)) {
        setSentTo(email.trim())
        return
      }
      setFailure(classifyAuthError(error))
      focusAlert()
      return
    }

    // Con sesión inmediata entra directo; si el proyecto exige confirmar, se muestra el estado.
    if (data.session) return
    setSentTo(email.trim())
  }

  async function handleResend() {
    const target = sentTo ?? email.trim()
    if (target === '') return

    setPending('resend')
    setResendFeedback(null)
    const result = await resendConfirmationEmail(target)
    setPending(null)

    if (result.error) {
      setResendFeedback(result.error)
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
    if (!result.error) return
    setPending(null)
    setFailure({ kind: 'provider_unavailable', message: result.error })
    focusAlert()
  }

  if (sentTo) {
    return (
      <div className="panel px-5 py-6 sm:px-7 sm:py-7">
        <p className="label flex items-center gap-2">
          <Mail aria-hidden className="icon" size={14} />
          Confirmación
        </p>
        <h2 className="mt-3 font-display text-2xl font-semibold leading-tight text-frost">
          Revisá tu correo
        </h2>
        <p className="mt-3 text-sm leading-relaxed text-frost-dim">
          Te enviamos un enlace de confirmación a{' '}
          <span className="break-words text-frost">{sentTo}</span>. Ábrelo para activar la cuenta;
          después entrás con tu email y la contraseña que elegiste.
        </p>
        <p className="note mt-3">
          Si en unos minutos no aparece, revisá el correo no deseado.
        </p>

        <div className="mt-5 flex flex-col gap-2">
          <button
            type="button"
            className="control-quiet w-full sm:w-auto"
            onClick={handleResend}
            disabled={pending !== null || resendBlocked}
          >
            {pending === 'resend' ? 'Enviando…' : 'Reenviar correo'}
          </button>
          {resendFeedback ? (
            <p className="note" role="status">
              {resendFeedback}
            </p>
          ) : null}
        </div>

        <hr className="rule mt-6" />

        <p className="mt-6 text-center text-sm text-frost-dim">
          ¿Ya lo confirmaste?{' '}
          <Link to="/login" search={{ redirect }} className="link-quiet">
            Entrar
          </Link>
        </p>
      </div>
    )
  }

  return (
    <div className="panel px-5 py-6 sm:px-7 sm:py-7">
      <form
        noValidate
        onSubmit={handleSubmit}
        aria-busy={pending !== null}
        className="flex flex-col gap-5"
      >
        <TextField
          label="Nombre visible"
          value={name}
          onChange={setName}
          onBlur={() => setTouched((current) => ({ ...current, name: true }))}
          error={show('name')}
          hint="Opcional. Así te van a ver los organizadores."
          autoComplete="name"
          disabled={pending !== null}
          inputRef={nameRef}
        />

        <TextField
          label="Email"
          type="email"
          value={email}
          onChange={setEmail}
          onBlur={() => setTouched((current) => ({ ...current, email: true }))}
          error={show('email')}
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
          error={show('password')}
          hint={`Al menos ${MIN_PASSWORD_LENGTH} caracteres.`}
          autoComplete="new-password"
          spellCheck={false}
          disabled={pending !== null}
          inputRef={passwordRef}
        />

        <TextField
          label="Repetir contraseña"
          type="password"
          value={repeat}
          onChange={setRepeat}
          onBlur={() => setTouched((current) => ({ ...current, repeat: true }))}
          error={show('repeat')}
          autoComplete="new-password"
          spellCheck={false}
          disabled={pending !== null}
          inputRef={repeatRef}
        />

        {failure ? <AuthAlert alertRef={alertRef}>{failure.message}</AuthAlert> : null}

        <button
          type="submit"
          className="control-primary w-full"
          disabled={pending !== null}
          aria-busy={pending === 'signup'}
        >
          {pending === 'signup' ? 'Creando cuenta…' : 'Crear cuenta'}
        </button>
        <span className="sr-only" role="status">
          {pending === 'signup' ? 'Creando la cuenta' : ''}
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
        ¿Ya tenés cuenta?{' '}
        <Link to="/login" search={{ redirect }} className="link-quiet">
          Entrar
        </Link>
      </p>
    </div>
  )
}
