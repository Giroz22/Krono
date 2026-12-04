import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { PublicTournamentPage } from '@/routes/public-tournament'
import { createFakeSupabase, type FakeSupabase } from '@/test/fakeSupabase'
import { renderRoute } from '@/test/renderRoute'

/**
 * Ficha pública del torneo: todo lo que ve la mesa, sin un solo control.
 *
 * Lo que se afirma es el contrato de la pantalla: las seis secciones existen, la franja *En vivo*
 * aparece solo cuando hay un partido en juego y no hay ninguna acción de edición al alcance de
 * quien entra sin sesión.
 */

const mocks = vi.hoisted(() => ({
  client: null as unknown,
  session: { status: 'anonymous' } as {
    status: string
    user?: { id: string }
  },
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

const tournament = {
  id: 't1',
  slug: 'copa-primavera',
  name: 'Copa Primavera',
  category: 'mixed',
  format: 'groups_playoff',
  status: 'published',
  is_public: true,
  owner_id: 'user-ana',
  venue: 'Pileta del Club',
  starts_on: '2027-03-14',
  ends_on: '2027-03-15',
  squad_max: 12,
  lineup_max: 10,
  period_minutes: 15,
  timeout_seconds: 60,
  intermission_minutes: 3,
  standings_order: ['points', 'goal_difference'],
  points_win: 3,
  points_draw: 1,
  points_loss: 0,
  created_at: '2027-01-01T00:00:00Z',
  updated_at: '2027-01-01T00:00:00Z',
}

const teams = [
  { id: 'team-1', tournament_id: 't1', name: 'Barracudas', delegate_id: null },
  { id: 'team-2', tournament_id: 't1', name: 'Sirenas', delegate_id: null },
]

function runningMatch() {
  return {
    id: 'match-1',
    tournament_id: 't1',
    clock_state: 'running',
    home_team_id: 'team-1',
    away_team_id: 'team-2',
    home_label: null,
    away_label: null,
    home_source_match_id: null,
    away_source_match_id: null,
    home_score: 2,
    away_score: 1,
    elapsed_ms: 125_000,
    period: 1,
    scheduled_at: '2027-03-14T09:00:00',
    started_at: '2027-03-14T09:00:00',
    finished_at: null,
    court_id: null,
    court_name: 'Piscina 1',
    group_name: 'A',
    phase: 'group',
    round: 1,
    slot: 1,
  }
}

function pageClient(matchOverview: Record<string, unknown>[]): FakeSupabase {
  return createFakeSupabase({
    tables: {
      tournaments: [tournament],
      // El rol que expone el panel: la ficha pública lo consulta solo con sesión.
      my_tournaments: [{ ...tournament, my_role: 'platform_admin' }],
      teams,
      players: [],
      matches: [],
      match_overview: matchOverview,
      standings: [],
      tournament_courts: [
        { id: 'c1', tournament_id: 't1', name: 'Piscina 1', position: 1, is_active: true },
      ],
      tournament_days: [
        {
          id: 'd1',
          tournament_id: 't1',
          day: '2027-03-14',
          starts_at: '09:00:00',
          ends_at: '18:00:00',
        },
      ],
      player_tournament_stats: [],
      team_tournament_stats: [],
      offenses: [],
      match_events: [],
      match_clock: [],
    },
  })
}

function renderPage(matchOverview: Record<string, unknown>[] = []) {
  mocks.client = pageClient(matchOverview)
  return renderRoute({ publicTournament: <PublicTournamentPage /> }, '/torneos/copa-primavera')
}

describe('ficha pública del torneo', () => {
  beforeEach(() => {
    mocks.session = { status: 'anonymous' }
  })

  afterEach(() => {
    cleanup()
    mocks.client = null
  })

  it('quien administra el torneo tiene el enlace Ajustar al panel', async () => {
    mocks.session = { status: 'authenticated', user: { id: 'user-ana' } }
    renderPage()

    const link = await screen.findByRole('link', { name: 'Ajustar' })
    expect(link).toHaveAttribute('href', '/panel/torneos/copa-primavera')
  })

  it('ofrece todas las secciones del torneo y ningún control de edición', async () => {
    renderPage()

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Copa Primavera' })).toBeInTheDocument()
    })

    const tabs = screen.getAllByRole('tab').map((tab) => tab.textContent)
    expect(tabs).toEqual([
      'Partidos',
      'Equipos',
      'Deportistas',
      'Estadísticas',
      'Fixture',
      'Posiciones',
    ])

    expect(screen.queryByRole('button', { name: /agregar|editar|eliminar|borrar|guardar/i })).toBeNull()
    // Canchas y días del torneo, con la fecha leída como fecha y no como «sin programar».
    await waitFor(() => {
      expect(screen.getByText(/Cancha: Piscina 1/)).toBeInTheDocument()
      expect(screen.getByText(/Días: 14 mar/)).toBeInTheDocument()
    })
  })

  it('la franja en vivo aparece solo cuando hay un partido corriendo', async () => {
    renderPage([runningMatch()])

    await waitFor(() => {
      expect(screen.getByLabelText('En vivo')).toBeInTheDocument()
    })
    const live = screen.getByLabelText('En vivo')
    expect(within(live).getByText(/Barracudas/)).toBeInTheDocument()
    expect(within(live).getByText(/2 — 1/)).toBeInTheDocument()

    cleanup()

    renderPage([])
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Copa Primavera' })).toBeInTheDocument()
    })
    expect(screen.queryByLabelText('En vivo')).toBeNull()
  })

  it('los equipos se leen sin alta ni baja', async () => {
    renderPage()

    const user = userEvent.setup()
    await user.click(await screen.findByRole('tab', { name: 'Equipos' }))

    expect(await screen.findByText('Barracudas')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Agregar equipo/i })).toBeNull()
  })
})
