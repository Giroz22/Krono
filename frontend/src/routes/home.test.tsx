import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, screen, waitFor } from '@testing-library/react'
import { HomePage } from '@/routes/home'
import { createFakeSupabase } from '@/test/fakeSupabase'
import { renderRoute } from '@/test/renderRoute'

/**
 * La portada cambia de marco, no de contenido.
 *
 * Sin sesión es la tapa del sitio: encabezado con marca y navegación de torneos. Con sesión se
 * dibuja adentro del área privada —barra de arriba y riel, los del panel— y el encabezado público
 * no se suma: `PanelTopBar` ya lleva la cuenta y la bandeja, y el riel ya lleva los destinos.
 *
 * Lo que se afirma acá es qué marco se dibuja y qué marco **no**; el contenido (titular y torneos
 * publicados) tiene que estar en los dos casos.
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

const ana = {
  status: 'authenticated',
  user: { id: 'user-ana', email: 'ana@krono.test', displayName: 'Ana', avatarPath: null },
}

/** Escritorio: con el riel minimizado o expandido, el marco privado se dibuja igual. */
function stubViewport(wide: boolean): void {
  window.matchMedia = ((query: string) => ({
    matches: wide && query.includes('min-width: 1024px'),
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia
}

function homeClient(): void {
  mocks.client = createFakeSupabase({
    tables: {
      // Sin torneos: acá se mira el marco, no el listado (que tiene sus propias pruebas).
      tournaments: [],
      platform_admins: [],
      profiles: [{ id: 'user-ana', display_name: 'Ana', locale: 'es' }],
    },
  })
}

function renderHome() {
  return renderRoute({ home: <HomePage /> }, '/')
}

describe('portada', () => {
  beforeEach(() => {
    stubViewport(true)
    homeClient()
  })

  afterEach(() => {
    cleanup()
    mocks.client = null
  })

  it('sin sesión lleva el encabezado del sitio y no el marco privado', async () => {
    mocks.session = { status: 'anonymous' }

    renderHome()

    // El router resuelve la ruta en un tick: se espera al marco antes de consultarlo.
    await waitFor(() => {
      expect(document.querySelector('.site-header')).not.toBeNull()
    })
    expect(document.querySelector('.panel-topbar')).toBeNull()
    expect(document.querySelector('.panel-rail')).toBeNull()
    // La portada sigue siendo la portada.
    await waitFor(() => {
      expect(screen.getByText('Torneos publicados')).toBeInTheDocument()
    })
  })

  it('con sesión trae la barra y el riel del panel, y el encabezado público no se suma', async () => {
    mocks.session = ana

    renderHome()

    await waitFor(() => {
      expect(document.querySelector('.panel-topbar')).not.toBeNull()
    })
    expect(document.querySelector('.site-header')).toBeNull()
    expect(document.querySelector('.panel-rail')).not.toBeNull()
    // La barra es la del panel: la cuenta y la bandeja de invitaciones, sin navegación de torneos.
    expect(screen.getByRole('link', { name: 'Invitaciones' })).toHaveAttribute(
      'href',
      '/panel/invitaciones',
    )
    expect(screen.getByRole('link', { name: 'Torneos' })).toHaveAttribute('href', '/panel')
    // Y el contenido es el mismo de la portada.
    await waitFor(() => {
      expect(screen.getByText('Torneos publicados')).toBeInTheDocument()
    })
  })

  /**
   * La puerta de entrada vive debajo de la bajada: sin sesión se entra o se crea cuenta; con
   * sesión esas dos no llevan a ningún lado nuevo y queda solo el camino al panel.
   */
  it('sin sesión ofrece entrar o registrarse, y no el panel', async () => {
    mocks.session = { status: 'anonymous' }

    renderHome()

    await waitFor(() => {
      expect(screen.getByRole('link', { name: 'Iniciar sesión' })).toHaveAttribute(
        'href',
        '/login',
      )
    })
    expect(screen.getByRole('link', { name: 'Registrarse' })).toHaveAttribute('href', '/register')
    expect(screen.queryByRole('link', { name: 'Ir al panel' })).toBeNull()
  })

  it('con sesión deja solo la vuelta al panel', async () => {
    mocks.session = ana

    renderHome()

    await waitFor(() => {
      expect(screen.getByRole('link', { name: 'Ir al panel' })).toHaveAttribute('href', '/panel')
    })
    expect(screen.queryByRole('link', { name: 'Iniciar sesión' })).toBeNull()
    expect(screen.queryByRole('link', { name: 'Registrarse' })).toBeNull()
  })
})
