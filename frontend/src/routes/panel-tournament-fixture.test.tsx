import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { PanelLayout } from '@/routes/panel'
import { PanelTournamentPage } from '@/routes/panel-tournament'
import type { MyTournament } from '@/features/panel/data'
import { createFakeSupabase, type FakeSupabase, type TableResponse } from '@/test/fakeSupabase'
import { renderRoute } from '@/test/renderRoute'

/**
 * Fixture en el detalle: grupos, cuadro de playoff con siembras y el intercambio de equipos.
 * Solo quien administra puede mover; el resto ve el mismo cuadro sin acciones. El formato
 * personalizado suma el alta, la edición y el borrado de cruces desde el propio mapa.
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
  banner_path: null,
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

const teams = [
  { id: 'team-1', tournament_id: 't1', name: 'Tiburones', delegate_id: null, created_by: null, created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' },
  { id: 'team-2', tournament_id: 't1', name: 'Delfines', delegate_id: null, created_by: null, created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' },
  { id: 'team-3', tournament_id: 't1', name: 'Orcas', delegate_id: null, created_by: null, created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' },
  { id: 'team-4', tournament_id: 't1', name: 'Focas', delegate_id: null, created_by: null, created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' },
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
    position_x: 40,
    position_y: 40,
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

/** Cambia a la pestaña Fixture: el mapa vive dentro del detalle, no en una ventana. */
async function openMap() {
  await userEvent.click(await screen.findByRole('tab', { name: 'Fixture' }))
  return screen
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

  it('el mapa muestra el flujo completo: grupos y después el cuadro', async () => {
    renderDetail()

    const map = await openMap()

    // Los grupos son una tarjeta con su lista de partidos; el playoff, nodos por ronda.
    expect(map.getByText('Grupo A')).toBeInTheDocument()
    expect(map.getAllByText('Tiburones').length).toBeGreaterThan(0)
    expect(map.getAllByText('Playoff · Ronda 1').length).toBeGreaterThan(0)
    expect(map.getAllByText('Playoff · Ronda 2').length).toBeGreaterThan(0)
    // Las siembras se leen tal cual; los cruces derivados citan al partido del que salen.
    expect(map.getAllByText('1º Grupo A').length).toBeGreaterThan(0)
    expect(map.getAllByText(/Ganador Semifinal/).length).toBeGreaterThan(0)
  })

  it('las pestañas cambian la vista sin salir del torneo', async () => {
    renderDetail()

    // Arranca en Partidos; el mapa se abre desde su pestaña.
    expect(await screen.findByRole('tab', { name: 'Partidos' })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    expect(screen.queryByText('Playoff · Ronda 1')).not.toBeInTheDocument()

    await openMap()

    expect(screen.getByRole('tab', { name: 'Fixture' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getAllByText('Playoff · Ronda 1').length).toBeGreaterThan(0)
  })

  it('el organizador mueve un equipo tocando dos casillas', async () => {
    const client = fixtureClient()
    mocks.client = client

    renderDetail()

    // El intercambio vive en el mapa: la lista de equipos tiene sus propias acciones.
    const map = await openMap()
    const tiburones = map.getAllByRole('button', { name: 'Tiburones' })[0]!
    const orcas = map.getAllByRole('button', { name: 'Orcas' })[0]!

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

    const map = await openMap()
    expect(map.queryByRole('button', { name: 'Tiburones' })).not.toBeInTheDocument()
    expect(map.getAllByText('Tiburones').length).toBeGreaterThan(0)
  })

  it('el rechazo del servidor se explica sin código', async () => {
    mocks.client = fixtureClient('owner', {
      swap_match_teams: { error: { code: 'KR051', message: 'match_locked' } },
    })

    renderDetail()

    const map = await openMap()
    const tiburones = map.getAllByRole('button', { name: 'Tiburones' })[0]!
    const delfines = map.getAllByRole('button', { name: 'Delfines' })[0]!

    await userEvent.click(tiburones)
    await userEvent.click(delfines)

    expect(
      await screen.findByText('El partido ya tiene resultado: no se puede cambiar el cruce.'),
    ).toBeInTheDocument()
  })
})

/**
 * Cuadro personalizado: los cruces no los dibuja un algoritmo, los ubica quien organiza. El mapa
 * es el editor, así que el alta, la corrección y la baja se prueban desde el lienzo.
 */
describe('fixture personalizado', () => {
  const customTournament: MyTournament = { ...tournament, format: 'custom' }

  const courts = [
    {
      id: 'court-1',
      tournament_id: 't1',
      name: 'Piscina 1',
      position: 1,
      is_active: true,
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
    },
    {
      id: 'court-2',
      tournament_id: 't1',
      name: 'Piscina 2',
      position: 2,
      is_active: false,
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
    },
  ]

  // Un cruce con nombre, cancha y hora; otro sin nada de eso: el nodo dice «Sin programar».
  const customMatches = [
    match({
      id: 'c1',
      phase: 'custom',
      round: 1,
      slot: 1,
      group_name: null,
      home_team_id: 'team-1',
      away_team_id: 'team-2',
      title: 'Cruce de ida',
      court_id: 'court-1',
      scheduled_at: '2027-03-14T09:00:00',
      position_x: 520,
      position_y: 40,
    }),
    match({
      id: 'c2',
      phase: 'custom',
      round: 2,
      slot: 1,
      group_name: null,
      home_team_id: 'team-3',
      away_team_id: 'team-4',
      title: null,
      court_id: null,
      scheduled_at: null,
      position_x: 520,
      position_y: 200,
    }),
  ]

  function customClient(
    role = 'owner',
    rpcs: Record<string, { data?: unknown; error?: unknown }> = {},
    matches_: TableResponse = customMatches,
  ): FakeSupabase {
    return createFakeSupabase({
      tables: {
        my_tournaments: [{ ...customTournament, my_role: role }],
        teams,
        matches: matches_,
        tournament_courts: courts,
        profiles: [{ id: 'user-ana', display_name: 'Ana' }],
      },
      rpcs: {
        swap_match_teams: { data: undefined },
        create_custom_match: { data: 'match-nuevo' },
        update_custom_match: { data: undefined },
        delete_custom_match: { data: undefined },
        ...rpcs,
      },
    })
  }

  beforeEach(() => {
    mocks.session = session
    mocks.client = customClient()
  })

  afterEach(() => {
    cleanup()
    mocks.client = null
  })

  it('el nodo muestra el nombre del cruce y cuándo y dónde se juega', async () => {
    renderDetail()

    const map = await openMap()

    expect(map.getByText('Cruce de ida')).toBeInTheDocument()
    // La hora es la de la sede, sin corrimiento de huso, y la cancha va al lado.
    expect(map.getByText('09:00')).toBeInTheDocument()
    expect(map.getByText('Piscina 1')).toBeInTheDocument()
    // Sin nombre el nodo se llama por su fecha; sin horario lo dice en palabras.
    expect(map.getByText('Fecha 2')).toBeInTheDocument()
    expect(map.getByText('Sin programar')).toBeInTheDocument()
  })

  it('el organizador agrega un cruce y el servidor recibe lo que se escribió', async () => {
    const client = customClient()
    mocks.client = client

    renderDetail()

    const map = await openMap()
    await userEvent.click(map.getByRole('button', { name: 'Agregar partido' }))

    const dialog = await screen.findByRole('dialog', { name: 'Agregar partido' })
    // La fecha propuesta es la última que se usó: se sigue numerando el cuadro.
    expect(within(dialog).getByLabelText('Fecha')).toHaveValue(2)

    await userEvent.selectOptions(within(dialog).getByLabelText('Local'), 'team-3')
    await userEvent.selectOptions(within(dialog).getByLabelText('Visitante'), 'team-4')
    fireEvent.change(within(dialog).getByLabelText('Fecha'), { target: { value: '3' } })
    await userEvent.type(within(dialog).getByLabelText('Nombre'), 'Revancha')
    await userEvent.selectOptions(within(dialog).getByLabelText('Cancha'), 'court-1')
    fireEvent.change(within(dialog).getByLabelText('Día y hora'), {
      target: { value: '2027-03-15T10:30' },
    })

    await userEvent.click(within(dialog).getByRole('button', { name: 'Guardar' }))

    await waitFor(() => {
      expect(client.rpcCalls.some((call) => call.name === 'create_custom_match')).toBe(true)
    })
    expect(
      client.rpcCalls.find((call) => call.name === 'create_custom_match')?.args,
    ).toMatchObject({
      p_tournament_id: 't1',
      p_round: 3,
      p_home_team_id: 'team-3',
      p_away_team_id: 'team-4',
      p_title: 'Revancha',
      p_court_id: 'court-1',
      p_scheduled_at: '2027-03-15T10:30',
    })
    // El alta se cierra y el aviso cuenta qué pasó.
    expect(await screen.findByText('Cruce agregado.')).toBeInTheDocument()
  })

  it('la cancha inactiva no se ofrece', async () => {
    renderDetail()

    const map = await openMap()
    await userEvent.click(map.getByRole('button', { name: 'Agregar partido' }))

    const dialog = await screen.findByRole('dialog', { name: 'Agregar partido' })
    const court = within(dialog).getByLabelText('Cancha') as HTMLSelectElement
    const names = Array.from(court.options).map((option) => option.textContent)
    expect(names).toContain('Piscina 1')
    expect(names).not.toContain('Piscina 2')
  })

  it('editar el cruce guarda sobre el mismo partido', async () => {
    const client = customClient()
    mocks.client = client

    renderDetail()

    const map = await openMap()
    await userEvent.click(map.getByRole('button', { name: 'Editar Cruce de ida' }))

    const dialog = await screen.findByRole('dialog', { name: 'Editar partido' })
    // El cruce se abre con lo que ya tiene: cambiar un dato no reescribe los demás.
    expect(within(dialog).getByLabelText('Local')).toHaveValue('team-1')
    expect(within(dialog).getByLabelText('Nombre')).toHaveValue('Cruce de ida')

    await userEvent.selectOptions(within(dialog).getByLabelText('Local'), 'team-3')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Guardar' }))

    await waitFor(() => {
      expect(client.rpcCalls.some((call) => call.name === 'update_custom_match')).toBe(true)
    })
    expect(
      client.rpcCalls.find((call) => call.name === 'update_custom_match')?.args,
    ).toMatchObject({
      p_match_id: 'c1',
      p_round: 1,
      p_home_team_id: 'team-3',
      p_away_team_id: 'team-2',
      p_title: 'Cruce de ida',
      p_court_id: 'court-1',
      p_scheduled_at: '2027-03-14T09:00',
    })
  })

  it('borrar el cruce pide confirmación en la misma ventana', async () => {
    const client = customClient()
    mocks.client = client

    renderDetail()

    const map = await openMap()
    await userEvent.click(map.getByRole('button', { name: 'Editar Fecha 2' }))

    const dialog = await screen.findByRole('dialog', { name: 'Editar partido' })
    await userEvent.click(within(dialog).getByRole('button', { name: 'Eliminar partido' }))
    // Nada se borra con un toque: primero la confirmación, con su salida.
    expect(client.rpcCalls.some((call) => call.name === 'delete_custom_match')).toBe(false)
    expect(within(dialog).getByRole('button', { name: 'No' })).toBeInTheDocument()

    await userEvent.click(within(dialog).getByRole('button', { name: 'Confirmar baja' }))

    await waitFor(() => {
      expect(client.rpcCalls.some((call) => call.name === 'delete_custom_match')).toBe(true)
    })
    expect(
      client.rpcCalls.find((call) => call.name === 'delete_custom_match')?.args,
    ).toMatchObject({ p_match_id: 'c2' })
  })

  it('quien no administra ve el cuadro sin alta, sin edición y sin baja', async () => {
    mocks.client = customClient('scorer')

    renderDetail()

    const map = await openMap()
    expect(map.getByText('Cruce de ida')).toBeInTheDocument()
    expect(map.queryByRole('button', { name: 'Agregar partido' })).not.toBeInTheDocument()
    expect(map.queryByRole('button', { name: /^Editar / })).not.toBeInTheDocument()
  })

  it('el rechazo del servidor se explica sin código', async () => {
    mocks.client = customClient('owner', {
      create_custom_match: { error: { code: 'KR052', message: 'team_busy' } },
    })

    renderDetail()

    const map = await openMap()
    await userEvent.click(map.getByRole('button', { name: 'Agregar partido' }))

    const dialog = await screen.findByRole('dialog', { name: 'Agregar partido' })
    await userEvent.selectOptions(within(dialog).getByLabelText('Local'), 'team-3')
    await userEvent.selectOptions(within(dialog).getByLabelText('Visitante'), 'team-4')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Guardar' }))

    expect(
      await within(dialog).findByText(
        'Uno de los equipos ya juega a esa hora. Cambiá el horario o el equipo.',
      ),
    ).toBeInTheDocument()
  })

  it('sin partidos, el lienzo invita a armar el primero', async () => {
    mocks.client = customClient('owner', {}, [])

    renderDetail()

    const map = await openMap()
    expect(map.getByText('Todavía no hay partidos. Agregá el primero.')).toBeInTheDocument()
    expect(map.getByRole('button', { name: 'Agregar partido' })).toBeInTheDocument()
  })

  it('sin equipos, el alta dice dónde se cargan', async () => {
    mocks.client = createFakeSupabase({
      tables: {
        my_tournaments: [{ ...customTournament, my_role: 'owner' }],
        teams: [],
        matches: [],
        tournament_courts: courts,
        profiles: [{ id: 'user-ana', display_name: 'Ana' }],
      },
    })

    renderDetail()

    const map = await openMap()
    await userEvent.click(map.getByRole('button', { name: 'Agregar partido' }))

    expect(
      await screen.findByText(
        'Necesitás dos equipos en el torneo para armar un cruce: se cargan en la pestaña Equipos.',
      ),
    ).toBeInTheDocument()
  })

  it('dos equipos iguales no llegan al servidor', async () => {
    const client = customClient()
    mocks.client = client

    renderDetail()

    const map = await openMap()
    await userEvent.click(map.getByRole('button', { name: 'Agregar partido' }))

    const dialog = await screen.findByRole('dialog', { name: 'Agregar partido' })
    await userEvent.selectOptions(within(dialog).getByLabelText('Local'), 'team-3')
    await userEvent.selectOptions(within(dialog).getByLabelText('Visitante'), 'team-3')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Guardar' }))

    expect(
      await within(dialog).findByText('Un equipo no puede jugar contra sí mismo.'),
    ).toBeInTheDocument()
    expect(client.rpcCalls.some((call) => call.name === 'create_custom_match')).toBe(false)
  })
})
