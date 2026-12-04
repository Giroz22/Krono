import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { AdminLayout } from '@/routes/admin'
import { AdminAccountsPage } from '@/routes/admin-accounts'
import { AdminAuditPage } from '@/routes/admin-audit'
import { AdminTournamentsPage } from '@/routes/admin-tournaments'
import { createFakeSupabase, type FakeSupabase } from '@/test/fakeSupabase'
import { renderRoute } from '@/test/renderRoute'

/**
 * Panel de plataforma: un layout con guard y tres apartados, cada uno con su dirección.
 *
 * Lo que se prueba acá no es el contenido de los bloques —cada uno tiene su archivo—, sino la
 * arquitectura: el 404 de quien no es administrador vale en las tres hijas, la barra marca el
 * apartado abierto y llegar a uno **no** dispara las consultas de los otros dos.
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

function adminClient(options: {
  isAdmin: boolean
  tournaments?: Record<string, unknown>[]
}): FakeSupabase {
  return createFakeSupabase({
    tables: {
      platform_admins: options.isAdmin ? [{ profile_id: 'user-admin' }] : [],
      profiles: [{ id: 'user-admin', display_name: 'Ana', locale: 'es' }],
      tournaments: options.tournaments ?? [],
      admin_audit_log: [],
    },
    rpcs: { list_platform_accounts: { data: [] }, delete_tournament: { data: null } },
  })
}

/**
 * Dos torneos ajenos: el caso normal del panel. Uno publicado y uno en borrador, porque el link
 * tiene que abrir los dos. El destino es el detalle del panel (`/panel/torneos/$slug`), el mismo que
 * abre la lista de *Torneos*: el administrador de plataforma administra cualquier torneo, y
 * `my_tournaments` se lo muestra entero desde la migración del 4/12.
 */
const demoTournaments = [
  {
    id: 'tournament-1',
    slug: 'copa-primavera-2027',
    name: 'Copa Primavera 2027',
    category: 'mixed',
    status: 'published',
    is_public: true,
    starts_on: '2027-03-14',
    ends_on: '2027-03-15',
    venue: 'Pileta del Club Náutico',
  },
  {
    id: 'tournament-2',
    slug: 'copa-de-otono-2027',
    name: 'Copa de Otoño 2027',
    category: 'women',
    status: 'draft',
    is_public: false,
    starts_on: '2027-04-10',
    ends_on: '2027-04-11',
    venue: 'Pileta Municipal',
  },
]

const adminScreens = {
  admin: <AdminLayout />,
  adminTournaments: <AdminTournamentsPage />,
  adminAccounts: <AdminAccountsPage />,
  adminAudit: <AdminAuditPage />,
}

function renderAdmin(path = '/admin/torneos') {
  return renderRoute(adminScreens, path)
}

/** La barra de apartados, no el riel: los dos tienen un destino «Torneos» y uno «Administración». */
function sectionBar() {
  return within(screen.getByRole('navigation', { name: 'Apartados del panel' }))
}

/** Las acciones de una fila, buscadas por el nombre del torneo que abre su link. */
function tournamentRow(name: string) {
  const link = screen.getByRole('link', { name })
  const row = link.closest('tr')
  if (!row) throw new Error(`Sin fila para ${name}`)
  return within(row as HTMLElement)
}

