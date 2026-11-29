import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useSearch } from '@tanstack/react-router'
import { PanelLayout } from '@/routes/panel'
import { PanelIndexPage } from '@/routes/panel-index'
import { createFakeSupabase, type FakeSupabase, type TableResponse } from '@/test/fakeSupabase'
import { renderRoute } from '@/test/renderRoute'

/**
 * `/panel` (Mis torneos) dentro de su layout: la tabla, su vacío y su error, más la navegación
 * del área privada —guard de sesión, apartado activo y el destino de administración—.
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
  user: { id: 'user-ana', email: 'ana@krono.test', displayName: 'Ana', avatarPath: null },
}

function panelClient(
  tournaments: TableResponse,
  options: { isAdmin?: boolean } = {},
): FakeSupabase {
  return createFakeSupabase({
    tables: {
      my_tournaments: tournaments,
      profiles: [{ id: 'user-ana', display_name: 'Ana', locale: 'es' }],
      platform_admins: options.isAdmin ? [{ profile_id: 'user-ana' }] : [],
    },
  })
}

/** Lo único que importa de `/login` en este test: la ruta pedida que viaja en `?redirect=`. */
function LoginProbe() {
  const search = useSearch({ from: '/login' })
  return <p>{`login:${search.redirect ?? 'sin-redirect'}`}</p>
}

function renderPanel(path = '/panel') {
  return renderRoute(
    { panelLayout: <PanelLayout />, panel: <PanelIndexPage />, login: <LoginProbe /> },
    path,
  )
}

