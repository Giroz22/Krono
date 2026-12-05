import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { PanelLayout } from '@/routes/panel'
import { SiteHeader } from '@/components/SiteHeader'
import { createFakeSupabase } from '@/test/fakeSupabase'
import { renderRoute } from '@/test/renderRoute'

/**
 * La entrada de cuenta tiene dos contenidos según dónde vive.
 *
 * En el **encabezado** (portada) navega: *Mi panel*, *Mi perfil*, *Administración* si la sesión
 * es administradora, y *Salir*. En el **riel del área privada** no repite destinos —el riel ya
 * los tiene— y el menú queda para lo de la persona: la apariencia y la salida.
 *
 * El primer grupo monta el layout real del área privada, así también comprueba que cambiar de
 * apartado no rearma la barra.
 */

const mocks = vi.hoisted(() => ({
  client: null as unknown,
  session: null as unknown,
  signOut: vi.fn(),
}))

vi.mock('@/lib/supabase', () => ({
  isSupabaseConfigured: true,
  getSupabase: () => mocks.client,
}))

vi.mock('@/features/auth/session', () => ({
  useSession: () => mocks.session,
  refreshProfile: async () => {},
  signOutCurrentUser: () => mocks.signOut(),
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

/** Área privada: el menú vive en el riel. */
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

/** Portada con sesión: el menú vive en el encabezado. */
function renderSiteMenu() {
  return renderRoute(
    {
      home: <SiteHeader />,
      panelLayout: <PanelLayout />,
      panel: <p>mis torneos</p>,
      panelSettings: <h1>Ajustes de la cuenta</h1>,
    },
    '/',
  )
}

function accountTrigger(): HTMLElement {
  return screen.getByRole('button', { name: /Ana, menú de cuenta/ })
}

describe('menú de cuenta del riel', () => {
  beforeEach(() => {
    mocks.session = session
    mocks.client = menuClient()
    mocks.signOut = vi.fn()
  })

  afterEach(() => {
    cleanup()
    mocks.client = null
    document.documentElement.removeAttribute('data-theme')
    localStorage.clear()
  })

  it('reúne apariencia, ajustes y salida, y no repite los destinos del riel', async () => {
    renderPanelWithMenu()

    await userEvent.click(await waitFor(() => accountTrigger()))

    const menu = (await screen.findByText('Apariencia')).closest('.account-menu') as HTMLElement
    expect(within(menu).getByRole('group', { name: 'Apariencia' })).toBeInTheDocument()
    expect(within(menu).getByRole('link', { name: 'Ajustes' })).toHaveAttribute(
      'href',
      '/panel/ajustes',
    )
    expect(within(menu).getByRole('button', { name: 'Salir' })).toBeInTheDocument()

    // Los destinos de trabajo ya están en el riel: el menú no los duplica. *Ajustes* sí está,
    // porque no es un apartado del riel sino configuración de la persona.
    expect(within(menu).queryByRole('link', { name: 'Torneos' })).not.toBeInTheDocument()
    expect(within(menu).queryByRole('link', { name: 'Administración' })).not.toBeInTheDocument()
    // Y el riel ya no tiene una salida suelta: la cuenta es la única puerta.
    expect(screen.getAllByRole('button', { name: 'Salir' })).toHaveLength(1)
  })

  it('cambiar la apariencia aplica el tema y deja el menú abierto', async () => {
    renderPanelWithMenu()

    await userEvent.click(await waitFor(() => accountTrigger()))
    await userEvent.click(await screen.findByRole('button', { name: 'Día' }))

    expect(document.documentElement.getAttribute('data-theme')).toBe('light')
    expect(localStorage.getItem('krono-theme')).toBe('light')
    // Elegir una preferencia no navega: el menú sigue donde estaba.
    expect(screen.getByRole('button', { name: 'Salir' })).toBeInTheDocument()
  })

  it('Salir cierra la sesión desde el menú', async () => {
    renderPanelWithMenu()

    await userEvent.click(await waitFor(() => accountTrigger()))
    await userEvent.click(screen.getByRole('button', { name: 'Salir' }))

    expect(mocks.signOut).toHaveBeenCalledTimes(1)
  })
})

describe('el menú responde al primer toque', () => {
  beforeEach(() => {
    mocks.session = session
    mocks.client = menuClient()
    mocks.signOut = vi.fn()
  })

  afterEach(() => {
    cleanup()
    mocks.client = null
  })

  /**
   * Reproduce el gesto de iOS: `pointerdown` adentro y después el foco a ninguna parte, porque
   * Safari no le da el foco al elemento que se toca. Era justo lo que desmontaba el menú antes de
   * que el `click` llegara al ítem, así que el primer toque no hacía nada.
   */
  function tapWithoutFocus(element: HTMLElement) {
    element.dispatchEvent(new Event('pointerdown', { bubbles: true }))
    ;(document.activeElement as HTMLElement | null)?.blur()
  }

  it('abrir con un toque no mueve el foco adentro del menú', async () => {
    renderSiteMenu()

    await userEvent.click(await waitFor(() => accountTrigger()))
    await new Promise((resolve) => setTimeout(resolve, 50))

    expect(document.querySelector('.account-menu')?.contains(document.activeElement)).toBe(false)
  })

  it('un toque en Salir cierra la sesión en el primer intento', async () => {
    renderSiteMenu()

    await userEvent.click(await waitFor(() => accountTrigger()))
    const salir = await screen.findByRole('button', { name: 'Salir' })

    tapWithoutFocus(salir)
    // El toque no desmonta el menú: el `click` todavía tiene dónde caer.
    expect(screen.getByRole('button', { name: 'Salir' })).toBeInTheDocument()

    await userEvent.click(salir)
    expect(mocks.signOut).toHaveBeenCalledTimes(1)
  })

  it('con teclado el foco entra en el menú y salir de él lo cierra', async () => {
    renderSiteMenu()

    const trigger = await waitFor(() => accountTrigger())
    trigger.focus()
    await userEvent.keyboard('{Enter}')

    // Quien abrió con Enter no vuelve a tabular a ciegas: el foco ya está en el primer ítem.
    await waitFor(() => {
      expect(document.querySelector('.account-menu')?.contains(document.activeElement)).toBe(true)
    })

    ;(document.activeElement as HTMLElement | null)?.blur()
    await waitFor(() => {
      expect(document.querySelector('.account-menu')).toBeNull()
    })
  })
})

describe('menú de cuenta del encabezado', () => {
  beforeEach(() => {
    mocks.session = session
    mocks.client = menuClient()
    mocks.signOut = vi.fn()
  })

  afterEach(() => {
    cleanup()
    mocks.client = null
  })

  it('Ajustes lleva a /panel/ajustes y la barra sigue en su lugar', async () => {
    renderSiteMenu()

    await userEvent.click(await waitFor(() => accountTrigger()))
    await userEvent.click(await screen.findByRole('link', { name: 'Ajustes' }))

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Ajustes de la cuenta' })).toBeInTheDocument()
    })

    // La navegación no se rearmó: siguió a la ruta y *Ajustes* no es un destino del `nav` —su
    // atajo vive al pie del riel, fuera de la lista— así que ninguna fila queda marcada.
    const nav = screen.getByRole('navigation', { name: 'Secciones de tu cuenta' })
    expect(nav.querySelectorAll('[aria-current="page"]')).toHaveLength(0)
    expect(screen.getByRole('link', { name: 'Torneos' })).not.toHaveAttribute('aria-current')
    // El menú se cerró al navegar: no queda abierto sobre la pantalla nueva.
    expect(document.querySelector('.account-menu')).toBeNull()
  })

  it('Administración solo está en el menú de una sesión administradora', async () => {
    mocks.client = menuClient({ isAdmin: false })
    renderSiteMenu()

    await userEvent.click(await waitFor(() => accountTrigger()))
    expect(await screen.findByRole('link', { name: 'Torneos' })).toBeInTheDocument()
    // El rol llegó vacío: el destino no se anuncia ni en el menú ni en el riel.
    expect(screen.queryByRole('link', { name: 'Administración' })).not.toBeInTheDocument()
  })

  it('con rol de administrador el menú suma Administración', async () => {
    mocks.client = menuClient({ isAdmin: true })
    renderSiteMenu()

    await userEvent.click(await waitFor(() => accountTrigger()))
    const ajustes = await screen.findByRole('link', { name: 'Ajustes' })
    expect(ajustes.closest('ul')?.textContent).toContain('Administración')
  })
})
