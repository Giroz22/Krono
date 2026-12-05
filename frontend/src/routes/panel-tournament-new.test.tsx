import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { PanelLayout } from '@/routes/panel'
import { PanelTournamentPage } from '@/routes/panel-tournament'
import { PanelTournamentNewPage } from '@/routes/panel-tournament-new'
import { createFakeSupabase, type FakeSupabase } from '@/test/fakeSupabase'
import { renderRoute } from '@/test/renderRoute'

/**
 * Alta de un torneo dentro del área privada: qué valida el formulario antes de enviar, cómo se
 * traducen los errores de la RPC, y qué pasa cuando el servidor acepta (invalidación del panel,
 * confirmación y navegación al detalle del torneo nuevo).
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

const created = {
  id: 't1',
  slug: 'copa-primavera',
  name: 'Copa Primavera',
  category: 'mixed',
  format: 'round_robin',
  status: 'draft',
  is_public: false,
  owner_id: 'user-ana',
  venue: null,
  starts_on: null,
  ends_on: null,
  squad_max: 12,
  lineup_max: 10,
  self_registration: false,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
  my_role: 'owner',
}

function formClient(options: { rpc?: { data?: unknown; error?: unknown } } = {}): FakeSupabase {
  return createFakeSupabase({
    tables: {
      my_tournaments: [created],
      profiles: [{ id: 'user-ana', display_name: 'Ana', locale: 'es' }],
      platform_admins: [],
    },
    rpcs: { create_tournament: options.rpc ?? { data: created } },
  })
}

async function renderForm() {
  const result = renderRoute(
    {
      panelLayout: <PanelLayout />,
      panel: <p>mis torneos</p>,
      panelTournamentNew: <PanelTournamentNewPage />,
      panelTournament: <PanelTournamentPage />,
      home: <p>portada</p>,
    },
    '/panel/torneos/nuevo',
  )
  await screen.findByRole('heading', { name: 'Nuevo torneo' })
  return result
}

function field(label: string): HTMLElement {
  return screen.getByLabelText(label)
}

async function fillRequired(user: ReturnType<typeof userEvent.setup>, name = 'Copa Primavera') {
  await user.type(field('Nombre del torneo'), name)
  await user.selectOptions(field('Categoría'), 'mixed')
  await user.selectOptions(field('Formato'), 'round_robin')
}

describe('/panel/torneos/nuevo', () => {
  beforeEach(() => {
    mocks.session = session
  })

  afterEach(() => {
    cleanup()
    mocks.client = null
  })

  it('se presenta como una pantalla de una sola tarea', async () => {
    mocks.client = formClient()

    await renderForm()

    expect(screen.getByRole('heading', { name: 'Nuevo torneo' })).toBeInTheDocument()
    // La vuelta es un icono solo: el nombre accesible es «Volver», no el texto del destino.
    expect(within(screen.getByRole('main')).getByRole('link', { name: 'Volver' })).toHaveAttribute(
      'href',
      '/panel',
    )
    expect(field('Nombre del torneo')).toBeInTheDocument()
    expect(field('Fecha de inicio')).toBeInTheDocument()
    expect(field('Fecha de fin')).toBeInTheDocument()
    expect(field('Sede')).toBeInTheDocument()
    // El estado y el dueño no se piden: los pone el servidor.
    expect(screen.queryByLabelText(/estado/i)).not.toBeInTheDocument()
    expect(screen.queryByLabelText(/organizador|dueño/i)).not.toBeInTheDocument()
  })

  it('con el formulario vacío marca cada campo y enfoca el primero', async () => {
    const user = userEvent.setup()
    mocks.client = formClient()

    await renderForm()
    await user.click(screen.getByRole('button', { name: 'Crear torneo' }))

    expect(screen.getByText('El nombre es obligatorio.')).toBeInTheDocument()
    expect(screen.getByText('Elegí una categoría.')).toBeInTheDocument()
    expect(screen.getByText('Elegí un formato.')).toBeInTheDocument()
    // Las fechas y la sede son opcionales: un borrador puede nacer sin ellas.
    expect(screen.queryByText(/fecha de fin no puede ser anterior/i)).not.toBeInTheDocument()

    expect(field('Nombre del torneo')).toHaveFocus()
    expect(field('Nombre del torneo')).toHaveAttribute('aria-invalid', 'true')
    expect(field('Nombre del torneo')).toHaveAccessibleDescription('El nombre es obligatorio.')
  })

  it('no deja enviar un nombre demasiado corto ni un fin anterior al inicio', async () => {
    const user = userEvent.setup()
    const client = formClient()
    mocks.client = client

    await renderForm()

    await user.type(field('Nombre del torneo'), 'ab')
    await user.selectOptions(field('Categoría'), 'mixed')
    await user.selectOptions(field('Formato'), 'round_robin')
    fireEvent.change(field('Fecha de inicio'), { target: { value: '2026-03-15' } })
    fireEvent.change(field('Fecha de fin'), { target: { value: '2026-03-14' } })

    await user.click(screen.getByRole('button', { name: 'Crear torneo' }))

    expect(screen.getByText('El nombre necesita al menos 3 caracteres.')).toBeInTheDocument()
    expect(
      screen.getByText('La fecha de fin no puede ser anterior a la fecha de inicio.'),
    ).toBeInTheDocument()
    // Las dos fechas son un solo dato: las dos quedan marcadas y el foco va a la primera.
    expect(field('Fecha de inicio')).toHaveAttribute('aria-invalid', 'true')
    expect(field('Fecha de fin')).toHaveAttribute('aria-invalid', 'true')
    expect(field('Nombre del torneo')).toHaveFocus()

    // Nada viajó al servidor.
    expect(client.rpcCalls).toHaveLength(0)
  })

  it('la sede acepta 120 caracteres y rechaza 121', async () => {
    const user = userEvent.setup()
    const client = formClient()
    mocks.client = client

    await renderForm()
    await fillRequired(user)
    fireEvent.change(field('Sede'), { target: { value: 'a'.repeat(121) } })

    await user.click(screen.getByRole('button', { name: 'Crear torneo' }))

    expect(screen.getByText('La sede admite hasta 120 caracteres.')).toBeInTheDocument()
    expect(field('Sede')).toHaveFocus()
    expect(client.rpcCalls).toHaveLength(0)
  })

  it('un rechazo del servidor por el nombre se marca en el nombre, sin código crudo', async () => {
    const user = userEvent.setup()
    mocks.client = formClient({
      rpc: { error: { code: 'KR009', message: 'tournament_name_invalid' } },
    })

    await renderForm()
    await fillRequired(user)
    await user.click(screen.getByRole('button', { name: 'Crear torneo' }))

    await waitFor(() => {
      expect(screen.getByText('El nombre necesita entre 3 y 120 caracteres.')).toBeInTheDocument()
    })
    expect(field('Nombre del torneo')).toHaveAttribute('aria-invalid', 'true')
    await waitFor(() => expect(field('Nombre del torneo')).toHaveFocus())
    expect(screen.queryByText(/KR009|tournament_name_invalid/)).not.toBeInTheDocument()
  })

  it('una sesión vencida se anuncia en el envío y el aviso recibe el foco', async () => {
    const user = userEvent.setup()
    mocks.client = formClient({
      rpc: { error: { code: 'KR012', message: 'not_authenticated' } },
    })

    await renderForm()
    await fillRequired(user)
    await user.click(screen.getByRole('button', { name: 'Crear torneo' }))

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Tu sesión no está activa. Volvé a entrar y probá de nuevo.')
    expect(alert).not.toHaveTextContent('KR012')
    await waitFor(() => expect(alert).toHaveFocus())
  })

  it('un corte de red no se disfraza de error de datos', async () => {
    const user = userEvent.setup()
    mocks.client = formClient({ rpc: { error: { message: 'Failed to fetch' } } })

    await renderForm()
    await fillRequired(user)
    await user.click(screen.getByRole('button', { name: 'Crear torneo' }))

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/conexión/i)
    })
  })

  it('al crear invalida el panel, confirma y navega al detalle del torneo nuevo', async () => {
    const user = userEvent.setup()
    const client = formClient()
    mocks.client = client

    const { queryClient } = await renderForm()
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')

    await fillRequired(user)
    await user.type(field('Sede'), '  Pileta del Club  ')
    await user.click(screen.getByRole('button', { name: 'Crear torneo' }))

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Copa Primavera' })).toBeInTheDocument()
    })

    // El panel se invalida antes de navegar: el torneo nuevo aparece en la lista al volver.
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['panel', 'my-tournaments', 'user-ana'] })

    // El cliente manda solo lo que la persona completó: dueño y estado los pone el servidor.
    expect(client.rpcCalls).toHaveLength(1)
    const [call] = client.rpcCalls
    expect(call?.name).toBe('create_tournament')
    expect(call?.args).toEqual({
      p_name: 'Copa Primavera',
      p_category: 'mixed',
      p_format: 'round_robin',
      p_venue: 'Pileta del Club',
      // El huso de la sede lo propone el navegador: sin él, la hora del calendario no sería un
      // instante y el partido nunca sabría si está por empezar.
      p_time_zone: expect.any(String),
    })
    expect(Object.keys(call?.args ?? {})).not.toContain('p_owner_id')
    expect(Object.keys(call?.args ?? {})).not.toContain('p_status')

    // La confirmación vive en la pantalla de destino, no en un formulario que se desmonta.
    expect(screen.getByText('Creamos el torneo.')).toBeInTheDocument()
    // Y el foco entra en el nombre: la SPA no anuncia sola el cambio de pantalla.
    expect(screen.getByRole('heading', { name: 'Copa Primavera' })).toHaveFocus()
  })

  it('cancelar vuelve a mis torneos sin crear nada', async () => {
    const user = userEvent.setup()
    const client = formClient()
    mocks.client = client

    await renderForm()
    await user.type(field('Nombre del torneo'), 'Copa Primavera')
    await user.click(screen.getByRole('link', { name: 'Cancelar' }))

    await waitFor(() => {
      expect(screen.getByText('mis torneos')).toBeInTheDocument()
    })
    expect(client.rpcCalls).toHaveLength(0)
  })

  it('mientras crea, el botón queda ocupado y no se puede enviar dos veces', async () => {
    const user = userEvent.setup()
    const client = formClient()
    let resolve: (value: { data: unknown; error: unknown }) => void = () => {}
    const deferred = new Promise<{ data: unknown; error: unknown }>((done) => {
      resolve = done
    })
    ;(client as unknown as { rpc: unknown }).rpc = (name: string, args?: unknown) => {
      client.rpcCalls.push({ name, args })
      return deferred
    }
    mocks.client = client

    await renderForm()
    await fillRequired(user)
    await user.click(screen.getByRole('button', { name: 'Crear torneo' }))

    const pendingButton = await screen.findByRole('button', { name: 'Creando…' })
    expect(pendingButton).toBeDisabled()
    expect(pendingButton).toHaveAttribute('aria-busy', 'true')
    // Un segundo envío no duplica el alta.
    await user.click(pendingButton)
    expect(client.rpcCalls).toHaveLength(1)

    resolve({ data: created, error: null })
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Copa Primavera' })).toBeInTheDocument()
    })
  })

  it('el detalle del torneo recién creado se muestra dentro de la misma navegación', async () => {
    const user = userEvent.setup()
    mocks.client = formClient()

    await renderForm()
    await fillRequired(user)
    await user.click(screen.getByRole('button', { name: 'Crear torneo' }))

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Copa Primavera' })).toBeInTheDocument()
    })

    const nav = screen.getByRole('navigation', { name: 'Secciones de tu cuenta' })
    expect(within(nav).getByRole('link', { name: 'Torneos' })).toHaveAttribute(
      'aria-current',
      'page',
    )
  })
})
