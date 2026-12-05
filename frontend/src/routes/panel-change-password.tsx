import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { KeyRound, LogOut } from 'lucide-react'
import { ActionFeedback, useFeedback } from '@/components/ActionFeedback'
import { TextField } from '@/components/FormField'
import { LoadingPanel } from '@/components/StatePanel'
import { changePassword } from '@/features/auth/actions'
import { signOutCurrentUser, useSession } from '@/features/auth/session'
import { MIN_PASSWORD_LENGTH, newPasswordError, repeatPasswordError } from '@/features/auth/validation'

/**
 * Cambio de contraseña, obligatorio para las cuentas que nacieron con una provisoria.
 *
 * Las cuentas que crea la organización entran con el **número de documento** como contraseña: es
 * único, es fácil de repartir y es igual de fácil de adivinar. Por eso, mientras el metadato
 * `must_change_password` esté encendido, el layout del panel manda acá y no deja pasar a ninguna
 * otra pantalla. La misma página sirve para cambiarla cuando la persona quiera (desde Ajustes).
 *
 * Salir está siempre a la vista: si no quiere cambiarla ahora, no queda encerrada.
 */
export function PanelChangePasswordPage() {
  const session = useSession()
  const navigate = useNavigate()
  const notice = useFeedback()
  const [password, setPassword] = useState('')
  const [repeat, setRepeat] = useState('')
  const [submitted, setSubmitted] = useState(false)
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)
  const [serverError, setServerError] = useState<string | null>(null)
  const [leaving, setLeaving] = useState(false)

  // Se sigue recién cuando la sesión quedó sin el aviso: la misma llamada que cambia la
  // contraseña apaga `must_change_password`, pero la sesión lo lee en el evento de Auth. Navegar
  // antes haría que la guarda del panel devuelva a esta pantalla.
  useEffect(() => {
    if (!saved) return
    if (session.status === 'authenticated' && session.user.mustChangePassword) return
    void navigate({ to: '/panel', replace: true })
  }, [saved, session, navigate])

  if (session.status !== 'authenticated') return <LoadingPanel label="Cargando tu cuenta…" />

  const forced = session.user.mustChangePassword
  const passwordMessage = submitted ? newPasswordError(password) : null
  const repeatMessage = submitted ? repeatPasswordError(repeat, password) : null

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSubmitted(true)
    setServerError(null)
    notice.clear()

    if (newPasswordError(password) || repeatPasswordError(repeat, password)) return

    setBusy(true)
    const result = await changePassword(password)
    setBusy(false)

    if (result.error) {
      setServerError(result.error)
      return
    }

    notice.announce({ tone: 'success', message: 'Contraseña actualizada.' })
    setSaved(true)
  }

  async function handleSignOut() {
    setLeaving(true)
    await navigate({ to: '/', replace: true })
    void signOutCurrentUser()
  }

  return (
    <div className="mx-auto w-full max-w-xl">
      <h1 className="screen-title rise">Cambiar contraseña</h1>
      <p className="mt-2 text-sm leading-relaxed text-frost-dim">
        {forced
          ? 'Tu cuenta entró con la contraseña provisoria del club. Elegí una tuya para continuar: es lo único que te pedimos antes de usar Krono.'
          : 'Elegí una contraseña nueva para tu cuenta.'}
      </p>

      <form className="panel mt-6 flex flex-col gap-5 px-5 py-6 sm:px-7" noValidate onSubmit={handleSubmit}>
        <TextField
          label="Nueva contraseña"
          type="password"
          value={password}
          onChange={(value) => setPassword(value)}
          autoComplete="new-password"
          hint={`Al menos ${MIN_PASSWORD_LENGTH} caracteres.`}
          error={passwordMessage}
          disabled={busy}
        />
        <TextField
          label="Repetí la contraseña"
          type="password"
          value={repeat}
          onChange={(value) => setRepeat(value)}
          autoComplete="new-password"
          error={repeatMessage}
          disabled={busy}
        />

        {serverError ? (
          <p className="field-error" role="alert">
            {serverError}
          </p>
        ) : null}

        <ActionFeedback feedback={notice.feedback} onDismiss={notice.clear} />

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <button type="submit" className="control-primary" disabled={busy} aria-busy={busy}>
            <KeyRound aria-hidden className="icon" size={16} />
            {busy ? 'Guardando…' : 'Guardar contraseña'}
          </button>
          <button
            type="button"
            className="control-quiet"
            onClick={() => void handleSignOut()}
            disabled={leaving}
          >
            <LogOut aria-hidden className="icon" size={16} />
            {leaving ? 'Saliendo…' : 'Salir'}
          </button>
        </div>
      </form>
    </div>
  )
}
