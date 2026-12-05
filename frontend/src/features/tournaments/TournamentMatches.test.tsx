import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { TournamentMatches } from './TournamentMatches'
import { createFakeSupabase, type FakeSupabase } from '@/test/fakeSupabase'
import { renderRoute } from '@/test/renderRoute'

/**
 * Partidos del torneo: la tabla de la sección y el color de gorro de cada lado.
 *
 * El color es del partido —un lado viste blanco y el otro negro—, no del equipo. La tabla lo dice
 * sin reordenar nada y la mesa puede invertirlo antes de que arranque o después de que termine; el
 * público, solo mirarlo.
 */

const mocks = vi.hoisted(() => ({ client: null as unknown }))

vi.mock('@/lib/supabase', () => ({
  isSupabaseConfigured: true,
  getSupabase: () => mocks.client,
}))

const teams = [
  {
    id: 'team-1',
    tournament_id: 't1',
    name: 'Tiburones',
    delegate_id: null,
    photo_path: null,
    banner_path: null,
    created_by: null,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  },
  {
    id: 'team-2',
    tournament_id: 't1',
    name: 'Delfines',
    delegate_id: null,
    photo_path: null,
    banner_path: null,
    created_by: null,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  },
]

/** Una fila de `match_overview`: la vista que la tabla y el partido ya leen. */
function overview(overrides: Record<string, unknown> = {}) {
  return {
    id: 'm1',
    tournament_id: 't1',
    phase: 'group',
    round: 1,
    slot: 1,
    group_name: 'A',
    home_team_id: 'team-1',
    away_team_id: 'team-2',
    home_label: null,
    away_label: null,
    home_source_match_id: null,
    away_source_match_id: null,
    home_source_outcome: 'winner',
    away_source_outcome: 'winner',
    home_source_group_id: null,
    home_source_group_position: null,
    home_source_group_title: null,
    away_source_group_id: null,
    away_source_group_position: null,
    away_source_group_title: null,
    // `match_overview` cuenta goles, no los guarda: sin jugadas el marcador es 0 y no `null`.
    home_score: 0,
    away_score: 0,
    clock_state: 'idle',
    period: 1,
    elapsed_ms: 0,
    started_at: null,
    finished_at: null,
    scheduled_at: '2099-03-14T09:00:00',
    scheduled_at_utc: '2099-03-14T14:00:00+00:00',
    starts_soon_at: '2099-03-14T13:45:00+00:00',
    late_at: '2099-03-14T14:05:00+00:00',
    tournament_time_zone: 'America/Argentina/Buenos_Aires',
    court_id: null,
    court_name: null,
    custom_number: null,
    custom_group_id: null,
    custom_group_title: null,
    title: null,
    white_side: 'home',
    ...overrides,
  }
}

function pageClient(
  rows: Record<string, unknown>[],
  rpcs: Record<string, { data?: unknown; error?: unknown }> = {},
): FakeSupabase {
  return createFakeSupabase({
    tables: {
      match_overview: rows,
      teams,
    },
    rpcs: { set_match_white_side: { data: {} }, ...rpcs },
  })
}

function renderTable(canManage = false, scope: 'panel' | 'public' = 'panel') {
  const table = (
    <TournamentMatches
      tournamentId="t1"
      slug="copa-primavera"
      scope={scope}
      canManage={canManage}
    />
  )
  return scope === 'panel'
    ? renderRoute({ panelMatch: table }, '/panel/torneos/copa-primavera/partidos/m1')
    : renderRoute({ publicMatch: table }, '/torneos/copa-primavera/partidos/m1')
}

/** El único interruptor de la fila: su nombre accesible dice qué va a pasar al tocarlo. */
const switchLabel = 'Cambiar gorros: Tiburones pasa a negros y Delfines a blancos'

describe('partidos: color de gorro', () => {
  beforeEach(() => {
    mocks.client = pageClient([overview()])
  })

  afterEach(() => {
    cleanup()
    mocks.client = null
  })

  it('cada lado muestra su color con nombre accesible', async () => {
    renderTable()

    // Dos círculos por partido: uno blanco y uno negro, cada uno con su nombre. Nunca solo color.
    expect(await screen.findByRole('img', { name: 'Gorros blancos' })).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Gorros negros' })).toBeInTheDocument()
    // El orden del marcador no cambia por el color: el local sigue primero.
    expect(screen.getByRole('rowheader')).toHaveTextContent('Tiburones — Delfines')
  })

  it('el organizador invierte los gorros y la tabla vuelve a leer', async () => {
    const client = pageClient([overview()])
    mocks.client = client

    renderTable(true)

    const before = client.reads.filter((read) => read.table === 'match_overview').length
    await userEvent.click(await screen.findByRole('button', { name: switchLabel }))

    await waitFor(() => {
      expect(client.rpcCalls.some((call) => call.name === 'set_match_white_side')).toBe(true)
    })
    // El lado que se manda es el contrario al que viste blanco: la pantalla no reasigna sola.
    expect(client.rpcCalls.find((call) => call.name === 'set_match_white_side')?.args).toEqual({
      p_match_id: 'm1',
      p_white_side: 'away',
    })
    await waitFor(() => {
      expect(client.reads.filter((read) => read.table === 'match_overview').length).toBeGreaterThan(
        before,
      )
    })
    expect(await screen.findByText('Gorros cambiados.')).toBeInTheDocument()
  })

  it('un partido en juego no ofrece el intercambio', async () => {
    mocks.client = pageClient([
      overview({ id: 'm1', clock_state: 'running', home_score: 1, away_score: 0 }),
    ])

    renderTable(true)

    expect(await screen.findByRole('img', { name: 'Gorros blancos' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: switchLabel })).not.toBeInTheDocument()
    // Sin botón no hay columna de acciones: lo que no se puede hacer no se dibuja.
    expect(screen.queryByRole('columnheader', { name: 'Gorros' })).not.toBeInTheDocument()
  })

  it('un partido terminado también se corrige', async () => {
    const client = pageClient([
      overview({ id: 'm1', clock_state: 'finished', home_score: 2, away_score: 1 }),
    ])
    mocks.client = client

    renderTable(true)

    await userEvent.click(await screen.findByRole('button', { name: switchLabel }))

    await waitFor(() => {
      expect(client.rpcCalls.some((call) => call.name === 'set_match_white_side')).toBe(true)
    })
    expect(client.rpcCalls.find((call) => call.name === 'set_match_white_side')?.args).toEqual({
      p_match_id: 'm1',
      p_white_side: 'away',
    })
  })

  it('el público ve el color y ninguna acción', async () => {
    renderTable(false, 'public')

    expect(await screen.findByRole('img', { name: 'Gorros blancos' })).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Gorros negros' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: switchLabel })).not.toBeInTheDocument()
    expect(screen.queryByRole('columnheader', { name: 'Gorros' })).not.toBeInTheDocument()
  })

  it('el rechazo del servidor se explica sin código', async () => {
    mocks.client = pageClient([overview()], {
      set_match_white_side: { error: { code: 'KR051', message: 'match_locked' } },
    })

    renderTable(true)

    await userEvent.click(await screen.findByRole('button', { name: switchLabel }))

    expect(
      await screen.findByText(
        'El partido está en juego: los gorros se cambian antes de arrancar o después de terminar.',
      ),
    ).toBeInTheDocument()
    expect(screen.queryByText(/KR051/)).not.toBeInTheDocument()
  })
})