describe('/admin', () => {
  beforeEach(() => {
    mocks.session = adminSession
  })

  afterEach(() => {
    cleanup()
    mocks.client = null
  })

  it('lleva `/admin` a Torneos: los links viejos siguen sirviendo', async () => {
    mocks.client = adminClient({ isAdmin: true })

    const { router } = renderAdmin('/admin')

    await waitFor(() => expect(router.state.location.pathname).toBe('/admin/torneos'))
    expect(
      await screen.findByRole('heading', { name: 'Administración de plataforma' }),
    ).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Torneos' })).toBeInTheDocument()
  })

  it('muestra el apartado abierto, con su barra marcada', async () => {
    mocks.client = adminClient({ isAdmin: true, tournaments: demoTournaments })

    renderAdmin('/admin/torneos')

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Administración de plataforma' })).toBeInTheDocument()
    })

    // El titular y la bajada son del layout: no cambian al cambiar de apartado.
    expect(screen.getByRole('heading', { name: 'Torneos' })).toBeInTheDocument()
    expect(screen.getByText('Incluye borradores y privados')).toBeInTheDocument()
    // Los otros dos apartados no están montados: son páginas, no bloques de la misma página.
    expect(screen.queryByRole('heading', { name: 'Cuentas' })).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Auditoría' })).not.toBeInTheDocument()
    expect(screen.queryByText('Página no encontrada')).not.toBeInTheDocument()

    // La barra son links a direcciones reales, con el apartado actual en `aria-current`.
    const bar = sectionBar()
    expect(bar.getByRole('link', { name: 'Torneos' })).toHaveAttribute('href', '/admin/torneos')
    expect(bar.getByRole('link', { name: 'Cuentas' })).toHaveAttribute('href', '/admin/cuentas')
    expect(bar.getByRole('link', { name: 'Auditoría' })).toHaveAttribute('href', '/admin/auditoria')

    const current = screen
      .getByRole('navigation', { name: 'Apartados del panel' })
      .querySelectorAll('[aria-current="page"]')
    expect(current).toHaveLength(1)
    expect(current[0]).toHaveTextContent('Torneos')

    // ...y la administración sigue siendo un apartado más de la barra del área privada.
    const nav = screen.getByRole('navigation', { name: 'Secciones de tu cuenta' })
    const railCurrent = nav.querySelectorAll('[aria-current="page"]')
    expect(railCurrent).toHaveLength(1)
    expect(railCurrent[0]).toHaveTextContent('Administración')
  })

  it('entra a cada apartado desde la barra, sin consultar los datos de los otros', async () => {
    const client = adminClient({ isAdmin: true, tournaments: demoTournaments })
    mocks.client = client
    const user = userEvent.setup()

    const { router } = renderAdmin('/admin/torneos')

    // Abierto en Torneos: la auditoría no se pidió ni una vez, y las cuentas tampoco.
    await screen.findByRole('table', { name: /todos los torneos de la plataforma/i })
    expect(client.reads.map((read) => read.table)).not.toContain('admin_audit_log')
    expect(client.rpcCalls.map((call) => call.name)).not.toContain('list_platform_accounts')

    // Cuentas: la barra navega de verdad (la URL cambia) y recién ahí se piden las cuentas.
    await user.click(sectionBar().getByRole('link', { name: 'Cuentas' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin/cuentas'))
    await waitFor(() =>
      expect(client.rpcCalls.map((call) => call.name)).toContain('list_platform_accounts'),
    )
    expect(screen.getByRole('heading', { name: 'Cuentas' })).toBeInTheDocument()
    expect(client.reads.map((read) => read.table)).not.toContain('admin_audit_log')

    // Auditoría: último apartado, y el único que lee el registro.
    await user.click(sectionBar().getByRole('link', { name: 'Auditoría' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin/auditoria'))
    await waitFor(() =>
      expect(client.reads.map((read) => read.table)).toContain('admin_audit_log'),
    )
    expect(screen.getByRole('heading', { name: 'Auditoría' })).toBeInTheDocument()
  })

  it('abre la ficha de cada cuenta para editarla como la propia persona', async () => {
    mocks.client = createFakeSupabase({
      tables: {
        platform_admins: [{ profile_id: 'user-admin' }],
        profiles: [{ id: 'user-admin', display_name: 'Ana', locale: 'es' }],
        tournaments: [],
        admin_audit_log: [],
      },
      rpcs: {
        list_platform_accounts: {
          data: [
            {
              id: 'user-beto',
              display_name: 'Beto',
              email: 'beto@krono.test',
              email_confirmed_at: '2026-01-02T10:00:00Z',
              created_at: '2026-01-02T10:00:00Z',
              is_platform_admin: false,
              tournaments_owned: 0,
            },
          ],
        },
      },
    })

    renderAdmin('/admin/cuentas')

    const link = await screen.findByRole('link', { name: 'Beto' })
    expect(link).toHaveAttribute('href', '/panel/personas/user-beto')
  })

  it('abre cada torneo por su nombre, hacia el detalle del panel', async () => {
    mocks.client = adminClient({ isAdmin: true, tournaments: demoTournaments })

    renderAdmin('/admin/torneos')

    // Publicado y en borrador: el link no depende del estado del torneo.
    const published = await screen.findByRole('link', { name: 'Copa Primavera 2027' })
    const draft = screen.getByRole('link', { name: 'Copa de Otoño 2027' })

    expect(published).toHaveAttribute('href', '/panel/torneos/copa-primavera-2027')
    expect(draft).toHaveAttribute('href', '/panel/torneos/copa-de-otono-2027')

    // Un solo texto y un solo destino: el nombre no se repite al lado en texto plano ni hay una
    // columna «Abrir» que duplique el mismo link. Se mira dentro de la tabla: la barra del área
    // privada tiene sus propios enlaces.
    const table = screen.getByRole('table', {
      name: /todos los torneos de la plataforma/i,
    })
    expect(within(table).getAllByText('Copa de Otoño 2027')).toHaveLength(1)
    expect(within(table).getAllByRole('link')).toHaveLength(2)

    // Objetivo táctil: el nombre es el área de toque de 44 px, no una palabra de 18.
    expect(draft).toHaveClass('min-h-[44px]')

    // Es la fila de la tabla: el nombre sigue siendo el encabezado de fila.
    expect(draft.closest('th')).toHaveAttribute('scope', 'row')
  })

  it('ofrece Eliminar en todas las filas y Despublicar solo en las publicadas', async () => {
    mocks.client = adminClient({ isAdmin: true, tournaments: demoTournaments })

    renderAdmin('/admin/torneos')

    await screen.findByRole('table', { name: /todos los torneos de la plataforma/i })

    const published = tournamentRow('Copa Primavera 2027')
    expect(published.getByRole('button', { name: 'Despublicar' })).toBeInTheDocument()
    expect(published.getByRole('button', { name: 'Eliminar' })).toHaveAttribute(
      'data-tone',
      'danger',
    )

    // Un borrador no tiene nada que despublicar, pero sí algo que eliminar.
    const draft = tournamentRow('Copa de Otoño 2027')
    expect(draft.queryByRole('button', { name: 'Despublicar' })).not.toBeInTheDocument()
    expect(draft.getByRole('button', { name: 'Eliminar' })).toBeInTheDocument()
    // El chip de «Estado» ya dice «Borrador»: la celda no repite la frase que explicaba la ausencia.
    expect(draft.queryByText(/ya es borrador/i)).not.toBeInTheDocument()
  })

  it('elimina el torneo recién con el nombre escrito, y queda en la auditoría', async () => {
    const client = adminClient({ isAdmin: true, tournaments: demoTournaments })
    mocks.client = client
    const user = userEvent.setup()

    renderAdmin('/admin/torneos')

    await screen.findByRole('table', { name: /todos los torneos de la plataforma/i })
    await user.click(tournamentRow('Copa Primavera 2027').getByRole('button', { name: 'Eliminar' }))

    const nameField = screen.getByLabelText('Escribí el nombre del torneo para confirmar')
    // El foco entra al campo de la confirmación, no se queda en el botón de la fila.
    await waitFor(() => expect(nameField).toHaveFocus())

    const confirmButton = screen.getByRole('button', { name: 'Eliminar definitivamente' })
    expect(confirmButton).toBeDisabled()

    await user.type(nameField, 'Copa Primavera 2027')
    expect(confirmButton).toBeEnabled()
    await user.click(confirmButton)

    await waitFor(() =>
      expect(client.rpcCalls).toContainEqual({
        name: 'delete_tournament',
        args: { target_tournament_id: 'tournament-1' },
      }),
    )
    expect(
      await screen.findByText(/eliminamos el torneo copa primavera 2027/i),
    ).toBeInTheDocument()
    // La confirmación se cierra sola: no queda un panel ofreciendo borrar algo que ya no está.
    await waitFor(() =>
      expect(
        screen.queryByRole('button', { name: 'Eliminar definitivamente' }),
      ).not.toBeInTheDocument(),
    )
  })

  it('cancelar el borrado devuelve el foco al botón que lo abrió', async () => {
    mocks.client = adminClient({ isAdmin: true, tournaments: demoTournaments })
    const user = userEvent.setup()

    renderAdmin('/admin/torneos')

    await screen.findByRole('table', { name: /todos los torneos de la plataforma/i })
    const deleteButton = tournamentRow('Copa de Otoño 2027').getByRole('button', {
      name: 'Eliminar',
    })

    await user.click(deleteButton)
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))

    // No se borró nada: la confirmación se fue sin llamar a la base.
    expect(
      screen.queryByRole('button', { name: 'Eliminar definitivamente' }),
    ).not.toBeInTheDocument()
    await waitFor(() => expect(deleteButton).toHaveFocus())
  })

  it.each(['/admin', '/admin/torneos', '/admin/cuentas', '/admin/auditoria'])(
    'responde 404 en %s a una sesión que no es administradora',
    async (path) => {
      mocks.client = adminClient({ isAdmin: false })

      renderAdmin(path)

      await waitFor(() => {
        expect(screen.getByRole('heading', { name: /página no encontrada/i })).toBeInTheDocument()
      })
      expect(screen.queryByRole('heading', { name: 'Cuentas' })).not.toBeInTheDocument()
      expect(screen.queryByRole('navigation', { name: 'Apartados del panel' })).not.toBeInTheDocument()
      // El 404 no está montado en la barra: no hay navegación del área privada alrededor.
      expect(
        screen.queryByRole('navigation', { name: 'Secciones de tu cuenta' }),
      ).not.toBeInTheDocument()
    },
  )

  it('responde 404 sin sesión: la ruta no se anuncia a quien no entró', async () => {
    mocks.session = { status: 'anonymous' }
    mocks.client = adminClient({ isAdmin: false })

    renderAdmin('/admin/torneos')

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /página no encontrada/i })).toBeInTheDocument()
    })
  })
})
