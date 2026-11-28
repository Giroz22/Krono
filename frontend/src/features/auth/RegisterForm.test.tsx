import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { RegisterForm } from '@/features/auth/RegisterForm'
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

type FillOptions = {
  name?: string
  email?: string
  password?: string
  repeat?: string
}

async function fillForm({ name, email = 'nueva@example.com', password = 'secreta123', repeat = password }: FillOptions = {}) {
  const user = userEvent.setup()
  renderWithRouter(<RegisterForm redirect="/" />, '/register')

  // El router monta la ruta en un tick: se espera al primer campo antes de escribir.
  await screen.findByLabelText('Email')
  if (name !== undefined) await user.type(screen.getByLabelText('Nombre visible'), name)
  await user.type(screen.getByLabelText('Email'), email)
  await user.type(screen.getByLabelText('Contraseña'), password)
  await user.type(screen.getByLabelText('Repetir contraseña'), repeat)
  return user
}

describe('RegisterForm', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('explica que el nombre es opcional y para quién se muestra', async () => {
    renderWithRouter(<RegisterForm redirect="/" />, '/register')

    expect(
      await screen.findByText('Opcional. Así te van a ver los organizadores.'),
    ).toBeInTheDocument()
    expect(screen.getByText('Al menos 8 caracteres.')).toBeInTheDocument()
  })

  it('no deja crear la cuenta si las contraseñas no coinciden', async () => {
    const user = await fillForm({ password: 'secreta123', repeat: 'secreta124' })

    await user.click(screen.getByRole('button', { name: 'Crear cuenta' }))

    expect(await screen.findByText('Las contraseñas no coinciden.')).toBeInTheDocument()
    expect(auth.signUp).not.toHaveBeenCalled()
  })

  it('pide más que el mínimo del servidor y lo dice con la pista del campo', async () => {
    const user = await fillForm({ password: 'corta12', repeat: 'corta12' })

    await user.click(screen.getByRole('button', { name: 'Crear cuenta' }))

    expect(
      await screen.findByText('La contraseña necesita al menos 8 caracteres.'),
    ).toBeInTheDocument()
    expect(auth.signUp).not.toHaveBeenCalled()
  })

  it('manda el nombre como full_name cuando se completa', async () => {
    auth.signUp.mockResolvedValue({ data: { user: { id: 'u1' }, session: null }, error: null })
    const user = await fillForm({ name: 'Ana Gómez' })

    await user.click(screen.getByRole('button', { name: 'Crear cuenta' }))

    expect(auth.signUp).toHaveBeenCalledWith(
      expect.objectContaining({
        email: 'nueva@example.com',
        password: 'secreta123',
        options: expect.objectContaining({ data: { full_name: 'Ana Gómez' } }),
      }),
    )
  })

  it('no manda metadatos cuando el nombre queda vacío', async () => {
    auth.signUp.mockResolvedValue({ data: { user: { id: 'u1' }, session: null }, error: null })
    const user = await fillForm()

    await user.click(screen.getByRole('button', { name: 'Crear cuenta' }))

    expect(auth.signUp).toHaveBeenCalledWith(
      expect.objectContaining({ options: expect.objectContaining({ data: undefined }) }),
    )
  })

  it('muestra "Revisá tu correo" con el email cuando Supabase exige confirmación', async () => {
    auth.signUp.mockResolvedValue({ data: { user: { id: 'u1' }, session: null }, error: null })
    const user = await fillForm({ email: 'nueva@example.com' })

    await user.click(screen.getByRole('button', { name: 'Crear cuenta' }))

    expect(
      await screen.findByRole('heading', { name: 'Revisá tu correo' }),
    ).toBeInTheDocument()
    expect(screen.getByText('nueva@example.com')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reenviar correo' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Entrar' })).toBeInTheDocument()
  })

  it('responde igual cuando la cuenta ya existe: no revela emails registrados', async () => {
    auth.signUp.mockResolvedValue({
      data: { user: null, session: null },
      error: { code: 'user_already_exists', status: 422, message: 'User already registered' },
    })
    const user = await fillForm({ email: 'existente@example.com' })

    await user.click(screen.getByRole('button', { name: 'Crear cuenta' }))

    expect(
      await screen.findByRole('heading', { name: 'Revisá tu correo' }),
    ).toBeInTheDocument()
    expect(screen.getByText('existente@example.com')).toBeInTheDocument()
    expect(screen.queryByText(/ya está registrad|ya existe/i)).not.toBeInTheDocument()
  })

  it('respeta el límite de reenvíos y apaga el botón', async () => {
    auth.signUp.mockResolvedValue({ data: { user: { id: 'u1' }, session: null }, error: null })
    auth.resend.mockResolvedValue({
      data: {},
      error: { code: 'over_email_send_rate_limit', status: 429, message: 'email rate limit exceeded' },
    })
    const user = await fillForm()

    await user.click(screen.getByRole('button', { name: 'Crear cuenta' }))
    await user.click(await screen.findByRole('button', { name: 'Reenviar correo' }))

    expect(
      await screen.findByText(/El servidor no envía más correos a esta dirección por ahora/),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reenviar correo' })).toBeDisabled()
    expect(auth.resend).toHaveBeenCalledTimes(1)
  })

  it('avisa que Google no está disponible en este entorno', async () => {
    auth.signInWithOAuth.mockResolvedValue({
      data: { provider: 'google', url: 'http://127.0.0.1:54321/auth/v1/authorize?provider=google' },
      error: null,
    })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, type: 'basic', status: 400 }))
    const user = userEvent.setup()
    renderWithRouter(<RegisterForm redirect="/" />, '/register')

    await user.click(await screen.findByRole('button', { name: 'Continuar con Google' }))

    expect(
      await screen.findByText('Google todavía no está disponible en este entorno.'),
    ).toBeInTheDocument()
  })
})
