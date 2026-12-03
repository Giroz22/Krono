import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, screen, waitFor, within } from '@testing-library/react'
import { AdminPage } from '@/routes/admin'
import { createFakeSupabase, type FakeSupabase } from '@/test/fakeSupabase'
import { renderRoute } from '@/test/renderRoute'

/**
 * Guard de `/admin`: para quien no es administrador de plataforma la ruta no existe y se responde
 * con el 404 del router —fuera del marco del área privada, no un cartel dentro de la barra—.
 * Quien sí lo es ve el panel montado en la misma navegación que `/panel`.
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
  user: { id: 'user-admin', email: 'ana@krono.test', displayName: 'Ana', avatarPath: null },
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

function renderAdmin() {
  return renderRoute({ admin: <AdminPage /> }, '/admin')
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

    renderAdmin()

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Administración de plataforma' })).toBeInTheDocument()
    })
    expect(screen.getByRole('heading', { name: 'Torneos' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Cuentas' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Auditoría' })).toBeInTheDocument()
    expect(screen.queryByText('Página no encontrada')).not.toBeInTheDocument()

    // Los tres bloques conservan su navegación en página... (el riel también tiene un destino
    // «Torneos», así que se busca dentro del contenido).
    const main = within(screen.getByRole('main'))
    expect(main.getByRole('link', { name: 'Torneos' })).toHaveAttribute('href', '#torneos')
    expect(main.getByRole('link', { name: 'Cuentas' })).toHaveAttribute('href', '#cuentas')
    expect(main.getByRole('link', { name: 'Auditoría' })).toHaveAttribute('href', '#auditoria')

    // ...y la administración es un apartado más de la barra del área privada, marcado como actual.
    const nav = screen.getByRole('navigation', { name: 'Secciones de tu cuenta' })
    const current = nav.querySelectorAll('[aria-current="page"]')
    expect(current).toHaveLength(1)
    expect(current[0]).toHaveTextContent('Administración')
  })

  it('responde 404 a una sesión que no es administradora', async () => {
    mocks.client = adminClient({ isAdmin: false })

    renderAdmin()

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /página no encontrada/i })).toBeInTheDocument()
    })
    expect(screen.queryByRole('heading', { name: 'Cuentas' })).not.toBeInTheDocument()
    // El 404 no está montado en la barra: no hay navegación del área privada alrededor.
    expect(
      screen.queryByRole('navigation', { name: 'Secciones de tu cuenta' }),
    ).not.toBeInTheDocument()
  })

  it('responde 404 sin sesión: la ruta no se anuncia a quien no entró', async () => {
    mocks.session = { status: 'anonymous' }
    mocks.client = adminClient({ isAdmin: false })

    renderAdmin()

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /página no encontrada/i })).toBeInTheDocument()
    })
  })
})
