import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { PanelLayout } from '@/routes/panel'
import { PanelTournamentPage } from '@/routes/panel-tournament'
import type { MyTournament } from '@/features/panel/data'
import { createFakeSupabase, type FakeSupabase, type TableResponse } from '@/test/fakeSupabase'
import { renderRoute } from '@/test/renderRoute'

/**
 * Equipos dentro del detalle del torneo: lista, alta en el lugar y baja con confirmación.
 * Quien administra ve las acciones; el resto, solo la información.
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

const tournament: MyTournament = {
  id: 't1',
  slug: 'copa-primavera',
  name: 'Copa Primavera',
  category: 'mixed',
  format: 'groups_playoff',
  status: 'published',
  is_public: true,
  owner_id: 'user-ana',
  venue: null,
  starts_on: '2027-03-14',
  ends_on: '2027-03-15',
  squad_max: 12,
  lineup_max: 10,
  self_registration: true,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
  my_role: 'owner',
  published_at: null,
  registration_open: false,
  registration_closes_on: null,
  team_mode: 'organizer',
  period_minutes: 15,
  timeout_seconds: 60,
  intermission_minutes: 3,
    timeouts_per_period: 1,
    slot_buffer_minutes: 5,
    points_win: 3,
    points_draw: 1,
    points_loss: 0,
    standings_order: [
      'points',
      'goal_difference',
      'goals_for',
      'goals_against',
      'head_to_head',
      'draw',
    ],
}

function teamsClient(
  teams: TableResponse,
  rpcs: { create_team?: { data?: unknown; error?: unknown } } = {},
): FakeSupabase {
  return createFakeSupabase({
    tables: {
      my_tournaments: [tournament],
      teams,
      profiles: [{ id: 'user-ana', display_name: 'Ana' }],
    },
    rpcs,
  })
}

function renderDetail() {
  return renderRoute(
    {
      panelLayout: <PanelLayout />,
      panel: <p>mis torneos</p>,
      panelTournament: <PanelTournamentPage />,
    },
    '/panel/torneos/copa-primavera',
  )
}

const tigres = {
  id: 'team-1',
  tournament_id: 't1',
  name: 'Tiburones',
  club: 'Club Náutico',
  delegate_id: null,
  created_by: 'user-ana',
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
}

describe('equipos del torneo', () => {
  beforeEach(() => {
    mocks.session = session
    mocks.client = teamsClient([tigres])
  })

  afterEach(() => {
    cleanup()
    mocks.client = null
  })

  it('la fila muestra solo el nombre y el detalle se abre en una ventana', async () => {
    renderDetail()

    const row = await screen.findByRole('button', { name: 'Tiburones' })
    expect(screen.queryByText(/Club Náutico/)).not.toBeInTheDocument()

    await userEvent.click(row)

    const dialog = await screen.findByRole('dialog', { name: 'Tiburones' })
    expect(within(dialog).getByText('Club Náutico')).toBeInTheDocument()
    expect(within(dialog).getByText('Plantel')).toBeInTheDocument()
    expect(within(dialog).getByText('Editar equipo')).toBeInTheDocument()
    expect(within(dialog).getByText('Eliminar equipo')).toBeInTheDocument()
  })

  it('sin equipos lo dice sin inventar una tabla vacía', async () => {
    mocks.client = teamsClient([])

    renderDetail()

    expect(await screen.findByText('Todavía no hay equipos.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Agregar equipo' })).toBeInTheDocument()
  })

  it('agrega un equipo desde el detalle y lo llama por la RPC', async () => {
    const client = teamsClient([], {
      create_team: { data: { ...tigres, name: 'Orcas', club: null } },
    })
    mocks.client = client

    renderDetail()

    await userEvent.click(await screen.findByRole('button', { name: 'Agregar equipo' }))
    await userEvent.type(screen.getByLabelText('Equipo'), 'Orcas')
    await userEvent.click(screen.getByRole('button', { name: 'Agregar equipo' }))

    await waitFor(() => {
      expect(client.rpcCalls).toHaveLength(1)
    })
    expect(client.rpcCalls[0]).toMatchObject({
      name: 'create_team',
      args: { p_tournament_id: 't1', p_name: 'Orcas' },
    })
  })

  it('traduce el nombre repetido y marca el campo', async () => {
    mocks.client = teamsClient([tigres], {
      create_team: { error: { code: 'KR022', message: 'team_name_taken' } },
    })

    renderDetail()

    await userEvent.click(await screen.findByRole('button', { name: 'Agregar equipo' }))
    await userEvent.type(screen.getByLabelText('Equipo'), 'Tiburones')
    await userEvent.click(screen.getByRole('button', { name: 'Agregar equipo' }))

    expect(
      await screen.findByText('Ya hay un equipo con ese nombre en este torneo.'),
    ).toBeInTheDocument()
  })

  it('la baja del equipo se confirma dentro de su ventana', async () => {
    const client = teamsClient([tigres])
    mocks.client = client

    renderDetail()

    await userEvent.click(await screen.findByRole('button', { name: 'Tiburones' }))
    const dialog = await screen.findByRole('dialog', { name: 'Tiburones' })

    await userEvent.click(within(dialog).getByText('Eliminar equipo'))
    await userEvent.click(within(dialog).getByText('Confirmar baja'))

    await waitFor(() => {
      expect(client.rpcCalls.some((call) => call.name === 'delete_team')).toBe(true)
    })
  })

  it('quien no administra ve los equipos pero ninguna acción', async () => {
    mocks.client = createFakeSupabase({
      tables: {
        my_tournaments: [{ ...tournament, my_role: 'scorer' }],
        teams: [tigres],
        profiles: [{ id: 'user-ana', display_name: 'Ana' }],
      },
    })

    renderDetail()

    await screen.findByRole('button', { name: 'Tiburones' })
    const section = screen.getByRole('region', { name: /equipos/i })
    expect(within(section).queryByRole('button', { name: 'Agregar equipo' })).not.toBeInTheDocument()

    // Abre el detalle igual, pero sin acciones de administración.
    await userEvent.click(within(section).getByRole('button', { name: 'Tiburones' }))
    const dialog = await screen.findByRole('dialog', { name: 'Tiburones' })
    expect(within(dialog).queryByText('Editar equipo')).not.toBeInTheDocument()
    expect(within(dialog).queryByText('Eliminar equipo')).not.toBeInTheDocument()
  })
})
