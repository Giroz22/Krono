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
  time_zone: 'America/Argentina/Buenos_Aires',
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
    home_source_outcome: 'winner',
    away_source_outcome: 'winner',
    home_source_group_id: null,
    home_source_group_position: null,
    away_source_group_id: null,
    away_source_group_position: null,
    custom_number: null,
    custom_group_id: null,
    title: null,
    court_id: null,
    home_score: null,
    away_score: null,
    clock_state: 'idle',
    white_side: 'home',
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
    rpcs: { swap_match_teams: { data: undefined }, set_match_white_side: { data: {} }, ...rpcs },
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
    // El nombre accesible de la casilla empieza por el color del gorro de ese lado y sigue con el
    // equipo: la misma información que se ve, sin una etiqueta extra por renglón.
    const tiburones = map.getAllByRole('button', { name: /Tiburones/ })[0]!
    const orcas = map.getAllByRole('button', { name: /Orcas/ })[0]!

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
    expect(map.queryByRole('button', { name: /Tiburones/ })).not.toBeInTheDocument()
    // El color se ve; lo que no se ofrece es cambiarlo: administrar el partido no es del anotador.
    expect(map.queryByRole('button', { name: /Cambiar gorros/ })).not.toBeInTheDocument()
    expect(map.getAllByText('Tiburones').length).toBeGreaterThan(0)
  })

  it('el rechazo del servidor se explica sin código', async () => {
    mocks.client = fixtureClient('owner', {
      swap_match_teams: { error: { code: 'KR051', message: 'match_locked' } },
    })

    renderDetail()

    const map = await openMap()
    const tiburones = map.getAllByRole('button', { name: /Tiburones/ })[0]!
    const delfines = map.getAllByRole('button', { name: /Delfines/ })[0]!

    await userEvent.click(tiburones)
    await userEvent.click(delfines)

    expect(
      await screen.findByText('El partido ya tiene resultado: no se puede cambiar el cruce.'),
    ).toBeInTheDocument()
  })

  it('cada lado del partido dice su color de gorro', async () => {
    renderDetail()

    const map = await openMap()

    // El color es del partido y no del equipo: el local de cada cruce viste blanco y el visitante
    // negro. Los dos círculos se anuncian con su nombre; no hay una etiqueta visible por renglón.
    expect(map.getAllByRole('img', { name: 'Gorros blancos' }).length).toBeGreaterThan(0)
    expect(map.getAllByRole('img', { name: 'Gorros negros' }).length).toBeGreaterThan(0)
  })

  it('el organizador invierte los gorros antes de que el partido arranque', async () => {
    const client = fixtureClient()
    mocks.client = client

    renderDetail()

    const map = await openMap()
    // El nombre accesible dice qué va a pasar: quién queda de blanco y quién de negro.
    await userEvent.click(
      map.getByRole('button', {
        name: 'Cambiar gorros: Tiburones pasa a negros y Delfines a blancos',
      }),
    )

    await waitFor(() => {
      expect(client.rpcCalls.some((call) => call.name === 'set_match_white_side')).toBe(true)
    })
    // Se manda el lado contrario al que viste blanco ahora: la pantalla no inventa el reparto.
    expect(client.rpcCalls.find((call) => call.name === 'set_match_white_side')?.args).toEqual({
      p_match_id: 'm1',
      p_white_side: 'away',
    })
    expect(await screen.findByText('Gorros cambiados.')).toBeInTheDocument()
  })

  it('un partido terminado también ofrece corregir los gorros', async () => {
    // El cierre no es un candado para el color: la corrección se hace igual que la de las jugadas
    // que faltaron. El partido en juego sí conserva el color que está usando en la cancha.
    const played = groupMatches.map((row) =>
      row.id === 'm1' ? { ...row, home_score: 2, away_score: 1, clock_state: 'finished' } : row,
    )
    const client = createFakeSupabase({
      tables: {
        my_tournaments: [{ ...tournament, my_role: 'owner' }],
        teams,
        matches: [...played, ...playoffMatches],
        profiles: [{ id: 'user-ana', display_name: 'Ana' }],
      },
      rpcs: { swap_match_teams: { data: undefined }, set_match_white_side: { data: {} } },
    })
    mocks.client = client

    renderDetail()

    const map = await openMap()
    await userEvent.click(
      map.getByRole('button', {
        name: 'Cambiar gorros: Tiburones pasa a negros y Delfines a blancos',
      }),
    )

    await waitFor(() => {
      expect(client.rpcCalls.some((call) => call.name === 'set_match_white_side')).toBe(true)
    })
    expect(client.rpcCalls.find((call) => call.name === 'set_match_white_side')?.args).toEqual({
      p_match_id: 'm1',
      p_white_side: 'away',
    })
  })

  it('un partido en juego no ofrece cambiar los gorros', async () => {
    const running = groupMatches.map((row) =>
      row.id === 'm1' ? { ...row, clock_state: 'running' } : row,
    )
    mocks.client = createFakeSupabase({
      tables: {
        my_tournaments: [{ ...tournament, my_role: 'owner' }],
        teams,
        matches: [...running, ...playoffMatches],
        profiles: [{ id: 'user-ana', display_name: 'Ana' }],
      },
      rpcs: { swap_match_teams: { data: undefined }, set_match_white_side: { data: {} } },
    })

    renderDetail()

    const map = await openMap()
    expect(
      map.queryByRole('button', {
        name: 'Cambiar gorros: Tiburones pasa a negros y Delfines a blancos',
      }),
    ).not.toBeInTheDocument()
    expect(map.getAllByRole('img', { name: 'Gorros blancos' }).length).toBeGreaterThan(0)
  })

  it('el rechazo del color se explica sin código', async () => {
    mocks.client = fixtureClient('owner', {
      set_match_white_side: { error: { code: 'KR051', message: 'match_locked' } },
    })

    renderDetail()

    const map = await openMap()
    await userEvent.click(
      map.getByRole('button', {
        name: 'Cambiar gorros: Tiburones pasa a negros y Delfines a blancos',
      }),
    )

    expect(
      await screen.findByText(
        'El partido está en juego: los gorros se cambian antes de arrancar o después de terminar.',
      ),
    ).toBeInTheDocument()
    expect(screen.queryByText(/KR051/)).not.toBeInTheDocument()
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

  const customGroups = [
    {
      id: 'g1',
      tournament_id: 't1',
      title: 'Grupo A',
      position_x: 40,
      position_y: 40,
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
      custom_number: 1,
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
      custom_number: 2,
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
    groups_: TableResponse = [],
    teams_: TableResponse = teams,
  ): FakeSupabase {
    return createFakeSupabase({
      tables: {
        my_tournaments: [{ ...customTournament, my_role: role }],
        teams: teams_,
        matches: matches_,
        custom_groups: groups_,
        tournament_courts: courts,
        profiles: [{ id: 'user-ana', display_name: 'Ana' }],
      },
      rpcs: {
        swap_match_teams: { data: undefined },
        create_custom_match: { data: 'match-nuevo' },
        update_custom_match: { data: undefined },
        delete_custom_match: { data: undefined },
        create_custom_group: { data: 'group-nuevo' },
        update_custom_group: { data: undefined },
        delete_custom_group: { data: undefined },
        create_team: {
          data: {
            id: 'team-nuevo',
            tournament_id: 't1',
            name: 'Ballenas',
            delegate_id: null,
            created_by: null,
            created_at: '2026-01-01T00:00:00Z',
            updated_at: '2026-01-01T00:00:00Z',
          },
        },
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

  it('al abrir el mapa materializa los cierres y vuelve a resolver el cuadro', async () => {
    // Un partido que el reloj cerró sin que la mesa lo tocara deja la fila en running: abrir el
    // fixture vuelve a resolver para que el mapa no quede con los clasificados viejos.
    const client = customClient('owner', { resolve_bracket: { data: 2 } })
    mocks.client = client

    renderDetail()
    await openMap()

    await waitFor(() => {
      expect(client.rpcCalls.some((call) => call.name === 'resolve_bracket')).toBe(true)
    })
    expect(client.rpcCalls.find((call) => call.name === 'resolve_bracket')?.args).toEqual({
      p_tournament_id: 't1',
    })
  })

  it('el nodo muestra el nombre del cruce y cuándo y dónde se juega', async () => {
    renderDetail()

    const map = await openMap()

    // El número es la identidad del cruce: encabeza el nodo aunque el cruce tenga nombre propio.
    expect(map.getByText('#1 · Cruce de ida')).toBeInTheDocument()
    // La hora es la de la sede, sin corrimiento de huso, y la cancha va al lado.
    expect(map.getByText('09:00')).toBeInTheDocument()
    expect(map.getByText('Piscina 1')).toBeInTheDocument()
    // Sin nombre el nodo se llama por su fecha; sin horario lo dice en palabras.
    expect(map.getByText('#2 · Fecha 2')).toBeInTheDocument()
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
      p_white_side: 'home',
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

  it('sin equipos, un cruce con los dos lados por definir se puede crear', async () => {
    const client = customClient('owner', {}, customMatches, [], [])
    mocks.client = client

    renderDetail()

    const map = await openMap()
    await userEvent.click(map.getByRole('button', { name: 'Agregar partido' }))

    const dialog = await screen.findByRole('dialog', { name: 'Agregar partido' })
    // Sin equipos el desplegable solo ofrece «Por definir», que es una respuesta válida: la
    // semifinal se arma antes de saber quién la juega.
    expect(
      (within(dialog).getByLabelText('Local') as HTMLSelectElement).value,
    ).toBe('')

    await userEvent.click(within(dialog).getByRole('button', { name: 'Guardar' }))

    await waitFor(() => {
      expect(client.rpcCalls.some((call) => call.name === 'create_custom_match')).toBe(true)
    })
    const args = client.rpcCalls.find((call) => call.name === 'create_custom_match')?.args as Record<
      string,
      unknown
    >
    expect(args.p_home_team_id).toBeUndefined()
    expect(args.p_away_team_id).toBeUndefined()
    expect(args.p_round).toBe(2)
    expect(await screen.findByText('Cruce agregado.')).toBeInTheDocument()
  })

  it('el origen «Ganador de un partido» viaja junto con el equipo', async () => {
    const client = customClient()
    mocks.client = client

    renderDetail()

    const map = await openMap()
    await userEvent.click(map.getByRole('button', { name: 'Agregar partido' }))

    const dialog = await screen.findByRole('dialog', { name: 'Agregar partido' })
    // El origen se elige en el mismo control que la siembra de un grupo: un optgroup por clase.
    await userEvent.selectOptions(within(dialog).getByLabelText('Local'), 'team-3')
    await userEvent.selectOptions(within(dialog).getByLabelText('Origen del local'), 'match:c1:winner')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Guardar' }))

    await waitFor(() => {
      expect(client.rpcCalls.some((call) => call.name === 'create_custom_match')).toBe(true)
    })
    expect(
      client.rpcCalls.find((call) => call.name === 'create_custom_match')?.args,
    ).toMatchObject({
      p_home_team_id: 'team-3',
      p_home_source_match_id: 'c1',
      p_home_source_outcome: 'winner',
    })
  })

  it('el origen «Perdedor de un partido» arma un tercer puesto', async () => {
    const client = customClient()
    mocks.client = client

    renderDetail()

    const map = await openMap()
    await userEvent.click(map.getByRole('button', { name: 'Agregar partido' }))

    const dialog = await screen.findByRole('dialog', { name: 'Agregar partido' })
    // El perdedor de un cruce es la otra clase de origen por partido: mismo control, otro optgroup.
    await userEvent.selectOptions(
      within(dialog).getByLabelText('Origen del local'),
      'match:c1:loser',
    )
    await userEvent.click(within(dialog).getByRole('button', { name: 'Guardar' }))

    await waitFor(() => {
      expect(client.rpcCalls.some((call) => call.name === 'create_custom_match')).toBe(true)
    })
    expect(
      client.rpcCalls.find((call) => call.name === 'create_custom_match')?.args,
    ).toMatchObject({
      p_home_source_match_id: 'c1',
      p_home_source_outcome: 'loser',
    })
  })

  it('el origen «1º Grupo A» manda el agrupador y la posición', async () => {
    const client = customClient('owner', {}, customMatches, customGroups)
    mocks.client = client

    renderDetail()

    const map = await openMap()
    await userEvent.click(map.getByRole('button', { name: 'Agregar partido' }))

    const dialog = await screen.findByRole('dialog', { name: 'Agregar partido' })
    await userEvent.selectOptions(within(dialog).getByLabelText('Origen del visitante'), 'group:g1:1')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Guardar' }))

    await waitFor(() => {
      expect(client.rpcCalls.some((call) => call.name === 'create_custom_match')).toBe(true)
    })
    expect(
      client.rpcCalls.find((call) => call.name === 'create_custom_match')?.args,
    ).toMatchObject({
      p_away_source_group_id: 'g1',
      p_away_source_group_position: 1,
    })
  })

  it('editar el cruce guarda sobre el mismo partido', async () => {
    const client = customClient()
    mocks.client = client

    renderDetail()

    const map = await openMap()
    await userEvent.click(map.getByRole('button', { name: 'Editar partido #1' }))

    const dialog = await screen.findByRole('dialog', { name: 'Editar partido #1' })
    // El cruce se abre con lo que ya tiene: cambiar un dato no reescribe los demás.
    expect(within(dialog).getByLabelText('Local')).toHaveValue('team-1')
    expect(within(dialog).getByLabelText('Nombre')).toHaveValue('Cruce de ida')
    // El color también vuelve al control: editar otra cosa no reparte los gorros de nuevo.
    expect(within(dialog).getByLabelText('Gorros blancos')).toHaveValue('home')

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
      p_white_side: 'home',
    })
  })

  it('editar un cruce resuelto manda el equipo y el origen juntos', async () => {
    // El lado local ya tiene equipo y ya declara de dónde sale: la base reemplaza el lado entero,
    // así que los dos datos tienen que viajar o la línea del cuadro desaparece.
    const resolved = [
      match({
        id: 'c1',
        phase: 'custom',
        round: 1,
        slot: 1,
        group_name: null,
        custom_number: 1,
        home_team_id: 'team-1',
        away_team_id: 'team-2',
        position_x: 360,
        position_y: 40,
      }),
      match({
        id: 'c3',
        phase: 'custom',
        round: 2,
        slot: 1,
        group_name: null,
        custom_number: 3,
        home_team_id: 'team-1',
        home_source_match_id: 'c1',
        position_x: 700,
        position_y: 40,
      }),
    ]
    const client = customClient('owner', {}, resolved)
    mocks.client = client

    renderDetail()

    const map = await openMap()
    await userEvent.click(map.getByRole('button', { name: 'Editar partido #3' }))

    const dialog = await screen.findByRole('dialog', { name: 'Editar partido #3' })
    // El origen guardado vuelve al control: editar no pierde la procedencia del lado.
    expect(within(dialog).getByLabelText('Origen del local')).toHaveValue('match:c1:winner')

    await userEvent.selectOptions(within(dialog).getByLabelText('Local'), 'team-3')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Guardar' }))

    await waitFor(() => {
      expect(client.rpcCalls.some((call) => call.name === 'update_custom_match')).toBe(true)
    })
    expect(
      client.rpcCalls.find((call) => call.name === 'update_custom_match')?.args,
    ).toMatchObject({
      p_match_id: 'c3',
      p_home_team_id: 'team-3',
      p_home_source_match_id: 'c1',
    })
  })

  it('un cruce agrupado se lee dentro de su tarjeta y su fila abre el editor', async () => {
    const grouped = [
      match({
        id: 'c1',
        phase: 'custom',
        round: 1,
        slot: 1,
        group_name: null,
        custom_number: 1,
        custom_group_id: 'g1',
        title: 'Cruce de ida',
        home_team_id: 'team-1',
        away_team_id: 'team-2',
        position_x: 360,
        position_y: 40,
      }),
    ]
    mocks.client = customClient('owner', {}, grouped, customGroups)

    renderDetail()

    const map = await openMap()
    const card = map.getByText('Grupo A').closest('.stage') as HTMLElement
    expect(card).not.toBeNull()
    // El cruce no se dibuja como nodo: su número y sus dos lados viven en la fila de la tarjeta.
    expect(within(card).getByText('#1')).toBeInTheDocument()
    expect(within(card).getByText(/Tiburones/)).toBeInTheDocument()
    expect(map.queryByText('#1 · Cruce de ida')).not.toBeInTheDocument()

    await userEvent.click(within(card).getByRole('button', { name: 'Editar partido #1' }))
    expect(await screen.findByRole('dialog', { name: 'Editar partido #1' })).toBeInTheDocument()
  })

  it('la fila del grupo muestra fecha, hora y cancha del partido', async () => {
    const grouped = [
      match({
        id: 'c1',
        phase: 'custom',
        round: 1,
        slot: 1,
        group_name: null,
        custom_number: 1,
        custom_group_id: 'g1',
        title: null,
        home_team_id: 'team-1',
        away_team_id: 'team-2',
        court_id: 'court-1',
        scheduled_at: '2027-03-14T09:00:00',
        position_x: 360,
        position_y: 40,
      }),
    ]
    mocks.client = customClient('owner', {}, grouped, customGroups)

    renderDetail()

    const map = await openMap()
    const card = map.getByText('Grupo A').closest('.stage') as HTMLElement
    // La tarjeta del grupo es la agenda: el cruce y, debajo, cuándo y dónde se juega.
    expect(within(card).getByText(/14 mar.*09:00/)).toBeInTheDocument()
    expect(within(card).getByText('Piscina 1')).toBeInTheDocument()
  })

  it('el origen de un lado lleva el número y el nombre del cruce', async () => {
    const sourced = [
      match({
        id: 'c1',
        phase: 'custom',
        round: 1,
        slot: 1,
        group_name: null,
        custom_number: 1,
        title: 'Semifinal 1',
        home_team_id: 'team-1',
        away_team_id: 'team-2',
        position_x: 360,
        position_y: 40,
      }),
      match({
        id: 'c2',
        phase: 'custom',
        round: 2,
        slot: 1,
        group_name: null,
        custom_number: 2,
        title: 'Final',
        home_source_match_id: 'c1',
        position_x: 640,
        position_y: 40,
      }),
    ]
    mocks.client = customClient('owner', {}, sourced)

    renderDetail()

    const map = await openMap()
    // El número solo no alcanza cuando hay varias semifinales: el nombre viaja con él.
    expect(map.getByText('Ganador #1 · Semifinal 1')).toBeInTheDocument()
  })

  it('el cruce nace con el color elegido y lo manda con la fecha', async () => {
    const client = customClient()
    mocks.client = client

    renderDetail()

    const map = await openMap()
    await userEvent.click(map.getByRole('button', { name: 'Agregar partido' }))

    const dialog = await screen.findByRole('dialog', { name: 'Agregar partido' })
    // En el alta el blanco arranca en el local, como lo reparte la base.
    expect(within(dialog).getByLabelText('Gorros blancos')).toHaveValue('home')
    // Con el equipo elegido, el control del color habla de equipos y no de casillas.
    await userEvent.selectOptions(within(dialog).getByLabelText('Local'), 'team-3')
    const white = within(dialog).getByLabelText('Gorros blancos') as HTMLSelectElement
    expect(Array.from(white.options).map((option) => option.textContent)).toContain('Orcas')

    await userEvent.selectOptions(white, 'away')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Guardar' }))

    await waitFor(() => {
      expect(client.rpcCalls.some((call) => call.name === 'create_custom_match')).toBe(true)
    })
    expect(
      client.rpcCalls.find((call) => call.name === 'create_custom_match')?.args,
    ).toMatchObject({ p_white_side: 'away' })
  })

  it('borrar el cruce pide confirmación en la misma ventana', async () => {
    const client = customClient()
    mocks.client = client

    renderDetail()

    const map = await openMap()
    await userEvent.click(map.getByRole('button', { name: 'Editar partido #2' }))

    const dialog = await screen.findByRole('dialog', { name: 'Editar partido #2' })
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

  it('borrar un partido jugado avisa que se va el marcador', async () => {
    const client = customClient('owner', {}, [
      ...customMatches,
      match({
        id: 'c3',
        phase: 'custom',
        round: 3,
        slot: 1,
        group_name: null,
        custom_number: 3,
        home_team_id: 'team-1',
        away_team_id: 'team-2',
        clock_state: 'finished',
        home_score: 3,
        away_score: 1,
        position_x: 520,
        position_y: 360,
      }),
    ])
    mocks.client = client

    renderDetail()

    const map = await openMap()
    await userEvent.click(map.getByRole('button', { name: 'Editar partido #3' }))

    const dialog = await screen.findByRole('dialog', { name: 'Editar partido #3' })
    await userEvent.click(within(dialog).getByRole('button', { name: 'Eliminar partido' }))
    // La confirmación dice qué se pierde: el partido se jugó y se lleva sus jugadas.
    expect(within(dialog).getByText(/Se van el marcador y las jugadas/)).toBeInTheDocument()

    await userEvent.click(within(dialog).getByRole('button', { name: 'Confirmar baja' }))

    await waitFor(() => {
      expect(
        client.rpcCalls.find((call) => call.name === 'delete_custom_match')?.args,
      ).toMatchObject({ p_match_id: 'c3' })
    })
  })

  it('cuando el borrado ya alimentó un cruce jugado, la ventana lo explica', async () => {
    const client = customClient('owner', {
      delete_custom_match: { error: { code: 'KR089', message: 'match_result_in_use' } },
    })
    mocks.client = client

    renderDetail()

    const map = await openMap()
    await userEvent.click(map.getByRole('button', { name: 'Editar partido #2' }))

    const dialog = await screen.findByRole('dialog', { name: 'Editar partido #2' })
    await userEvent.click(within(dialog).getByRole('button', { name: 'Eliminar partido' }))
    await userEvent.click(within(dialog).getByRole('button', { name: 'Confirmar baja' }))

    expect(
      await within(dialog).findByText(/resolvé ese cruce primero/i),
    ).toBeInTheDocument()
    expect(within(dialog).queryByText(/KR089/)).not.toBeInTheDocument()
  })

  it('el organizador agrega un grupo desde la barra del lienzo', async () => {
    const client = customClient()
    mocks.client = client

    renderDetail()

    const map = await openMap()
    await userEvent.click(map.getByRole('button', { name: 'Agregar grupo' }))

    const dialog = await screen.findByRole('dialog', { name: 'Agregar grupo' })
    // El envío se dispara sobre el formulario y no sobre el puntero: bajo carga, el click de
    // `userEvent` puede tardar más que la espera y el test fallaba por tiempo, no por producto.
    const name = within(dialog).getByLabelText('Nombre')
    fireEvent.change(name, { target: { value: 'Grupo A' } })
    fireEvent.submit(name.closest('form') as HTMLFormElement)

    await waitFor(() => {
      expect(client.rpcCalls.some((call) => call.name === 'create_custom_group')).toBe(true)
    }, { timeout: 3000 })
    expect(
      client.rpcCalls.find((call) => call.name === 'create_custom_group')?.args,
    ).toMatchObject({
      p_tournament_id: 't1',
      p_title: 'Grupo A',
      // Sin agrupadores previos la caja nace arriba a la izquierda del lienzo.
      p_position_x: 40,
      p_position_y: 40,
    })
    expect(await screen.findByText('Grupo agregado.')).toBeInTheDocument()
  })

  it('renombrar un grupo guarda su nombre y su posición actuales', async () => {
    const client = customClient('owner', {}, customMatches, customGroups)
    mocks.client = client

    renderDetail()

    const map = await openMap()
    await userEvent.click(map.getByRole('button', { name: 'Editar grupo Grupo A' }))

    const dialog = await screen.findByRole('dialog', { name: 'Editar grupo' })
    expect(within(dialog).getByLabelText('Nombre')).toHaveValue('Grupo A')
    await userEvent.clear(within(dialog).getByLabelText('Nombre'))
    await userEvent.type(within(dialog).getByLabelText('Nombre'), 'Copa de plata')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Guardar' }))

    await waitFor(() => {
      expect(client.rpcCalls.some((call) => call.name === 'update_custom_group')).toBe(true)
    })
    expect(
      client.rpcCalls.find((call) => call.name === 'update_custom_group')?.args,
    ).toMatchObject({
      p_group_id: 'g1',
      p_title: 'Copa de plata',
      p_position_x: 40,
      p_position_y: 40,
    })
  })

  it('borrar un grupo pide confirmación y no toca sus cruces', async () => {
    const client = customClient('owner', {}, customMatches, customGroups)
    mocks.client = client

    renderDetail()

    const map = await openMap()
    await userEvent.click(map.getByRole('button', { name: 'Editar grupo Grupo A' }))

    const dialog = await screen.findByRole('dialog', { name: 'Editar grupo' })
    await userEvent.click(within(dialog).getByRole('button', { name: 'Eliminar grupo' }))
    expect(client.rpcCalls.some((call) => call.name === 'delete_custom_group')).toBe(false)

    await userEvent.click(within(dialog).getByRole('button', { name: 'Confirmar baja' }))

    await waitFor(() => {
      expect(client.rpcCalls.some((call) => call.name === 'delete_custom_group')).toBe(true)
    })
    expect(
      client.rpcCalls.find((call) => call.name === 'delete_custom_group')?.args,
    ).toMatchObject({ p_group_id: 'g1' })
    // La baja de la caja no borra partidos: los cruces siguen en el mapa, sin grupo.
    expect(client.rpcCalls.some((call) => call.name === 'delete_custom_match')).toBe(false)
  })

  it('el organizador agrega un equipo desde la barra del lienzo', async () => {
    const client = customClient()
    mocks.client = client

    renderDetail()

    const map = await openMap()
    await userEvent.click(map.getByRole('button', { name: 'Agregar equipo' }))

    const dialog = await screen.findByRole('dialog', { name: 'Agregar equipo' })
    const name = within(dialog).getByLabelText('Nombre')
    fireEvent.change(name, { target: { value: 'Ballenas' } })
    fireEvent.submit(name.closest('form') as HTMLFormElement)

    await waitFor(() => {
      expect(client.rpcCalls.some((call) => call.name === 'create_team')).toBe(true)
    }, { timeout: 3000 })
    expect(
      client.rpcCalls.find((call) => call.name === 'create_team')?.args,
    ).toMatchObject({ p_tournament_id: 't1', p_name: 'Ballenas' })
    expect(await screen.findByText('Equipo agregado.')).toBeInTheDocument()
  })

  it('el diálogo del cruce permite sumar un equipo y lo deja elegido', async () => {
    const client = customClient()
    mocks.client = client

    renderDetail()

    const map = await openMap()
    await userEvent.click(map.getByRole('button', { name: 'Agregar partido' }))

    const dialog = await screen.findByRole('dialog', { name: 'Agregar partido' })
    // El equipo se crea desde el mismo cruce, sin cerrar la ventana ni perder lo escrito.
    const teamName = within(dialog).getByLabelText('Agregar equipo')
    fireEvent.change(teamName, { target: { value: 'Ballenas' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Sumar' }))

    await waitFor(() => {
      expect(client.rpcCalls.some((call) => call.name === 'create_team')).toBe(true)
    }, { timeout: 3000 })
    // Queda elegido en el primer lado que estaba sin definir.
    await waitFor(() => {
      expect(within(dialog).getByLabelText('Local')).toHaveValue('team-nuevo')
    }, { timeout: 3000 })

    fireEvent.submit(within(dialog).getByLabelText('Local').closest('form') as HTMLFormElement)

    await waitFor(() => {
      expect(client.rpcCalls.some((call) => call.name === 'create_custom_match')).toBe(true)
    }, { timeout: 3000 })
    expect(
      client.rpcCalls.find((call) => call.name === 'create_custom_match')?.args,
    ).toMatchObject({ p_home_team_id: 'team-nuevo' })
  })

  it('el + de una tarjeta de grupo abre el alta con ese grupo elegido', async () => {
    const client = customClient('owner', {}, customMatches, customGroups)
    mocks.client = client

    renderDetail()

    const map = await openMap()
    // La tarjeta vacía lo dice y su `+` es la salida para cargarle el primer cruce.
    expect(map.getByText('Sin partidos todavía')).toBeInTheDocument()
    await userEvent.click(map.getByRole('button', { name: 'Agregar partido a Grupo A' }))

    const dialog = await screen.findByRole('dialog', { name: 'Agregar partido' })
    expect(within(dialog).getByLabelText('Grupo')).toHaveValue('g1')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Guardar' }))

    await waitFor(() => {
      expect(client.rpcCalls.some((call) => call.name === 'create_custom_match')).toBe(true)
    })
    expect(
      client.rpcCalls.find((call) => call.name === 'create_custom_match')?.args,
    ).toMatchObject({ p_custom_group_id: 'g1' })
  })

  it('quien no administra ve el cuadro sin alta, sin edición y sin baja', async () => {
    mocks.client = customClient('scorer')

    renderDetail()

    const map = await openMap()
    expect(map.getByText('#1 · Cruce de ida')).toBeInTheDocument()
    expect(map.queryByRole('button', { name: 'Agregar partido' })).not.toBeInTheDocument()
    expect(map.queryByRole('button', { name: 'Agregar grupo' })).not.toBeInTheDocument()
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

  it('un ciclo y un grupo borrado se explican sin mostrar el código', async () => {
    mocks.client = customClient('owner', {
      create_custom_match: { error: { code: 'KR099', message: 'custom_cycle' } },
      update_custom_group: { error: { code: 'KR069', message: 'custom_group_not_found' } },
    }, customMatches, customGroups)

    renderDetail()

    const map = await openMap()
    await userEvent.click(map.getByRole('button', { name: 'Agregar partido' }))

    const dialog = await screen.findByRole('dialog', { name: 'Agregar partido' })
    await userEvent.click(within(dialog).getByRole('button', { name: 'Guardar' }))
    expect(
      await within(dialog).findByText(
        'Ese origen cerraría un círculo: un cruce no puede salir de sí mismo ni de uno que depende de él.',
      ),
    ).toBeInTheDocument()
    expect(within(dialog).queryByText(/KR099/)).not.toBeInTheDocument()

    await userEvent.click(within(dialog).getByRole('button', { name: 'Cerrar' }))

    await userEvent.click(map.getByRole('button', { name: 'Editar grupo Grupo A' }))
    const groupDialog = await screen.findByRole('dialog', { name: 'Editar grupo' })
    await userEvent.click(within(groupDialog).getByRole('button', { name: 'Guardar' }))
    expect(
      await within(groupDialog).findByText('Ese grupo ya no existe. Puede que lo hayan borrado.'),
    ).toBeInTheDocument()
    expect(within(groupDialog).queryByText(/KR069/)).not.toBeInTheDocument()
  })

  it('sin partidos, un agrupador se sigue viendo en el lienzo', async () => {
    mocks.client = customClient('owner', {}, [], customGroups)

    renderDetail()

    const map = await openMap()
    expect(map.getByText('Grupo A')).toBeInTheDocument()
    // La caja ya está en el mapa aunque todavía no tenga cruces: la invitación sobra.
    expect(map.queryByText('Todavía no hay partidos. Agregá el primero.')).not.toBeInTheDocument()
  })

  it('sin partidos, el lienzo invita a armar el primero', async () => {
    mocks.client = customClient('owner', {}, [])

    renderDetail()

    const map = await openMap()
    expect(map.getByText('Todavía no hay partidos. Agregá el primero.')).toBeInTheDocument()
    expect(map.getByRole('button', { name: 'Agregar partido' })).toBeInTheDocument()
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
