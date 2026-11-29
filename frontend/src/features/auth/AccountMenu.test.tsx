import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { PanelLayout } from '@/routes/panel'
import { createFakeSupabase } from '@/test/fakeSupabase'
import { renderRoute } from '@/test/renderRoute'

/**
 * La entrada de cuenta del encabezado navega, no hace scroll: *Mi perfil* es `/panel/ajustes`.
 *
 * Se monta el layout real del área privada —que trae el encabezado con la entrada de cuenta—,
 * así el test también comprueba que pasar de un apartado a otro no recarga: el `aria-current`
 * se mueve con la ruta y la barra sigue en su lugar.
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

const session = {
  status: 'authenticated',
  user: {
    id: 'user-ana',
    email: 'ana@krono.test',
    displayName: 'Ana',
    avatarPath: null,
  },
}

function menuClient(options: { isAdmin?: boolean } = {}) {
  return createFakeSupabase({
    tables: {
      profiles: [{ id: 'user-ana', display_name: 'Ana' }],
      platform_admins: options.isAdmin ? [{ profile_id: 'user-ana' }] : [],
    },
  })
}

function renderPanelWithMenu() {
  return renderRoute(
    {
      panelLayout: <PanelLayout />,
      panel: <p>mis torneos</p>,
      panelSettings: <h1>Ajustes de la cuenta</h1>,
      home: <p>portada</p>,
    },
    '/panel',
  )
}

function accountTrigger(): HTMLElement {
  return screen.getByRole('button', { name: /Ana, menú de cuenta/ })
}

describe('AccountMenu', () => {
  beforeEach(() => {
    mocks.session = session
    mocks.client = menuClient()
  })

  afterEach(() => {
    cleanup()
    mocks.client = null
  })

  it('Mi perfil lleva a /panel/ajustes y la barra sigue en su lugar', async () => {
    renderPanelWithMenu()

    await userEvent.click(await waitFor(() => accountTrigger()))
    await userEvent.click(await screen.findByRole('link', { name: 'Mi perfil' }))

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Ajustes de la cuenta' })).toBeInTheDocument()
    })

    // El apartado activo se movió: la navegación no se rearmó, siguió a la ruta.
    const nav = screen.getByRole('navigation', { name: 'Secciones de tu cuenta' })
    const current = nav.querySelectorAll('[aria-current="page"]')
    expect(current).toHaveLength(1)
    expect(current[0]).toHaveTextContent('Ajustes')
    // El menú se cerró al navegar: no queda abierto sobre la pantalla nueva.
    expect(screen.queryByRole('link', { name: 'Mi perfil' })).not.toBeInTheDocument()
  })

  it('Administración solo está en el menú de una sesión administradora', async () => {
    mocks.client = menuClient({ isAdmin: false })
    renderPanelWithMenu()

    await userEvent.click(await waitFor(() => accountTrigger()))
    expect(await screen.findByRole('link', { name: 'Mi panel' })).toBeInTheDocument()
    // El rol llegó vacío: el destino no se anuncia ni en el menú ni en la barra.
    expect(screen.queryByRole('link', { name: 'Administración' })).not.toBeInTheDocument()
  })

  it('con rol de administrador el menú suma Administración', async () => {
    mocks.client = menuClient({ isAdmin: true })
    renderPanelWithMenu()

    await waitFor(() => {
      expect(screen.getByRole('link', { name: 'Administración' })).toBeInTheDocument()
    })

    await userEvent.click(accountTrigger())
    const perfil = await screen.findByRole('link', { name: 'Mi perfil' })
    expect(perfil.closest('ul')?.textContent).toContain('Administración')
  })
})
