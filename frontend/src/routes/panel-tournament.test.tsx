import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { PanelLayout } from '@/routes/panel'
import { PanelTournamentPage, parseTournamentDetailSearch } from '@/routes/panel-tournament'
import type { MyTournament } from '@/features/panel/data'
import { categoryLabel, dateRangeLabel, formatLabel } from '@/lib/labels'
import { createFakeSupabase, type FakeSupabase, type TableResponse } from '@/test/fakeSupabase'
import { renderRoute } from '@/test/renderRoute'

/**
 * Detalle mínimo de un torneo: lo que la fila ya trae, el estado en chip y la frase honesta de lo
 * que todavía no existe. Un torneo que la vista no devuelve —borrador ajeno— se trata como
 * inexistente, sin revelar que existe.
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
  status: 'draft',
  is_public: false,
  owner_id: 'user-ana',
  venue: 'Pileta del Club',
  banner_path: null,
  starts_on: '2026-03-14',
  ends_on: '2026-03-15',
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

function detailClient(tournaments: TableResponse): FakeSupabase {
  return createFakeSupabase({
    tables: {
      my_tournaments: tournaments,
      profiles: [{ id: 'user-ana', display_name: 'Ana', locale: 'es' }],
      platform_admins: [],
    },
  })
}

function renderDetail(path = '/panel/torneos/copa-primavera') {
  return renderRoute(
    {
      panelLayout: <PanelLayout />,
      panel: <p>mis torneos</p>,
      panelTournament: <PanelTournamentPage />,
      home: <p>portada</p>,
    },
    path,
  )
}

describe('?created', () => {
  it('acepta las formas que devuelve la URL y descarta lo demás', () => {
    // El router lee los valores como JSON: `true` llega booleano, `1` numérico y la cadena queda
    // como vino. Las tres marcan la llegada desde el alta; cualquier otra cosa no.
    expect(parseTournamentDetailSearch({ created: true })).toEqual({ created: true })
    expect(parseTournamentDetailSearch({ created: 'true' })).toEqual({ created: true })
    expect(parseTournamentDetailSearch({ created: 1 })).toEqual({ created: true })
    expect(parseTournamentDetailSearch({ created: '1' })).toEqual({ created: true })
    expect(parseTournamentDetailSearch({})).toEqual({})
    expect(parseTournamentDetailSearch({ created: 'no' })).toEqual({})
    expect(parseTournamentDetailSearch({ created: false })).toEqual({})
  })
})

describe('?seccion', () => {
  it('guarda la pestaña y descarta lo que no es una sección', () => {
    expect(parseTournamentDetailSearch({ seccion: 'deportistas' })).toEqual({
      seccion: 'deportistas',
    })
    expect(parseTournamentDetailSearch({ seccion: '' })).toEqual({})
    expect(parseTournamentDetailSearch({ seccion: '   ' })).toEqual({})
    expect(parseTournamentDetailSearch({ seccion: 7 })).toEqual({})
  })

  it('al volver con la pestaña en la URL, el torneo abre ahí', async () => {
    mocks.session = session
    mocks.client = detailClient([tournament])

    // Es lo que deja el historial al retroceder desde la ficha de un deportista.
    renderDetail('/panel/torneos/copa-primavera?seccion=deportistas')

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Copa Primavera' })).toBeInTheDocument()
    })
    expect(screen.getByRole('tab', { name: 'Deportistas' })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    expect(screen.getByRole('tab', { name: 'Equipos' })).toHaveAttribute('aria-selected', 'false')
  })

  it('elegir una pestaña la escribe en la URL', async () => {
    mocks.session = session
    mocks.client = detailClient([tournament])

    const { router } = renderDetail()
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Copa Primavera' })).toBeInTheDocument()
    })

    await userEvent.click(screen.getByRole('tab', { name: 'Fixture' }))

    await waitFor(() => {
      expect(router.state.location.search).toEqual({ seccion: 'fixture' })
    })
  })
})

describe('/panel/torneos/$slug', () => {
  beforeEach(() => {
    mocks.session = session
  })

  afterEach(() => {
    cleanup()
    mocks.client = null
  })

  it('muestra el torneo con su estado, sus datos y la puerta de ajuste', async () => {
    mocks.client = detailClient([tournament])

    renderDetail()

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Copa Primavera' })).toBeInTheDocument()
    })

    expect(screen.getByText('Borrador')).toBeInTheDocument()
    expect(screen.getByText(categoryLabel(tournament.category))).toBeInTheDocument()
    expect(screen.getByText(formatLabel(tournament.format))).toBeInTheDocument()
    expect(screen.getByText(dateRangeLabel(tournament.starts_on, tournament.ends_on))).toBeInTheDocument()
    expect(screen.getByText('Pileta del Club')).toBeInTheDocument()
    // El rol ya no se escribe en la línea de datos: la acción de ajuste ocupa su lugar.
    expect(screen.getByRole('button', { name: 'Ajustar' })).toBeInTheDocument()
    // Un borrador no es visible al público: lo dice el ojo cerrado, con su nombre accesible.
    expect(screen.getByRole('img', { name: 'No es visible al público' })).toBeInTheDocument()
    // Sin secciones que todavía no existen: ni tarjetas vacías ni un párrafo que las anuncie.
    expect(screen.queryByRole('heading', { name: /canchas/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: /fixture/i })).not.toBeInTheDocument()
    // Las secciones son pestañas de la cabecera: Equipos existe desde esta entrega.
    expect(screen.getByRole('tab', { name: 'Equipos' })).toBeInTheDocument()
    // La vuelta al panel es navegación discreta, no la acción dominante: además del riel,
    // el contenido tiene su propio enlace de vuelta (en pantalla angosta el riel está cerrado).
    const back = within(screen.getByRole('main')).getByRole('link', { name: 'Torneos' })
    expect(back).toHaveAttribute('href', '/panel')
  })

  it('sin fechas ni sede no inventa datos', async () => {
    mocks.client = detailClient([
      { ...tournament, starts_on: null, ends_on: null, venue: null },
    ])

    renderDetail()

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Copa Primavera' })).toBeInTheDocument()
    })
    expect(screen.getByText('Fecha a confirmar')).toBeInTheDocument()
    expect(screen.getByText('Sin sede')).toBeInTheDocument()
  })

  it('al llegar desde el alta confirma la creación y enfoca el nombre', async () => {
    mocks.client = detailClient([tournament])

    renderDetail('/panel/torneos/copa-primavera?created=true')

    const heading = await screen.findByRole('heading', { name: 'Copa Primavera' })
    expect(screen.getByText('Creamos el torneo.')).toBeInTheDocument()
    await waitFor(() => expect(heading).toHaveFocus())
  })

  it('sin el parámetro de alta no hay confirmación', async () => {
    mocks.client = detailClient([tournament])

    renderDetail()

    await screen.findByRole('heading', { name: 'Copa Primavera' })
    expect(screen.queryByText('Creamos el torneo.')).not.toBeInTheDocument()
  })

  it('un torneo que la vista no devuelve se trata como inexistente', async () => {
    mocks.client = detailClient([])

    renderDetail('/panel/torneos/borrador-ajeno')

    await waitFor(() => {
      expect(screen.getByText('No encontramos ese torneo.')).toBeInTheDocument()
    })
    expect(screen.getByText(/solo lo\s+ven su organizador y el staff/i)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Volver a torneos' })).toHaveAttribute(
      'href',
      '/panel',
    )
    // No se filtra si existe: no hay un "sin permisos" distinto del "no existe".
    expect(screen.queryByText(/sin permisos/i)).not.toBeInTheDocument()
  })

  it('si la consulta falla lo dice y ofrece reintentar', async () => {
    mocks.client = detailClient({ rows: [], error: { message: 'upstream unavailable' } })

    renderDetail()

    await waitFor(() => {
      expect(screen.getByText('No pudimos cargar el torneo.')).toBeInTheDocument()
    })
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeInTheDocument()
    expect(screen.queryByText('No encontramos ese torneo.')).not.toBeInTheDocument()
  })
})
