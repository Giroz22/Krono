import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { AdminPage } from '@/routes/admin'
import { createFakeSupabase, type FakeSupabase } from '@/test/fakeSupabase'
import { renderRoute } from '@/test/renderRoute'

/**
 * Guard de `/admin`: para quien no es administrador de plataforma la ruta no existe y se responde
 * con el 404 del router, sin ningún indicio de que el panel está ahí.
 */

const mocks = vi.hoisted(() => ({
  client: null as unknown,
  session: null as unknown,
}))

vi.mock('@/lib/supabase', () => ({
  isSupabaseConfigured: true,
  getSupabase: () => mocks.client,
}))

vi.mock('@/features/auth/session', () => ({
  useSession: () => mocks.session,
  refreshProfile: async () => {},
  signOutCurrentUser: async () => {},
}))

const adminSession = {
  status: 'authenticated',
  user: { id: 'user-admin', email: 'ana@krono.test', displayName: 'Ana' },
}

function adminClient(options: { isAdmin: boolean }): FakeSupabase {
  return createFakeSupabase({
    tables: {
      platform_admins: options.isAdmin ? [{ profile_id: 'user-admin' }] : [],
      profiles: [{ id: 'user-admin', display_name: 'Ana', locale: 'es' }],
      tournaments: [],
      admin_audit_log: [],
    },
    rpcs: { list_platform_accounts: { data: [] } },
  })
}

describe('/admin', () => {
  beforeEach(() => {
    mocks.session = adminSession
  })

  afterEach(() => {
    cleanup()
    mocks.client = null
  })

  it('muestra el panel a la sesión administradora', async () => {
    mocks.client = adminClient({ isAdmin: true })

    renderRoute(<AdminPage />, '/admin')

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Administración de plataforma' })).toBeInTheDocument()
    })
    expect(screen.getByRole('heading', { name: 'Torneos' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Cuentas' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Auditoría' })).toBeInTheDocument()
    expect(screen.queryByText('Página no encontrada')).not.toBeInTheDocument()
    // La administración no vive suelta en el encabezado: aparece dentro del menú de cuenta, y
    // solo para una sesión administradora.
    expect(screen.queryByRole('link', { name: 'Administración' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /Ana/ }))
    expect(await screen.findByRole('link', { name: 'Administración' })).toBeInTheDocument()
  })

  it('responde 404 a una sesión que no es administradora', async () => {
    mocks.client = adminClient({ isAdmin: false })

    renderRoute(<AdminPage />, '/admin')

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /página no encontrada/i })).toBeInTheDocument()
    })
    expect(screen.queryByRole('heading', { name: 'Cuentas' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /administración/i })).not.toBeInTheDocument()
  })

  it('responde 404 sin sesión: la ruta no se anuncia a quien no entró', async () => {
    mocks.session = { status: 'anonymous' }
    mocks.client = adminClient({ isAdmin: false })

    renderRoute(<AdminPage />, '/admin')

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /página no encontrada/i })).toBeInTheDocument()
    })
  })
})
