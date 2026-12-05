import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { SiteHeader } from '@/components/SiteHeader'
import { createFakeSupabase, type FakeSupabase } from '@/test/fakeSupabase'
import { renderRoute } from '@/test/renderRoute'

/**
 * El encabezado tiene una sola tarea por estado: ofrecer la entrada de sesión sin cuenta y, con
 * sesión, una única puerta de cuenta. Nada de enlaces sueltos ni texto de disciplina.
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

const user = { id: 'user-ana', email: 'ana@krono.test', displayName: 'Ana Gómez', avatarPath: null }

function headerClient(options: { isAdmin?: boolean } = {}): FakeSupabase {
  return createFakeSupabase({
    tables: { platform_admins: options.isAdmin ? [{ profile_id: user.id }] : [] },
  })
}

/** El router resuelve la ruta en un tick: se espera al encabezado antes de consultar. */
async function mountHeader(): Promise<void> {
  // La ruta no importa: el encabezado es el mismo en todas. Se monta en el apartado índice del
  // panel y se espera al router.
  renderRoute({ panel: <SiteHeader /> }, '/panel')
  await screen.findByRole('banner')
}

function accountTrigger(): HTMLElement {
  return screen.getByRole('button', { name: /Ana Gómez/ })
}

describe('SiteHeader', () => {
  beforeEach(() => {
    mocks.session = { status: 'anonymous' }
    mocks.client = headerClient()
    mocks.signOut = vi.fn()
  })

  afterEach(() => {
    cleanup()
    mocks.client = null
  })

  it('sin sesión ofrece la misma entrada de cuenta, con las dos puertas adentro', async () => {
    await mountHeader()

    // Una sola pieza, igual que con sesión: «Tu cuenta» abre el menú.
    const trigger = screen.getByRole('button', { name: /Tu cuenta, menú de acceso/ })
    expect(trigger).toBeInTheDocument()
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
    // La apariencia ya no es un control suelto en el encabezado.
    expect(screen.queryByRole('group', { name: 'Apariencia' })).not.toBeInTheDocument()

    await userEvent.click(trigger)

    expect(screen.getByText('Sin sesión')).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Apariencia' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Entrar' })).toHaveAttribute('href', '/login')
    expect(screen.getByRole('link', { name: 'Crear cuenta' })).toHaveAttribute('href', '/register')
    expect(screen.queryByRole('button', { name: 'Salir' })).not.toBeInTheDocument()

    // Lo que se fue: el rótulo de la disciplina y los destinos sueltos del encabezado.
    expect(screen.queryByText(/hockey subacuático/i)).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /^panel$/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /^admin/i })).not.toBeInTheDocument()
  })

  it('con sesión hay una sola entrada de cuenta que abre el menú', async () => {
    mocks.session = { status: 'authenticated', user }
    await mountHeader()

    const trigger = accountTrigger()
    expect(trigger).toHaveAttribute('aria-haspopup', 'true')
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
    // El nombre completo sigue disponible aunque el encabezado lo recorte.
    expect(screen.getByTitle('Ana Gómez')).toBeInTheDocument()

    await userEvent.click(trigger)

    expect(trigger).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('link', { name: 'Torneos' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Ajustes' })).toHaveAttribute('href', '/panel/ajustes')
    expect(screen.getByRole('button', { name: 'Salir' })).toBeInTheDocument()
    // Y no queda ningún enlace suelto: el menú es la única navegación de cuenta.
    expect(screen.queryByRole('link', { name: 'Entrar' })).not.toBeInTheDocument()
    // La apariencia también vive adentro.
    expect(screen.getByRole('group', { name: 'Apariencia' })).toBeInTheDocument()
  })

  it('Administración no existe para una sesión sin rol', async () => {
    mocks.session = { status: 'authenticated', user }
    await mountHeader()

    await userEvent.click(accountTrigger())

    await waitFor(() => {
      expect(screen.getByRole('link', { name: 'Torneos' })).toBeInTheDocument()
    })
    expect(screen.queryByRole('link', { name: 'Administración' })).not.toBeInTheDocument()
  })

  it('Administración aparece cuando la sesión es administradora', async () => {
    mocks.session = { status: 'authenticated', user }
    mocks.client = headerClient({ isAdmin: true })
    await mountHeader()

    await userEvent.click(accountTrigger())

    expect(await screen.findByRole('link', { name: 'Administración' })).toHaveAttribute(
      'href',
      '/admin',
    )
  })

  it('Escape cierra el menú y devuelve el foco al disparador', async () => {
    mocks.session = { status: 'authenticated', user }
    await mountHeader()

    const trigger = accountTrigger()
    trigger.focus()
    await userEvent.keyboard('{Enter}')

    // Con el teclado, al abrir el foco entra en el primer elemento: la fila de apariencia. Con un
    // toque no se mueve, para no armar la trampa de foco de iOS.
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Noche' })).toHaveFocus()
    })

    await userEvent.keyboard('{Escape}')

    expect(screen.queryByRole('link', { name: 'Torneos' })).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
  })

  it('un clic afuera cierra el menú', async () => {
    mocks.session = { status: 'authenticated', user }
    await mountHeader()

    await userEvent.click(accountTrigger())
    expect(screen.getByRole('link', { name: 'Torneos' })).toBeInTheDocument()

    await userEvent.click(document.body)

    expect(screen.queryByRole('link', { name: 'Torneos' })).not.toBeInTheDocument()
  })

  it('al tabular fuera del menú, el menú se cierra', async () => {
    mocks.session = { status: 'authenticated', user }
    await mountHeader()

    accountTrigger().focus()
    await userEvent.keyboard('{Enter}')
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Noche' })).toHaveFocus()
    })

    // Noche → Día → Ajustes → Torneos → Salir → sale del componente.
    await userEvent.tab()
    await userEvent.tab()
    await userEvent.tab()
    await userEvent.tab()
    await userEvent.tab()

    expect(screen.queryByRole('link', { name: 'Torneos' })).not.toBeInTheDocument()
  })

  it('Escape cierra aunque el foco siga en el disparador', async () => {
    mocks.session = { status: 'authenticated', user }
    await mountHeader()

    const trigger = accountTrigger()
    trigger.focus()
    await userEvent.keyboard('{Enter}')

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Noche' })).toHaveFocus()
    })

    // Se vuelve al disparador sin cerrar y Escape sigue cerrando desde cualquier lado.
    await userEvent.tab({ shift: true })
    expect(trigger).toHaveFocus()
    expect(screen.getByRole('link', { name: 'Torneos' })).toBeInTheDocument()

    await userEvent.keyboard('{Escape}')

    expect(screen.queryByRole('link', { name: 'Torneos' })).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()
  })

  it('Salir cierra la sesión', async () => {
    mocks.session = { status: 'authenticated', user }
    await mountHeader()

    await userEvent.click(accountTrigger())
    await userEvent.click(screen.getByRole('button', { name: 'Salir' }))

    expect(mocks.signOut).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('button', { name: 'Salir' })).not.toBeInTheDocument()
  })

  it('el nombre se trunca y no empuja el encabezado', async () => {
    mocks.session = {
      status: 'authenticated',
      user: { ...user, displayName: 'Ana María de los Ángeles Gómez Fernández' },
    }
    await mountHeader()

    const name = screen.getByTitle('Ana María de los Ángeles Gómez Fernández')
    expect(name).toHaveClass('truncate')
    expect(name).toHaveAttribute('title', 'Ana María de los Ángeles Gómez Fernández')
  })
})
