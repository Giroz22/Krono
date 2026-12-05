import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { PanelPlayerPage } from '@/routes/panel-player'
import { createFakeSupabase, type FakeSupabase } from '@/test/fakeSupabase'
import { renderPanelDeepRoute } from '@/test/renderPanelDeepRoute'

/**
 * Ficha del deportista: cabecera con la vuelta, la foto, y los partidos como tabla.
 *
 * Lo que se prueba: que los partidos se leen como tabla —encabezados y rótulos de la versión
 * apilada—, que la puerta a la persona existe solo cuando el plantel apunta a una cuenta, y que
 * los controles de imagen aparecen solo para quien la base deja editar (la mesa del torneo o el
 * propio deportista), nunca para quien mira desde afuera.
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
}))

const tournament = {
  id: 't1',
  slug: 'copa-primavera-2027',
  name: 'Copa Primavera 2027',
  status: 'published',
  my_role: null as string | null,
  category: 'open',
  format: 'round_robin',
  starts_on: '2027-03-01',
  ends_on: '2027-03-02',
  venue: null,
  banner_path: null,
  is_public: true,
}

const player = {
  id: 'p1',
  tournament_id: 't1',
  team_id: 'team-1',
  first_name: 'Carla',
  last_name: 'Méndez',
  cap_number: 9,
  is_captain: false,
  is_vice_captain: false,
  status: 'enabled',
  nickname: 'Pulpo',
  user_id: 'user-carla' as string | null,
  photo_path: null,
  banner_path: null,
}

const teams = [
  { id: 'team-1', name: 'Tiburones', tournament_id: 't1', delegate_id: null, photo_path: null, banner_path: null, created_by: null, created_at: '', updated_at: '' },
  { id: 'team-2', name: 'Orcas', tournament_id: 't1', delegate_id: null, photo_path: null, banner_path: null, created_by: null, created_at: '', updated_at: '' },
]

const history = [
  {
    match_id: 'm1',
    tournament_id: 't1',
    player_id: 'p1',
    home_team_id: 'team-1',
    away_team_id: 'team-2',
    home_label: null,
    away_label: null,
    home_score: 3,
    away_score: 1,
    clock_state: 'finished',
    scheduled_at: '2027-03-01 10:00:00',
    round: 1,
    slot: 1,
    phase: 'group',
    goals: 1,
    fouls: 1,
    expulsions: 0,
    is_home: true,
  },
  {
    match_id: 'm2',
    tournament_id: 't1',
    player_id: 'p1',
    home_team_id: 'team-2',
    away_team_id: 'team-1',
    home_label: null,
    away_label: null,
    home_score: 0,
    away_score: 0,
    clock_state: 'idle',
    scheduled_at: null,
    round: 1,
    slot: 2,
    phase: 'group',
    goals: 0,
    fouls: 0,
    expulsions: 0,
    is_home: false,
  },
]

function client(
  overrides: { role?: string | null; user_id?: string | null; hideTournament?: boolean } = {},
) {
  return createFakeSupabase({
    tables: {
      my_tournaments: overrides.hideTournament ? [] : [{ ...tournament, my_role: overrides.role ?? null }],
      players: [{ ...player, user_id: overrides.user_id === undefined ? player.user_id : overrides.user_id }],
      teams,
      player_tournament_stats: [
        { player_id: 'p1', tournament_id: 't1', team_id: 'team-1', goals: 1, fouls: 1, expulsions: 0, expulsion_seconds: 0, penalty_goals: 0 },
      ],
      player_match_history: history,
      profiles: [
        { id: 'user-carla', display_name: 'carla.m', avatar_path: null, banner_path: null, locale: 'es', created_at: '', updated_at: '' },
      ],
    },
    rpcs: {
      set_player_nickname: { data: { ...player, nickname: 'Pulpo' } },
    },
  }) as FakeSupabase
}

function renderPlayer() {
  return renderPanelDeepRoute({
    path: '/torneos/$slug/jugadores/$playerId',
    url: '/panel/torneos/copa-primavera-2027/jugadores/p1',
    component: <PanelPlayerPage />,
  })
}

beforeEach(() => {
  mocks.client = client()
  mocks.session = {
    status: 'authenticated',
    user: { id: 'user-diego', email: 'diego@krono.test', displayName: 'Diego', avatarPath: null },
  }
})

afterEach(() => {
  cleanup()
})

describe('/panel/torneos/$slug/jugadores/$playerId', () => {
  it('encabeza con la vuelta, el gorro y el nombre declarado, y enlaza a la persona', async () => {
    renderPlayer()

    expect(await screen.findByRole('heading', { name: 'Carla Méndez' })).toBeInTheDocument()
    // La vuelta: icono solo, nombre accesible, y el destino al que vuelve sin historial.
    expect(screen.getByRole('link', { name: 'Volver' })).toHaveAttribute(
      'href',
      '/panel/torneos/copa-primavera-2027?seccion=deportistas',
    )
    expect(screen.getByText('Gorro #9')).toBeInTheDocument()
    expect(screen.getByText('«Pulpo»')).toBeInTheDocument()
    expect(screen.getByText('Tiburones')).toBeInTheDocument()
    // El apodo de `profiles.display_name` es la puerta a la página de la persona.
    expect(await screen.findByRole('link', { name: 'carla.m' })).toHaveAttribute(
      'href',
      '/panel/personas/user-carla',
    )
  })

  it('sin cuenta vinculada no ofrece la página de la persona', async () => {
    mocks.client = client({ user_id: null })
    renderPlayer()

    await screen.findByRole('heading', { name: 'Carla Méndez' })
    expect(screen.queryByRole('link', { name: 'carla.m' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Ver persona' })).not.toBeInTheDocument()
  })

  it('los partidos son una tabla con su cruce, fecha, marcador y aporte', async () => {
    renderPlayer()

    const table = await screen.findByRole('table')
    expect(table.querySelector('caption')).toHaveTextContent(
      /partidos del deportista con la fecha, el marcador y su aporte/i,
    )
    expect(within(table).getByRole('columnheader', { name: 'Partido' })).toBeInTheDocument()
    expect(within(table).getByRole('columnheader', { name: 'Fecha' })).toBeInTheDocument()
    expect(within(table).getByRole('columnheader', { name: 'Marcador' })).toBeInTheDocument()
    expect(within(table).getByRole('columnheader', { name: 'Aporte' })).toBeInTheDocument()

    // El cruce es la puerta de la fila, como en el resto de las tablas del producto.
    expect(within(table).getByRole('link', { name: /Tiburones.*Orcas/ })).toHaveAttribute(
      'href',
      '/panel/torneos/copa-primavera-2027/partidos/m1',
    )

    const [played, scheduled] = table.querySelectorAll('tbody tr')
    expect(played).toHaveTextContent('3 — 1')
    expect(played).toHaveTextContent('1 gol · 1 falta')
    // Sin dato no se inventa: la raya del dato vacío en el marcador y en el aporte.
    const scheduledMark: Element[] = [...scheduled!.querySelectorAll('td')]
    expect(scheduledMark.find((cell) => cell.getAttribute('data-label') === 'Marcador')).toHaveTextContent(
      '—',
    )
    expect(scheduledMark.find((cell) => cell.getAttribute('data-label') === 'Aporte')).toHaveTextContent(
      '—',
    )
    // Los rótulos de la versión apilada viajan en cada celda.
    expect(table.querySelectorAll('td[data-label="Marcador"]')).toHaveLength(2)
    expect(table.querySelectorAll('td[data-label="Aporte"]')).toHaveLength(2)
  })

  it('quien administra el torneo ve el lápiz del banner y la acción de la foto', async () => {
    mocks.client = client({ role: 'platform_admin' })
    mocks.session = {
      status: 'authenticated',
      user: { id: 'user-ana', email: 'ana@krono.test', displayName: 'Ana', avatarPath: null },
    }
    renderPlayer()

    expect(
      await screen.findByRole('button', { name: 'Cambiar la imagen del deportista' }),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cambiar la foto del deportista' })).toBeInTheDocument()
  })

  it('si el torneo no está a la vista lo dice, sin ofrecer reintentar lo que la RLS decide', async () => {
    mocks.client = client({ hideTournament: true })
    renderPlayer()

    expect(await screen.findByText('No encontramos el torneo de esta ficha.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Reintentar' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Volver' })).toHaveAttribute('href', '/panel')
    // Sin torneo no se pide la ficha: un pedido con el id vacío devolvería un error de tipo que
    // la pantalla contaría como corte de red.
    const reads = (mocks.client as { reads: { table: string }[] }).reads.map((r) => r.table)
    expect(reads).not.toContain('players')
    expect(reads).not.toContain('player_match_history')
  })

  it('el deportista vinculado edita su apodo desde su ficha', async () => {
    const fake = client()
    mocks.client = fake
    mocks.session = {
      status: 'authenticated',
      user: { id: 'user-carla', email: 'carla@krono.test', displayName: 'Carla', avatarPath: null },
    }
    renderPlayer()

    await userEvent.click(await screen.findByRole('button', { name: 'Editar apodo' }))
    const field = screen.getByLabelText('Apodo')
    await userEvent.clear(field)
    await userEvent.type(field, 'Pulpo II')
    await userEvent.click(screen.getByRole('button', { name: 'Guardar apodo' }))

    expect(fake.rpcCalls.some((call) => call.name === 'set_player_nickname')).toBe(true)
    expect(
      fake.rpcCalls.find((call) => call.name === 'set_player_nickname')?.args,
    ).toMatchObject({ p_player_id: 'p1', p_nickname: 'Pulpo II' })
  })

  it('quien mira sin rol ni ser el deportista no ve ningún control de imagen', async () => {
    renderPlayer()

    await screen.findByRole('heading', { name: 'Carla Méndez' })
    expect(
      screen.queryByRole('button', { name: 'Cambiar la imagen del deportista' }),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Cambiar la foto del deportista' }),
    ).not.toBeInTheDocument()
  })
})
