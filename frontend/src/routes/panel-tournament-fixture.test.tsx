import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { PanelLayout } from '@/routes/panel'
import { PanelTournamentPage } from '@/routes/panel-tournament'
import type { MyTournament } from '@/features/panel/data'
import { createFakeSupabase, type FakeSupabase } from '@/test/fakeSupabase'
import { renderRoute } from '@/test/renderRoute'

/**
 * Fixture en el detalle: grupos, cuadro de playoff con siembras y el intercambio de equipos.
 * Solo quien administra puede mover; el resto ve el mismo cuadro sin acciones.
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
  { id: 'team-1', tournament_id: 't1', name: 'Tiburones', club: null, delegate_id: null, created_by: null, created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' },
  { id: 'team-2', tournament_id: 't1', name: 'Delfines', club: null, delegate_id: null, created_by: null, created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' },
  { id: 'team-3', tournament_id: 't1', name: 'Orcas', club: null, delegate_id: null, created_by: null, created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' },
  { id: 'team-4', tournament_id: 't1', name: 'Focas', club: null, delegate_id: null, created_by: null, created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' },
]

function match(overrides: Record<string, unknown>) {
  return {
    id: 'm1',
    tournament_id: 't1',
    phase: 'group',
    round: 1,
    slot: 1,
    group_name: 'A',
    home_team_id: null,
    away_team_id: null,
    home_label: null,
    away_label: null,
    home_source_match_id: null,
    away_source_match_id: null,
    home_score: null,
    away_score: null,
    scheduled_at: null,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    ...overrides,
  }
}

const groupMatches = [
  match({ id: 'm1', round: 1, slot: 1, group_name: 'A', home_team_id: 'team-1', away_team_id: 'team-2' }),
  match({ id: 'm2', round: 1, slot: 2, group_name: 'A', home_team_id: 'team-3', away_team_id: 'team-4' }),
  match({ id: 'm3', round: 2, slot: 1, group_name: 'A', home_team_id: 'team-1', away_team_id: 'team-3' }),
  match({ id: 'm4', round: 2, slot: 2, group_name: 'A', home_team_id: 'team-2', away_team_id: 'team-4' }),
]

const playoffMatches = [
  match({ id: 'p1', phase: 'playoff', round: 1, slot: 1, group_name: null, home_label: '1º Grupo A', away_label: '2º Grupo B' }),
  match({ id: 'p2', phase: 'playoff', round: 1, slot: 2, group_name: null, home_label: '1º Grupo B', away_label: '2º Grupo A' }),
  match({ id: 'p3', phase: 'playoff', round: 2, slot: 1, group_name: null, home_source_match_id: 'p1', away_source_match_id: 'p2' }),
]

function fixtureClient(role = 'owner', rpcs: Record<string, { data?: unknown; error?: unknown }> = {}): FakeSupabase {
  return createFakeSupabase({
    tables: {
      my_tournaments: [{ ...tournament, my_role: role }],
      teams,
      matches: [...groupMatches, ...playoffMatches],
      profiles: [{ id: 'user-ana', display_name: 'Ana' }],
    },
    rpcs: { swap_match_teams: { data: undefined }, ...rpcs },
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

describe('fixture del torneo', () => {
  beforeEach(() => {
    mocks.session = session
    mocks.client = fixtureClient()
  })

  afterEach(() => {
    cleanup()
    mocks.client = null
  })

  it('dibuja grupos con sus equipos y el cuadro con siembras', async () => {
    renderDetail()

    expect(await screen.findByText('Grupo A')).toBeInTheDocument()
    expect(screen.getAllByText('Tiburones').length).toBeGreaterThan(0)
    expect(screen.getByText('Playoff')).toBeInTheDocument()
    expect(screen.getByText('Semifinales')).toBeInTheDocument()
    expect(screen.getByText('Final')).toBeInTheDocument()
    // Las siembras se leen tal cual; los cruces derivados citan al partido del que salen.
    expect(screen.getAllByText('1º Grupo A').length).toBeGreaterThan(0)
    expect(screen.getAllByText(/Ganador Semifinal/).length).toBeGreaterThan(0)
  })

  it('el organizador mueve un equipo tocando dos casillas', async () => {
    const client = fixtureClient()
    mocks.client = client

    renderDetail()

    // El intercambio se busca dentro del fixture: la lista de equipos tiene sus propias acciones.
    const fixture = await screen.findByRole('region', { name: /fixture/i })
    const tiburones = within(fixture).getAllByRole('button', { name: 'Tiburones' })[0]!
    const orcas = within(fixture).getAllByRole('button', { name: 'Orcas' })[0]!

    await userEvent.click(tiburones)
    expect(tiburones).toHaveAttribute('aria-pressed', 'true')

    await userEvent.click(orcas)

    await waitFor(() => {
      expect(client.rpcCalls.some((call) => call.name === 'swap_match_teams')).toBe(true)
    })
    const call = client.rpcCalls.find((entry) => entry.name === 'swap_match_teams')
    expect(call?.args).toMatchObject({
      p_from_match: 'm1',
      p_from_side: 'home',
      p_to_match: 'm2',
      p_to_side: 'home',
    })
  })

  it('quien no administra ve el cuadro sin poder mover nada', async () => {
    mocks.client = fixtureClient('scorer')

    renderDetail()

    await screen.findByText('Grupo A')
    const fixture = screen.getByRole('region', { name: /fixture/i })
    expect(within(fixture).queryByRole('button', { name: 'Tiburones' })).not.toBeInTheDocument()
    expect(within(fixture).getAllByText('Tiburones').length).toBeGreaterThan(0)
  })

  it('el rechazo del servidor se explica sin código', async () => {
    mocks.client = fixtureClient('owner', {
      swap_match_teams: { error: { code: 'KR051', message: 'match_locked' } },
    })

    renderDetail()

    const fixture = await screen.findByRole('region', { name: /fixture/i })
    const tiburones = within(fixture).getAllByRole('button', { name: 'Tiburones' })[0]!
    const delfines = within(fixture).getAllByRole('button', { name: 'Delfines' })[0]!

    await userEvent.click(tiburones)
    await userEvent.click(delfines)

    expect(
      await screen.findByText('El partido ya tiene resultado: no se puede cambiar el cruce.'),
    ).toBeInTheDocument()
  })
})
