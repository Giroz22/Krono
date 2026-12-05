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
]

const players = [
  { id: 'p1', tournament_id: 't1', team_id: 'team-1', first_name: 'Ana', last_name: 'Gómez', cap_number: 7, is_captain: true, is_vice_captain: false, is_participant: true, status: 'enabled', user_id: null, nickname: null, category: 'Elite Femenina', created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' },
  { id: 'p2', tournament_id: 't1', team_id: 'team-1', first_name: 'Carla', last_name: null, cap_number: 9, is_captain: false, is_vice_captain: true, is_participant: true, status: 'suspended', user_id: 'user-carla', nickname: null, category: 'Elite Femenina', created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' },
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
      set_player_staff_roles: { data: players[1] },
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

  it('la tabla rotula cada dato y lista a todos con su equipo al lado', async () => {
    renderDetail()

    const tab = await openPlayers()

    // La tabla dice qué se está mirando: sin encabezados, `7` no se distingue de un dorsal
    // cualquiera ni de un partido jugado.
    for (const column of ['Foto', 'Deportista', 'Equipo', 'Gorro', 'Roles', 'Estado']) {
      expect(tab.getByRole('columnheader', { name: column })).toBeInTheDocument()
    }

    // El nombre es el enlace a la ficha del deportista: la foto y las cifras necesitan pantalla.
    const ana = await tab.findByRole('link', { name: /Ana Gómez/ })
    expect(ana).toHaveAttribute('href', expect.stringContaining('/jugadores/p1'))

    // Los demás datos viven en la fila, cada uno bajo su columna.
    const row = ana.closest('tr')
    expect(row).not.toBeNull()
    expect(row).toHaveTextContent('Tiburones')
    expect(row).toHaveTextContent('7')
    expect(row).toHaveTextContent('Capitán')
    expect(row).toHaveTextContent('Habilitado')

    const carla = tab.getByRole('link', { name: /Carla/ })
    expect(carla.closest('tr')).toHaveTextContent('Vicecapitán')
    expect(carla.closest('tr')).toHaveTextContent('Suspendido')
  })

  /**
   * La barra de búsqueda: la tabla se achica mientras se escribe, sin volver a consultar, y el
   * filtro por equipo usa los equipos del torneo. Lo que no coincide no se esconde en silencio:
   * lo dice, y se puede limpiar sin recargar.
   */
  it('busca por nombre y filtra por equipo, y lo dice cuando no queda nada', async () => {
    renderDetail()
    const tab = await openPlayers()

    const field = await tab.findByRole('searchbox', { name: 'Buscar deportista' })
    await userEvent.type(field, 'carla')

    await waitFor(() => {
      expect(tab.queryByRole('link', { name: /Ana Gómez/ })).toBeNull()
    })
    expect(tab.getByRole('link', { name: /Carla/ })).toBeInTheDocument()

    // Sin coincidencias la tabla desaparece y aparece la salida.
    await userEvent.clear(field)
    await userEvent.type(field, 'zzz')
    await waitFor(() => {
      expect(tab.getByText(/Ningún deportista coincide/)).toBeInTheDocument()
    })

    await userEvent.click(tab.getByRole('button', { name: 'Limpiar filtros' }))
    await waitFor(() => {
      expect(tab.getByRole('link', { name: /Ana Gómez/ })).toBeInTheDocument()
    })

    // El filtro por equipo: el plantel de Delfines está vacío en los datos de la prueba.
    await userEvent.selectOptions(tab.getByRole('combobox', { name: 'Equipo' }), 'Delfines')
    await waitFor(() => {
      expect(tab.getByText(/Ningún deportista coincide/)).toBeInTheDocument()
    })
  })

  it('el detalle del deportista se abre en una ventana con sus datos', async () => {
    renderDetail()
    const tab = await openPlayers()

    // El lápiz de la fila abre la ficha editable; la fila en sí lleva a la página.
    await userEvent.click(await tab.findByRole('button', { name: 'Editar Ana' }))
    const dialog = await screen.findByRole('dialog', { name: 'Ana Gómez' })

    expect(within(dialog).getByText('Gorro')).toBeInTheDocument()
    expect(within(dialog).getByText('7')).toBeInTheDocument()
    expect(within(dialog).getByText('Capitán')).toBeInTheDocument()
    expect(within(dialog).getByText('Habilitado')).toBeInTheDocument()
    expect(within(dialog).getByText('Editar deportista')).toBeInTheDocument()
    expect(within(dialog).getByText('Eliminar del torneo')).toBeInTheDocument()
  })

  it('agrega un deportista con la RPC del plantel', async () => {
    const client = playersClient()
    mocks.client = client

    renderDetail()
    await openPlayers()

    await userEvent.click(await screen.findByRole('button', { name: 'Agregar deportista' }))
    // El alta es un formulario en línea y la barra de filtros también tiene un «Equipo»: los campos
    // se buscan dentro del formulario, que es donde están.
    const form = (await screen.findByLabelText('Nombre')).closest('form') as HTMLElement
    await userEvent.type(within(form).getByLabelText('Nombre'), 'Bruno')
    await userEvent.selectOptions(within(form).getByLabelText('Equipo'), 'team-1')
    await userEvent.selectOptions(within(form).getByLabelText('Categoría'), 'Sub 19 Masculina')
    await userEvent.clear(within(form).getByLabelText('Gorro'))
    await userEvent.type(within(form).getByLabelText('Gorro'), '11')
    await userEvent.click(within(form).getByRole('button', { name: 'Agregar' }))

    await waitFor(() => {
      expect(client.rpcCalls.some((call) => call.name === 'create_player')).toBe(true)
    })
    expect(client.rpcCalls.find((call) => call.name === 'create_player')?.args).toMatchObject({
      p_tournament_id: 't1',
      p_team_id: 'team-1',
      p_first_name: 'Bruno',
      p_cap_number: 11,
      p_category: 'Sub 19 Masculina',
    })
  })

  it('registra un deportista sin equipo: la categoría es lo único obligatorio', async () => {
    const client = playersClient()
    mocks.client = client

    renderDetail()
    await openPlayers()

    await userEvent.click(await screen.findByRole('button', { name: 'Agregar deportista' }))
    await userEvent.type(screen.getByLabelText('Nombre'), 'Sofía')
    await userEvent.selectOptions(screen.getByLabelText('Categoría'), 'Sub 19 Femenina')
    // Sin equipo no hay gorro: el campo está apagado, no pidiendo un número que no existe.
    expect(screen.getByLabelText('Gorro')).toBeDisabled()
    await userEvent.click(screen.getByRole('button', { name: 'Agregar' }))

    await waitFor(() => {
      expect(client.rpcCalls.some((call) => call.name === 'create_player')).toBe(true)
    })
    expect(client.rpcCalls.find((call) => call.name === 'create_player')?.args).toMatchObject({
      p_tournament_id: 't1',
      p_team_id: null,
      p_first_name: 'Sofía',
      p_cap_number: null,
      p_category: 'Sub 19 Femenina',
      p_is_captain: false,
      p_is_vice_captain: false,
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
    await userEvent.selectOptions(screen.getByLabelText('Categoría'), 'Sub 19 Masculina')
    await userEvent.click(screen.getByRole('button', { name: 'Agregar' }))

    expect(
      await screen.findByText('Ese gorro ya lo usa otro jugador del equipo.'),
    ).toBeInTheDocument()
    expect(screen.queryByText(/KR062/)).not.toBeInTheDocument()
  })

  it('invita a una cuenta desde la ventana del deportista', async () => {
    const client = playersClient('owner', { invite_player_by_email: { data: { id: 'inv-1' } } })
    mocks.client = client

    renderDetail()
    await openPlayers()

    await userEvent.click(await screen.findByRole('button', { name: 'Editar Ana' }))
    const dialog = await screen.findByRole('dialog', { name: 'Ana Gómez' })
    // La ventana mueve el foco a su primer control en el cuadro siguiente al montaje: si se
    // empieza a tipear antes, el foco se lo lleva y el texto queda a medias (falla en CI).
    await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true))
    // La fila todavía no tiene cuenta: la ventana ofrece vincularla por correo.
    expect(within(dialog).getByText('Invitado, sin cuenta')).toBeInTheDocument()

    await userEvent.type(
      within(dialog).getByLabelText('Vincular con una cuenta'),
      'ana@krono.test',
    )
    await userEvent.click(within(dialog).getByRole('button', { name: 'Invitar' }))

    // En CI el tipeo y el clic pueden pasar del segundo por defecto de `waitFor`.
    await waitFor(
      () => {
        expect(client.rpcCalls.some((call) => call.name === 'invite_player_by_email')).toBe(true)
      },
      { timeout: 4000 },
    )
    expect(
      client.rpcCalls.find((call) => call.name === 'invite_player_by_email')?.args,
    ).toMatchObject({ p_player_id: 'p1', p_email: 'ana@krono.test' })
  })

  it('quien no administra ve el plantel sin acciones', async () => {
    mocks.client = playersClient('scorer')

    renderDetail()
    const tab = await openPlayers()

    await tab.findByText('Ana Gómez')
    expect(tab.queryByRole('button', { name: 'Agregar deportista' })).not.toBeInTheDocument()
    expect(tab.queryByRole('button', { name: 'Editar Ana' })).not.toBeInTheDocument()
  })

  it('el organizador reparte roles de staff desde la ventana del deportista', async () => {
    const client = playersClient()
    mocks.client = client

    renderDetail()
    await openPlayers()

    await userEvent.click(await screen.findByRole('button', { name: 'Editar Carla' }))
    const dialog = await screen.findByRole('dialog', { name: 'Carla' })
    await userEvent.click(within(dialog).getByRole('button', { name: 'Editar deportista' }))

    // Carla tiene cuenta: puede sumar un rol de staff además de jugar.
    await userEvent.selectOptions(within(dialog).getByLabelText('Sumar un rol'), 'scorer')
    expect(within(dialog).getByText('Programa partidos y opera la mesa.')).toBeInTheDocument()
    await userEvent.click(within(dialog).getByRole('button', { name: 'Guardar' }))

    await waitFor(() => {
      expect(client.rpcCalls.some((call) => call.name === 'set_player_staff_roles')).toBe(true)
    })
    expect(
      client.rpcCalls.find((call) => call.name === 'set_player_staff_roles')?.args,
    ).toMatchObject({ p_player_id: 'p2', p_roles: ['scorer'] })
    expect(
      client.rpcCalls.find((call) => call.name === 'update_player')?.args,
    ).toMatchObject({ p_player_id: 'p2', p_is_participant: true })
  })

  it('la administración de plataforma reparte roles en cualquier torneo', async () => {
    const client = playersClient('platform_admin')
    mocks.client = client

    renderDetail()
    await openPlayers()

    await userEvent.click(await screen.findByRole('button', { name: 'Editar Carla' }))
    const dialog = await screen.findByRole('dialog', { name: 'Carla' })
    await userEvent.click(within(dialog).getByRole('button', { name: 'Editar deportista' }))

    expect(within(dialog).getByLabelText('Sumar un rol')).toBeEnabled()
    await userEvent.selectOptions(within(dialog).getByLabelText('Sumar un rol'), 'scorer')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Guardar' }))

    await waitFor(() => {
      expect(client.rpcCalls.some((call) => call.name === 'set_player_staff_roles')).toBe(true)
    })
    expect(
      client.rpcCalls.find((call) => call.name === 'set_player_staff_roles')?.args,
    ).toMatchObject({ p_player_id: 'p2', p_roles: ['scorer'] })
  })

  it('no deja sumar dos veces el mismo rol', async () => {
    mocks.client = playersClient()

    renderDetail()
    await openPlayers()

    await userEvent.click(await screen.findByRole('button', { name: 'Editar Carla' }))
    const dialog = await screen.findByRole('dialog', { name: 'Carla' })
    await userEvent.click(within(dialog).getByRole('button', { name: 'Editar deportista' }))

    await userEvent.selectOptions(within(dialog).getByLabelText('Sumar un rol'), 'scorer')

    // El rol ya está en la lista: la opción queda apagada y la lista explica qué permite.
    expect(within(dialog).getByRole('option', { name: 'Anotador' })).toBeDisabled()
    expect(within(dialog).getByText('Programa partidos y opera la mesa.')).toBeInTheDocument()
  })

  it('un staff puro pierde equipo y gorro al dejar de ser jugador', async () => {
    const client = playersClient()
    mocks.client = client

    renderDetail()
    await openPlayers()

    await userEvent.click(await screen.findByRole('button', { name: 'Editar Carla' }))
    const dialog = await screen.findByRole('dialog', { name: 'Carla' })
    await userEvent.click(within(dialog).getByRole('button', { name: 'Editar deportista' }))

    // Primero el rol de staff: sin él, la persona no puede quedar sin roles.
    await userEvent.selectOptions(within(dialog).getByLabelText('Sumar un rol'), 'scorer')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Quitar Jugador' }))

    // Sin el rol de jugador no hay plantel que completar.
    expect(within(dialog).queryByLabelText('Equipo')).not.toBeInTheDocument()
    expect(within(dialog).queryByLabelText('Gorro')).not.toBeInTheDocument()

    await userEvent.click(within(dialog).getByRole('button', { name: 'Guardar' }))

    await waitFor(() => {
      expect(client.rpcCalls.some((call) => call.name === 'update_player')).toBe(true)
    })
    expect(
      client.rpcCalls.find((call) => call.name === 'update_player')?.args,
    ).toMatchObject({ p_player_id: 'p2', p_team_id: null, p_is_participant: false })
  })

  it('el staff admin ve los roles sin poder cambiarlos', async () => {
    mocks.client = playersClient('admin')

    renderDetail()
    await openPlayers()

    await userEvent.click(await screen.findByRole('button', { name: 'Editar Carla' }))
    const dialog = await screen.findByRole('dialog', { name: 'Carla' })
    await userEvent.click(within(dialog).getByRole('button', { name: 'Editar deportista' }))

    expect(within(dialog).queryByLabelText('Sumar un rol')).not.toBeInTheDocument()
    expect(within(dialog).queryByRole('button', { name: /Quitar/ })).not.toBeInTheDocument()
    expect(
      within(dialog).getByText('Solo el organizador del torneo cambia los roles.'),
    ).toBeInTheDocument()
  })

})
