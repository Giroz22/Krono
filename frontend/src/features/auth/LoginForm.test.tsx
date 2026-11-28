import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { LoginForm } from '@/features/auth/LoginForm'
import { renderWithRouter } from '@/test/renderWithRouter'

const auth = vi.hoisted(() => ({
  signInWithPassword: vi.fn(),
  signUp: vi.fn(),
  resend: vi.fn(),
  signInWithOAuth: vi.fn(),
}))

vi.mock('@/lib/supabase', () => ({
  isSupabaseConfigured: true,
  getSupabase: () => ({ auth }),
}))

async function fillCredentials(email = 'organizador@example.com', password = 'secreta123') {
  const user = userEvent.setup()
  renderWithRouter(<LoginForm redirect="/" />)
  await user.type(await screen.findByLabelText('Email'), email)
  await user.type(screen.getByLabelText('Contraseña'), password)
  return user
}

describe('LoginForm', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('valida el formato del email antes de consultar al servidor', async () => {
    const user = await fillCredentials('sin-arroba', 'secreta123')

    await user.click(screen.getByRole('button', { name: 'Entrar' }))

    expect(await screen.findByText('El email no parece válido.')).toBeInTheDocument()
    expect(auth.signInWithPassword).not.toHaveBeenCalled()
  })

  it('valida al salir del campo', async () => {
    const user = userEvent.setup()
    renderWithRouter(<LoginForm redirect="/" />)

    const email = await screen.findByLabelText('Email')
    await user.type(email, 'sin-arroba')
    await user.tab()

    expect(await screen.findByText('El email no parece válido.')).toBeInTheDocument()
  })

  it('muestra un mensaje genérico cuando las credenciales fallan', async () => {
    auth.signInWithPassword.mockResolvedValue({
      data: { user: null, session: null },
      error: { code: 'invalid_credentials', status: 400, message: 'Invalid login credentials' },
    })
    const user = await fillCredentials()

    await user.click(screen.getByRole('button', { name: 'Entrar' }))

    expect(await screen.findByText('Email o contraseña incorrectos.')).toBeInTheDocument()
    expect(auth.signInWithPassword).toHaveBeenCalledWith({
      email: 'organizador@example.com',
      password: 'secreta123',
    })
    // El error no nombra al email: no se puede deducir si la cuenta existe.
    expect(screen.queryByText(/organizador@example\.com.*incorrect/i)).not.toBeInTheDocument()
  })

  it('pide confirmar el email y ofrece reenviar el correo', async () => {
    auth.signInWithPassword.mockResolvedValue({
      data: { user: null, session: null },
      error: { code: 'email_not_confirmed', status: 400, message: 'Email not confirmed' },
    })
    auth.resend.mockResolvedValue({ data: {}, error: null })
    const user = await fillCredentials()

    await user.click(screen.getByRole('button', { name: 'Entrar' }))

    expect(
      await screen.findByText('Falta confirmar el email de esta cuenta. Revisá tu correo.'),
    ).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Reenviar confirmación' }))

    expect(auth.resend).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'signup', email: 'organizador@example.com' }),
    )
    expect(await screen.findByText('Te enviamos otro correo de confirmación.')).toBeInTheDocument()
  })

  it('ante el límite de envío lo dice y apaga el reenvío, sin reintentar en loop', async () => {
    auth.signInWithPassword.mockResolvedValue({
      data: { user: null, session: null },
      error: { code: 'email_not_confirmed', status: 400, message: 'Email not confirmed' },
    })
    auth.resend.mockResolvedValue({
      data: {},
      error: { code: 'over_email_send_rate_limit', status: 429, message: 'email rate limit exceeded' },
    })
    const user = await fillCredentials()

    await user.click(screen.getByRole('button', { name: 'Entrar' }))
    await user.click(await screen.findByRole('button', { name: 'Reenviar confirmación' }))

    expect(
      await screen.findByText(/El servidor no envía más correos a esta dirección por ahora/),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reenviar confirmación' })).toBeDisabled()
    expect(auth.resend).toHaveBeenCalledTimes(1)
  })

  it('avisa que Google no está disponible en este entorno', async () => {
    auth.signInWithOAuth.mockResolvedValue({
      data: { provider: 'google', url: 'http://127.0.0.1:54321/auth/v1/authorize?provider=google' },
      error: null,
    })
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: false, type: 'basic', status: 400 }),
    )
    const user = userEvent.setup()
    renderWithRouter(<LoginForm redirect="/" />)

    await user.click(await screen.findByRole('button', { name: 'Continuar con Google' }))

    expect(
      await screen.findByText('Google todavía no está disponible en este entorno.'),
    ).toBeInTheDocument()
  })

  it('deshabilita la acción mientras envía y la marca ocupada', async () => {
    let resolveSignIn: (value: unknown) => void = () => {}
    auth.signInWithPassword.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveSignIn = resolve
        }),
    )
    const user = await fillCredentials()

    await user.click(screen.getByRole('button', { name: 'Entrar' }))

    const busy = await screen.findByRole('button', { name: 'Entrando…' })
    expect(busy).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Continuar con Google' })).toBeDisabled()

    resolveSignIn({ data: { user: null, session: null }, error: null })
    // Con sesión la pantalla navega: el botón no vuelve a ofrecerse mientras tanto.
    expect(await screen.findByRole('button', { name: 'Entrando…' })).toBeDisabled()
  })
})
