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

  it('sin torneos el vacío ofrece el alta y no la anuncia como pendiente', async () => {
    mocks.client = panelClient([])

    renderPanel()

    await waitFor(() => {
      expect(screen.getByText('Todavía no tenés torneos.')).toBeInTheDocument()
    })

    // Dice qué va a aparecer y cuál es el próximo paso real...
    expect(screen.getByText(/acá van a aparecer los torneos que organices/i)).toBeInTheDocument()
    // ...y el alta ya no se anuncia como algo que todavía no existe.
    expect(screen.queryByText(/todavía no está disponible/i)).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Crear torneo' })).toHaveAttribute(
      'href',
      '/panel/torneos/nuevo',
    )
    expect(screen.getByRole('link', { name: 'Ver torneos publicados' })).toBeInTheDocument()
    // Una sola acción dominante: la tiene el vacío, la cabecera no la repite.
    expect(screen.getAllByRole('link', { name: 'Crear torneo' })).toHaveLength(1)
  })

  it('con torneos el alta vive en la cabecera, una sola vez', async () => {
    mocks.client = panelClient([
      {
        id: 't1',
        slug: 'copa-primavera',
        name: 'Copa Primavera',
        category: 'mixed',
        format: 'round_robin',
        status: 'draft',
        is_public: false,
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
    ])

    renderPanel()

    await waitFor(() => {
      expect(screen.getByText('Copa Primavera')).toBeInTheDocument()
    })

    const creates = screen.getAllByRole('link', { name: 'Crear torneo' })
    expect(creates).toHaveLength(1)
    // Está en la cabecera del apartado, junto al titular, y no en un vacío que ya no aplica.
    const heading = screen.getByRole('heading', { name: 'Mis torneos' })
    expect(heading.parentElement?.parentElement).toContainElement(creates[0]!)
    // El contador acompaña al titular y concuerda en número.
    expect(heading.parentElement).toContainElement(screen.getByLabelText('1 torneo en tu panel'))
    expect(screen.queryByText('Todavía no tenés torneos.')).not.toBeInTheDocument()
    // El nombre de cada fila es la puerta al detalle del torneo.
    expect(screen.getByRole('link', { name: 'Copa Primavera' })).toHaveAttribute(
      'href',
      '/panel/torneos/copa-primavera',
    )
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
    // Ajustes vive al pie del riel, no en la lista de apartados de trabajo.
    expect(document.querySelector('.panel-nav__foot')).toContainElement(
      screen.getByRole('link', { name: 'Ajustes' }),
    )
    // Y la persona vive debajo de la regla, en una sola entrada de cuenta.
    expect(document.querySelector('.panel-rail__person')).toContainElement(
      screen.getByRole('button', { name: /menú de cuenta/ }),
    )
  })

  it.each(['/panel/torneos/nuevo', '/panel/torneos/copa-primavera'])(
    'en %s el riel marca Mis torneos y no Ajustes',
    async (path) => {
      mocks.client = panelClient([])

      renderPanel(path)

      const nav = await screen.findByRole('navigation', { name: 'Secciones de tu cuenta' })
      const current = nav.querySelectorAll('[aria-current="page"]')
      expect(current).toHaveLength(1)
      expect(current[0]).toHaveTextContent('Mis torneos')
      expect(screen.getByRole('link', { name: 'Ajustes' })).not.toHaveAttribute('aria-current')
    },
  )

  it('Administración solo aparece para una sesión administradora', async () => {
    mocks.client = panelClient([], { isAdmin: false })

    renderPanel()

    const nav = await screen.findByRole('navigation', { name: 'Secciones de tu cuenta' })
    await waitFor(() => {
      // Mis torneos y Ajustes: el pie también es navegación.
      expect(nav.querySelectorAll('a')).toHaveLength(2)
    })
    expect(screen.queryByRole('link', { name: 'Administración' })).not.toBeInTheDocument()
  })

  it('el riel se puede minimizar y expandir, y la preferencia se recuerda', async () => {
    mocks.client = panelClient([])
    window.localStorage.setItem('krono-panel-nav', 'expanded')

    renderPanel()

    const toggle = await screen.findByRole('button', { name: 'Minimizar navegación' })
    expect(toggle).toHaveAttribute('aria-expanded', 'true')

    const rail = document.querySelector('.panel-rail') as HTMLElement
    expect(rail).toHaveAttribute('data-state', 'open')
    expect(rail).toHaveAttribute('data-compact', 'false')
    expect(rail).toContainElement(toggle)

    const nav = screen.getByRole('navigation', { name: 'Secciones de tu cuenta' })
    // `aria-controls` apunta al `nav` real, que sigue en el DOM en los dos estados.
    expect(toggle).toHaveAttribute('aria-controls', nav.id)
    // La marca vive en el riel y es el camino de vuelta a la portada.
    expect(rail).toContainElement(screen.getByRole('link', { name: 'Krono, ir a la portada' }))
    expect(rail).toContainElement(screen.getByRole('link', { name: 'Ajustes' }))
    expect(rail).toContainElement(screen.getByRole('button', { name: /menú de cuenta/ }))

    await userEvent.click(toggle)

    const expand = screen.getByRole('button', { name: 'Expandir navegación' })
    expect(expand).toHaveAttribute('aria-expanded', 'false')
    // Minimizado no es oculto: el riel sigue visible, en el árbol accesible y en el tabulado.
    expect(document.querySelector('.panel-rail')).toHaveAttribute('data-state', 'open')
    expect(document.querySelector('.panel-rail')).toHaveAttribute('data-compact', 'true')
    expect(
      screen.getByRole('navigation', { name: 'Secciones de tu cuenta' }),
    ).toBeInTheDocument()
    // El texto de los destinos se oculta visualmente, no se borra: el nombre no cambia.
    expect(screen.getByRole('link', { name: 'Mis torneos' })).toHaveAttribute('title', 'Mis torneos')
    expect(window.localStorage.getItem('krono-panel-nav')).toBe('compact')
    // El contenido no repite la marca ni la salida: las dos viven en el riel.
    const main = document.querySelector('.panel-main') as HTMLElement
    expect(within(main).queryByRole('link', { name: 'Krono, ir a la portada' })).not.toBeInTheDocument()

    await userEvent.click(expand)

    expect(document.querySelector('.panel-rail')).toHaveAttribute('data-compact', 'false')
    expect(screen.getByRole('link', { name: 'Mis torneos' })).not.toHaveAttribute('title')
    expect(window.localStorage.getItem('krono-panel-nav')).toBe('expanded')
  })

  it('el control del riel vive adentro del riel, no en el encabezado', async () => {
    mocks.client = panelClient([])
    window.localStorage.setItem('krono-panel-nav', 'expanded')

    renderPanel()

    const toggle = await screen.findByRole('button', { name: 'Minimizar navegación' })
    const rail = document.querySelector('.panel-rail') as HTMLElement

    // El riel minimizado nunca desaparece, así que el control no necesita un lugar afuera: en
    // escritorio no hay encabezado y todo lo de la persona vive en la columna.
    expect(rail).toContainElement(toggle)
    expect(screen.queryByRole('banner')).not.toBeInTheDocument()
    expect(rail.querySelector('.panel-rail__head')).toContainElement(toggle)
    expect(rail).toContainElement(screen.getByRole('button', { name: /menú de cuenta/ }))
  })

  it('arranca minimizado si así se eligió antes', async () => {
    window.localStorage.setItem('krono-panel-nav', 'compact')
    mocks.client = panelClient([])

    renderPanel()

    expect(await screen.findByRole('button', { name: 'Expandir navegación' })).toBeInTheDocument()
    expect(document.querySelector('.panel-rail')).toHaveAttribute('data-compact', 'true')
    expect(screen.getByRole('navigation', { name: 'Secciones de tu cuenta' })).toBeInTheDocument()
  })

  it('respeta la preferencia vieja de riel oculto como riel minimizado', async () => {
    window.localStorage.setItem('krono-panel-nav', 'closed')
    mocks.client = panelClient([])

    renderPanel()

    expect(await screen.findByRole('button', { name: 'Expandir navegación' })).toBeInTheDocument()
    expect(document.querySelector('.panel-rail')).toHaveAttribute('data-compact', 'true')
  })

  it('con rol de administrador suma el destino de administración', async () => {
    mocks.client = panelClient([], { isAdmin: true })

    renderPanel()

    await waitFor(() => {
      expect(screen.getByRole('link', { name: 'Administración' })).toBeInTheDocument()
    })
  })
})