describe('/panel', () => {
  beforeEach(() => {
    mocks.session = session
  })

  afterEach(() => {
    cleanup()
    mocks.client = null
  })

  it('sin torneos muestra un vacío honesto, sin botón de crear', async () => {
    mocks.client = panelClient([])

    renderPanel()

    await waitFor(() => {
      expect(screen.getByText('Todavía no tenés torneos.')).toBeInTheDocument()
    })

    // Dice qué va a aparecer y cuál es el próximo paso real...
    expect(screen.getByText(/acá van a aparecer los torneos que organices/i)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Ver torneos publicados' })).toBeInTheDocument()
    // ...y no ofrece una pantalla que todavía no existe.
    expect(screen.queryByRole('button', { name: /crear torneo/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /crear torneo/i })).not.toBeInTheDocument()
  })

  it('lista los torneos con estado, fechas y rol', async () => {
    mocks.client = panelClient([
      {
        id: 't1',
        slug: 'copa-primavera',
        name: 'Copa Primavera',
        category: 'mixed',
        format: 'round_robin',
        status: 'published',
        is_public: true,
        owner_id: 'user-ana',
        venue: 'Pileta del Club',
        starts_on: '2026-03-14',
        ends_on: '2026-03-15',
        squad_max: 12,
        lineup_max: 10,
        self_registration: true,
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
        my_role: 'owner',
      },
      {
        id: 't2',
        slug: 'copa-otono',
        name: 'Copa Otoño',
        category: 'women',
        format: 'groups_playoff',
        status: 'draft',
        is_public: false,
        owner_id: 'other',
        venue: null,
        starts_on: null,
        ends_on: null,
        squad_max: 12,
        lineup_max: 10,
        self_registration: false,
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
        my_role: 'scorer',
      },
    ])

    renderPanel()

    await waitFor(() => {
      expect(screen.getByText('Copa Primavera')).toBeInTheDocument()
    })
    expect(screen.getByRole('heading', { name: 'Mis torneos' })).toBeInTheDocument()
    expect(screen.getByText('Copa Otoño')).toBeInTheDocument()
    expect(screen.getByText('Publicado')).toBeInTheDocument()
    expect(screen.getByText('Borrador')).toBeInTheDocument()
    expect(screen.getByText('Organizador')).toBeInTheDocument()
    expect(screen.getByText('Staff · anotador')).toBeInTheDocument()
    expect(screen.getByText('Mixto')).toBeInTheDocument()
    expect(screen.queryByText('Todavía no tenés torneos.')).not.toBeInTheDocument()
  })

  it('si la consulta falla lo dice y ofrece reintentar', async () => {
    mocks.client = panelClient({ rows: [], error: { message: 'upstream unavailable' } })

    renderPanel()

    await waitFor(() => {
      expect(screen.getByText('No pudimos cargar tus torneos.')).toBeInTheDocument()
    })
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeInTheDocument()
    // Nunca un cero ni un vacío falso: el contador no inventa un dato que no llegó.
    expect(screen.queryByText('Todavía no tenés torneos.')).not.toBeInTheDocument()
    expect(screen.getByLabelText('— torneos en tu panel')).toHaveTextContent('—')
  })

  it('sin sesión redirige a /login conservando la ruta pedida', async () => {
    mocks.session = { status: 'anonymous' }
    mocks.client = panelClient([])

    renderPanel('/panel')

    await waitFor(() => {
      expect(screen.getByText('login:/panel')).toBeInTheDocument()
    })
  })

  it('marca el apartado actual con aria-current y solo con él', async () => {
    mocks.client = panelClient([])

    renderPanel('/panel')

    const nav = await screen.findByRole('navigation', { name: 'Secciones de tu cuenta' })
    expect(nav).toBeInTheDocument()

    const current = nav.querySelectorAll('[aria-current="page"]')
    expect(current).toHaveLength(1)
    expect(current[0]).toHaveTextContent('Mis torneos')
    expect(screen.getByRole('link', { name: 'Ajustes' })).not.toHaveAttribute('aria-current')
    expect(screen.getByRole('link', { name: 'Volver a la portada' })).toBeInTheDocument()
  })

  it('Administración solo aparece para una sesión administradora', async () => {
    mocks.client = panelClient([], { isAdmin: false })

    renderPanel()

    const nav = await screen.findByRole('navigation', { name: 'Secciones de tu cuenta' })
    await waitFor(() => {
      expect(nav.querySelectorAll('a')).toHaveLength(3)
    })
    expect(screen.queryByRole('link', { name: 'Administración' })).not.toBeInTheDocument()
  })

  it('el riel se puede ocultar y volver a mostrar, y la preferencia se recuerda', async () => {
    mocks.client = panelClient([])

    renderPanel()

    const toggle = await screen.findByRole('button', { name: 'Ocultar navegación' })
    expect(toggle).toHaveAttribute('aria-expanded', 'true')

    const rail = document.querySelector('.panel-rail') as HTMLElement
    expect(rail).toHaveAttribute('data-state', 'open')
    expect(rail).not.toHaveAttribute('aria-hidden')

    const nav = screen.getByRole('navigation', { name: 'Secciones de tu cuenta' })
    // `aria-controls` apunta al `nav` real, que sigue en el DOM aunque el riel esté oculto.
    expect(toggle).toHaveAttribute('aria-controls', nav.id)
    // La salida a la portada vive en el riel, una sola vez en toda la pantalla.
    expect(screen.getAllByRole('link', { name: 'Volver a la portada' })).toHaveLength(1)
    expect(rail).toContainElement(screen.getByRole('link', { name: 'Volver a la portada' }))

    await userEvent.click(toggle)

    const reopen = screen.getByRole('button', { name: 'Mostrar navegación' })
    expect(reopen).toHaveAttribute('aria-expanded', 'false')
    // Oculto es oculto: sale del árbol accesible y del orden de tabulación, sin desmontarse.
    expect(document.querySelector('.panel-rail')).toHaveAttribute('data-state', 'closed')
    expect(document.querySelector('.panel-rail')).toHaveAttribute('aria-hidden', 'true')
    expect(
      screen.queryByRole('navigation', { name: 'Secciones de tu cuenta' }),
    ).not.toBeInTheDocument()
    expect(window.localStorage.getItem('krono-panel-nav')).toBe('closed')
    // El contenido no repite la salida: el riel de alto completo la tiene y el botón está siempre.
    const main = document.querySelector('.panel-main') as HTMLElement
    expect(within(main).queryByRole('link', { name: 'Volver a la portada' })).not.toBeInTheDocument()

    await userEvent.click(reopen)

    expect(document.querySelector('.panel-rail')).toHaveAttribute('data-state', 'open')
    expect(screen.getByRole('navigation', { name: 'Secciones de tu cuenta' })).toBeInTheDocument()
    expect(window.localStorage.getItem('krono-panel-nav')).toBe('open')
  })

  it('el botón del riel vive en el encabezado, antes de la marca', async () => {
    mocks.client = panelClient([])

    renderPanel()

    const toggle = await screen.findByRole('button', { name: 'Ocultar navegación' })
    const brand = screen.getByRole('link', { name: 'Krono, ir a la portada' })
    const header = screen.getByRole('banner')

    expect(header).toContainElement(toggle)
    // Es la primera parada del teclado: va antes de la marca en el orden del documento.
    expect(
      toggle.compareDocumentPosition(brand) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    // Y el riel queda fuera del encabezado: no lo tapa ni al revés.
    expect(header).not.toContainElement(document.querySelector('.panel-rail') as HTMLElement)
  })

  it('arranca con la navegación oculta si así se eligió antes', async () => {
    window.localStorage.setItem('krono-panel-nav', 'closed')
    mocks.client = panelClient([])

    renderPanel()

    expect(await screen.findByRole('button', { name: 'Mostrar navegación' })).toBeInTheDocument()
    expect(document.querySelector('.panel-rail')).toHaveAttribute('data-state', 'closed')
    expect(screen.queryByRole('navigation', { name: 'Secciones de tu cuenta' })).not.toBeInTheDocument()
  })

  it('con rol de administrador suma el destino de administración', async () => {
    mocks.client = panelClient([], { isAdmin: true })

    renderPanel()

    await waitFor(() => {
      expect(screen.getByRole('link', { name: 'Administración' })).toBeInTheDocument()
    })
  })
})
