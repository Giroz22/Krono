import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { PanelLayout } from '@/routes/panel'
import { PanelChangePasswordPage } from '@/routes/panel-change-password'
import { createFakeSupabase, type FakeSupabase } from '@/test/fakeSupabase'
import { renderRoute } from '@/test/renderRoute'

/**
 * Contraseña provisoria.
 *
 * Las cuentas que crea la organización entran con el número de documento. Mientras el metadato
 * `must_change_password` esté encendido, el panel **no deja hacer otra cosa**: la persona cae en
 * esta pantalla. Y cuando elige una propia, el aviso se apaga en la misma llamada.
 */

const mocks = vi.hoisted(() => ({
  client: null as unknown,
  session: null as unknown,
  signedOut: 0,
}))

vi.mock('@/lib/supabase', () => ({
  isSupabaseConfigured: true,
  getSupabase: () => mocks.client,
}))

vi.mock('@/features/auth/session', () => ({
  useSession: () => mocks.session,
  refreshProfile: async () => {},
  signOutCurrentUser: async () => {
    mocks.signedOut += 1
  },
}))

afterEach(cleanup)

function session(mustChangePassword: boolean) {
  return {
    status: 'authenticated',
    user: {
      id: 'user-nueva',
      email: 'jugadora@krono.test',
      displayName: 'Jugadora',
      avatarPath: null,
      mustChangePassword,
    },
  }
}

function client(updateUser: { error?: unknown } | null = null): FakeSupabase {
  return createFakeSupabase({
    tables: { platform_admins: [], my_tournaments: [], profiles: [] },
    updateUser,
  })
}

function render(passwordPage = false) {
  return renderRoute(
    {
      panelLayout: <PanelLayout />,
      panel: <p>mis torneos</p>,
      panelChangePassword: <PanelChangePasswordPage />,
    },
    passwordPage ? '/panel/cambiar-contrasena' : '/panel',
  )
}

describe('contraseña provisoria', () => {
  it('manda al cambio de contraseña antes que a cualquier otra pantalla', async () => {
    mocks.session = session(true)
    mocks.client = client()

    render()

    expect(await screen.findByRole('heading', { name: 'Cambiar contraseña' })).toBeInTheDocument()
    expect(screen.queryByText('mis torneos')).not.toBeInTheDocument()
    expect(
      screen.getByText(/Tu cuenta entró con la contraseña provisoria del club/),
    ).toBeInTheDocument()
  })

  it('guarda la contraseña nueva y apaga el aviso en la misma llamada', async () => {
    const user = userEvent.setup()
    const fake = client()
    mocks.client = fake
    mocks.session = session(false)

    const { router } = render(true)
    await screen.findByRole('heading', { name: 'Cambiar contraseña' })

    await user.type(screen.getByLabelText('Nueva contraseña'), 'krono-2027-ok')
    await user.type(screen.getByLabelText('Repetí la contraseña'), 'krono-2027-ok')
    await user.click(screen.getByRole('button', { name: 'Guardar contraseña' }))

    await waitFor(() => expect(fake.updateUserCalls).toHaveLength(1))
    expect(fake.updateUserCalls[0]).toEqual({
      password: 'krono-2027-ok',
      data: { must_change_password: false },
    })
    await waitFor(() => expect(router.state.location.pathname).toBe('/panel'))
  })

  it('no viaja con una contraseña corta ni con la repetición distinta', async () => {
    const user = userEvent.setup()
    const fake = client()
    mocks.client = fake
    mocks.session = session(false)

    render(true)
    await screen.findByRole('heading', { name: 'Cambiar contraseña' })

    await user.type(screen.getByLabelText('Nueva contraseña'), '123')
    await user.type(screen.getByLabelText('Repetí la contraseña'), '123')
    await user.click(screen.getByRole('button', { name: 'Guardar contraseña' }))

    expect(await screen.findByText(/al menos 8 caracteres/)).toBeInTheDocument()
    expect(fake.updateUserCalls).toHaveLength(0)

    await user.clear(screen.getByLabelText('Nueva contraseña'))
    await user.clear(screen.getByLabelText('Repetí la contraseña'))
    await user.type(screen.getByLabelText('Nueva contraseña'), 'krono-2027-ok')
    await user.type(screen.getByLabelText('Repetí la contraseña'), 'otra-cosa-2027')
    await user.click(screen.getByRole('button', { name: 'Guardar contraseña' }))

    expect(await screen.findByText('Las contraseñas no coinciden.')).toBeInTheDocument()
    expect(fake.updateUserCalls).toHaveLength(0)
  })

  it('quien no quiere cambiarla ahora puede salir', async () => {
    const user = userEvent.setup()
    mocks.session = session(true)
    mocks.client = client()

    const { router } = render(true)
    await user.click(await screen.findByRole('button', { name: 'Salir' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/'))
    expect(mocks.signedOut).toBeGreaterThan(0)
  })

  it('si Auth rechaza la contraseña, se dice sin sacar a la persona de la página', async () => {
    const user = userEvent.setup()
    mocks.session = session(true)
    mocks.client = client({ error: { message: 'Password should be at least 6 characters', code: 'weak_password' } })

    render(true)
    await screen.findByRole('heading', { name: 'Cambiar contraseña' })

    await user.type(screen.getByLabelText('Nueva contraseña'), 'krono-2027-ok')
    await user.type(screen.getByLabelText('Repetí la contraseña'), 'krono-2027-ok')
    await user.click(screen.getByRole('button', { name: 'Guardar contraseña' }))

    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Cambiar contraseña' })).toBeInTheDocument()
  })
})
