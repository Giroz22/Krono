import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { PanelLayout } from '@/routes/panel'
import { PanelTournamentPage } from '@/routes/panel-tournament'
import type { MyTournament } from '@/features/panel/data'
import { createFakeSupabase, type FakeSupabase } from '@/test/fakeSupabase'
import { renderRoute } from '@/test/renderRoute'

/**
 * Pestaña Deportistas y plantel dentro de Equipos: lista por equipo con gorro, alta y edición,
 * y el resumen de inscriptos que muestra cada equipo.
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
  registration_open: true,
  registration_closes_on: null,
  team_mode: 'delegate',
}

const teams = [
  { id: 'team-1', tournament_id: 't1', name: 'Tiburones', club: 'Club Náutico', delegate_id: null, created_by: null, created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' },
  { id: 'team-2', tournament_id: 't1', name: 'Delfines', club: null, delegate_id: null, created_by: null, created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' },
]

const players = [
  { id: 'p1', tournament_id: 't1', team_id: 'team-1', first_name: 'Ana', last_name: 'Gómez', cap_number: 7, is_captain: true, is_vice_captain: false, status: 'enabled', created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' },
  { id: 'p2', tournament_id: 't1', team_id: 'team-1', first_name: 'Carla', last_name: null, cap_number: 9, is_captain: false, is_vice_captain: true, status: 'suspended', created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' },
]

function playersClient(
  role = 'owner',
  rpcs: Record<string, { data?: unknown; error?: unknown }> = {},
): FakeSupabase {
  return createFakeSupabase({
    tables: {
      my_tournaments: [{ ...tournament, my_role: role }],
      teams,
      players,
      matches: [],
      profiles: [{ id: 'user-ana', display_name: 'Ana' }],
    },
    rpcs: {
      create_player: { data: players[0] },
      update_player: { data: players[0] },
      delete_player: { data: undefined },
      update_team: { data: teams[0] },
      ...rpcs,
    },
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

async function openPlayers() {
  await userEvent.click(await screen.findByRole('tab', { name: 'Deportistas' }))
  return screen
}

describe('deportistas del torneo', () => {
  beforeEach(() => {
    mocks.session = session
    mocks.client = playersClient()
  })

  afterEach(() => {
    cleanup()
    mocks.client = null
  })

  it('lista el plantel por equipo con gorro, capitanías y estado', async () => {
    renderDetail()

    const tab = await openPlayers()

    expect(await tab.findByText('Tiburones')).toBeInTheDocument()
    expect(tab.getByText('Ana Gómez')).toBeInTheDocument()
    expect(tab.getByText('Carla')).toBeInTheDocument()
    // El gorro de cada uno y las marcas de capitán y vicecapitán.
    expect(tab.getByText('7')).toBeInTheDocument()
    expect(tab.getByText('9')).toBeInTheDocument()
    expect(tab.getByText('C')).toBeInTheDocument()
    expect(tab.getByText('V')).toBeInTheDocument()
    expect(tab.getByText('Suspendido')).toBeInTheDocument()
    // El equipo sin gente lo dice el contador en dorado, sin una línea extra por equipo.
    expect(tab.getByText('Delfines')).toBeInTheDocument()
  })

  it('agrega un deportista con la RPC del plantel', async () => {
    const client = playersClient()
    mocks.client = client

    renderDetail()
    await openPlayers()

    await userEvent.click(await screen.findByRole('button', { name: 'Agregar deportista' }))
    await userEvent.type(screen.getByLabelText('Nombre'), 'Bruno')
    await userEvent.clear(screen.getByLabelText('Gorro'))
    await userEvent.type(screen.getByLabelText('Gorro'), '11')
    await userEvent.click(screen.getByRole('button', { name: 'Agregar' }))

    await waitFor(() => {
      expect(client.rpcCalls.some((call) => call.name === 'create_player')).toBe(true)
    })
    expect(client.rpcCalls.find((call) => call.name === 'create_player')?.args).toMatchObject({
      p_tournament_id: 't1',
      p_team_id: 'team-1',
      p_first_name: 'Bruno',
      p_cap_number: 11,
    })
  })

  it('el gorro repetido se explica sin mostrar el código', async () => {
    mocks.client = playersClient('owner', {
      create_player: { error: { code: 'KR062', message: 'cap_number_taken' } },
    })

    renderDetail()
    await openPlayers()

    await userEvent.click(await screen.findByRole('button', { name: 'Agregar deportista' }))
    await userEvent.type(screen.getByLabelText('Nombre'), 'Bruno')
    await userEvent.click(screen.getByRole('button', { name: 'Agregar' }))

    expect(
      await screen.findByText('Ese gorro ya lo usa otro jugador del equipo.'),
    ).toBeInTheDocument()
    expect(screen.queryByText(/KR062/)).not.toBeInTheDocument()
  })

  it('quien no administra ve el plantel sin acciones', async () => {
    mocks.client = playersClient('scorer')

    renderDetail()
    const tab = await openPlayers()

    await tab.findByText('Ana Gómez')
    expect(tab.queryByRole('button', { name: 'Agregar deportista' })).not.toBeInTheDocument()
    expect(tab.queryByRole('button', { name: 'Editar Ana' })).not.toBeInTheDocument()
  })

  it('el equipo muestra a sus inscriptos y se puede renombrar', async () => {
    const client = playersClient()
    mocks.client = client

    renderDetail()

    // En Equipos, cada fila trae el resumen del plantel.
    const teamsPanel = within(await screen.findByRole('tabpanel'))
    expect(await teamsPanel.findByText('#7 Ana · #9 Carla')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Editar Tiburones' }))
    const name = within(screen.getByLabelText('Equipo').closest('form') as HTMLElement)
    await userEvent.clear(screen.getByLabelText('Equipo'))
    await userEvent.type(screen.getByLabelText('Equipo'), 'Tiburones Azules')
    await userEvent.click(screen.getByRole('button', { name: 'Guardar equipo' }))

    await waitFor(() => {
      expect(client.rpcCalls.some((call) => call.name === 'update_team')).toBe(true)
    })
    expect(client.rpcCalls.find((call) => call.name === 'update_team')?.args).toMatchObject({
      p_team_id: 'team-1',
      p_name: 'Tiburones Azules',
    })
    void name
  })
})
