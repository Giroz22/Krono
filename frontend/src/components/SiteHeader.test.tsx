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
  // La ruta no importa: el encabezado es el mismo en todas. Se monta donde `renderRoute`
  // coloca la pantalla de prueba y se espera al router.
  renderRoute(<SiteHeader />, '/panel')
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

  it('sin sesión ofrece Entrar y la apariencia, y nada más', async () => {
    await mountHeader()

    expect(screen.getByRole('link', { name: 'Entrar' })).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Apariencia' })).toBeInTheDocument()

    // Lo que se fue: el rótulo de la disciplina y los destinos sueltos del encabezado.
    expect(screen.queryByText(/hockey subacuático/i)).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /^panel$/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /^admin/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /menú de cuenta/i })).not.toBeInTheDocument()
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
    expect(screen.getByRole('link', { name: 'Mi panel' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Mi perfil' })).toHaveAttribute('href', '/panel#mi-perfil')
    expect(screen.getByRole('button', { name: 'Salir' })).toBeInTheDocument()
    // Y no queda ningún enlace suelto: el menú es la única navegación de cuenta.
    expect(screen.queryByRole('link', { name: 'Entrar' })).not.toBeInTheDocument()
  })

  it('Administración no existe para una sesión sin rol', async () => {
    mocks.session = { status: 'authenticated', user }
    await mountHeader()

    await userEvent.click(accountTrigger())

    await waitFor(() => {
      expect(screen.getByRole('link', { name: 'Mi panel' })).toBeInTheDocument()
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
    await userEvent.click(trigger)

    // Al abrir, el foco entra en el primer destino.
    await waitFor(() => {
      expect(screen.getByRole('link', { name: 'Mi panel' })).toHaveFocus()
    })

    await userEvent.keyboard('{Escape}')

    expect(screen.queryByRole('link', { name: 'Mi panel' })).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
  })

  it('un clic afuera cierra el menú', async () => {
    mocks.session = { status: 'authenticated', user }
    await mountHeader()

    await userEvent.click(accountTrigger())
    expect(screen.getByRole('link', { name: 'Mi panel' })).toBeInTheDocument()

    await userEvent.click(document.body)

    expect(screen.queryByRole('link', { name: 'Mi panel' })).not.toBeInTheDocument()
  })

  it('al tabular fuera del menú, el menú se cierra', async () => {
    mocks.session = { status: 'authenticated', user }
    await mountHeader()

    await userEvent.click(accountTrigger())
    await waitFor(() => {
      expect(screen.getByRole('link', { name: 'Mi panel' })).toHaveFocus()
    })

    // Mi panel → Mi perfil → Salir → sale del componente.
    await userEvent.tab()
    await userEvent.tab()
    await userEvent.tab()

    expect(screen.queryByRole('link', { name: 'Mi panel' })).not.toBeInTheDocument()
  })

  it('Escape cierra aunque el foco siga en el disparador', async () => {
    mocks.session = { status: 'authenticated', user }
    await mountHeader()

    const trigger = accountTrigger()
    trigger.focus()
    await userEvent.keyboard('{Enter}')

    await waitFor(() => {
      expect(screen.getByRole('link', { name: 'Mi panel' })).toHaveFocus()
    })

    // Se vuelve al disparador sin cerrar y Escape sigue cerrando desde cualquier lado.
    await userEvent.tab({ shift: true })
    expect(trigger).toHaveFocus()
    expect(screen.getByRole('link', { name: 'Mi panel' })).toBeInTheDocument()

    await userEvent.keyboard('{Escape}')

    expect(screen.queryByRole('link', { name: 'Mi panel' })).not.toBeInTheDocument()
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
