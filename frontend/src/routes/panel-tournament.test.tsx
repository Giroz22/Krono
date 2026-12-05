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
  time_zone: 'America/Argentina/Buenos_Aires',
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

  it('la estadística abierta viaja con la pestaña y se descarta igual que ella', () => {
    expect(
      parseTournamentDetailSearch({ seccion: 'estadisticas', estadistica: 'faltas' }),
    ).toEqual({ seccion: 'estadisticas', estadistica: 'faltas' })
    expect(parseTournamentDetailSearch({ estadistica: '' })).toEqual({})
    expect(parseTournamentDetailSearch({ estadistica: 7 })).toEqual({})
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

describe('partidos del torneo', () => {
  it('la tabla rotula cada dato del partido', async () => {
    mocks.session = session
    mocks.client = createFakeSupabase({
      tables: {
        my_tournaments: [tournament],
        profiles: [{ id: 'user-ana', display_name: 'Ana', locale: 'es' }],
        platform_admins: [],
        teams: [
          { id: 'team-1', tournament_id: 't1', name: 'Tiburones' },
          { id: 'team-2', tournament_id: 't1', name: 'Delfines' },
          { id: 'team-3', tournament_id: 't1', name: 'Orcas' },
        ],
        // El estado del partido no está guardado: sale de comparar la hora con el reloj. El primero
        // está lejos en el futuro (programado); el segundo debía empezar hace rato (retrasado).
        match_overview: [
          {
            id: 'match-1',
            tournament_id: 't1',
            clock_state: 'idle',
            home_team_id: 'team-1',
            away_team_id: 'team-2',
            home_label: null,
            away_label: null,
            home_source_match_id: null,
            away_source_match_id: null,
            home_score: null,
            away_score: null,
            elapsed_ms: 0,
            period: 1,
            scheduled_at: '2099-03-14T09:00:00',
            scheduled_at_utc: '2099-03-14T12:00:00+00:00',
            starts_soon_at: '2099-03-14T11:45:00+00:00',
            late_at: '2099-03-14T12:05:00+00:00',
            tournament_time_zone: 'America/Argentina/Buenos_Aires',
            started_at: null,
            finished_at: null,
            court_id: null,
            court_name: 'Piscina 1',
            group_name: 'A',
            phase: 'group',
            round: 1,
            slot: 1,
          },
          {
            id: 'match-2',
            tournament_id: 't1',
            clock_state: 'idle',
            home_team_id: 'team-2',
            away_team_id: 'team-3',
            home_label: null,
            away_label: null,
            home_source_match_id: null,
            away_source_match_id: null,
            home_score: null,
            away_score: null,
            elapsed_ms: 0,
            period: 1,
            scheduled_at: '2020-03-14T09:00:00',
            scheduled_at_utc: '2020-03-14T12:00:00+00:00',
            starts_soon_at: '2020-03-14T11:45:00+00:00',
            late_at: '2020-03-14T12:05:00+00:00',
            tournament_time_zone: 'America/Argentina/Buenos_Aires',
            started_at: null,
            finished_at: null,
            court_id: null,
            court_name: 'Piscina 2',
            group_name: 'A',
            phase: 'group',
            round: 1,
            slot: 2,
          },
        ],
      },
    })

    renderDetail()

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Copa Primavera' })).toBeInTheDocument()
    })

    // El apartado arranca en Partidos: cada columna dice qué dato se está mirando.
    for (const column of ['Partido', 'Fase', 'Marcador', 'Estado', 'Horario']) {
      expect(await screen.findByRole('columnheader', { name: column })).toBeInTheDocument()
    }

    // El cruce es la salida de la fila; fase, estado y horario se leen en sus columnas.
    const row = (await screen.findByRole('link', { name: /Tiburones/ })).closest('tr')
    expect(row).not.toBeNull()
    expect(row).toHaveTextContent('Delfines')
    expect(row).toHaveTextContent('Grupo A · Fecha 1')
    expect(row).toHaveTextContent('Programado')
    expect(row).toHaveTextContent('Piscina 1')

    // El que debía empezar hace rato lo dice sin que nadie lo haya marcado a mano.
    const delayed = (await screen.findByRole('link', { name: /Orcas/ })).closest('tr')
    expect(delayed).not.toBeNull()
    expect(delayed).toHaveTextContent('Retrasado')
  })
})

describe('partidos de un torneo personalizado', () => {
  it('la fase se llama por lo que es: un cruce armado a mano', async () => {
    mocks.session = session
    mocks.client = createFakeSupabase({
      tables: {
        my_tournaments: [{ ...tournament, format: 'custom' }],
        profiles: [{ id: 'user-ana', display_name: 'Ana', locale: 'es' }],
        platform_admins: [],
        teams: [
          { id: 'team-1', tournament_id: 't1', name: 'Tiburones' },
          { id: 'team-2', tournament_id: 't1', name: 'Delfines' },
        ],
        match_overview: [
          {
            id: 'match-1',
            tournament_id: 't1',
            clock_state: 'idle',
            home_team_id: 'team-1',
            away_team_id: 'team-2',
            home_label: null,
            away_label: null,
            home_source_match_id: null,
            away_source_match_id: null,
            home_score: null,
            away_score: null,
            elapsed_ms: 0,
            period: 1,
            scheduled_at: '2026-03-14T09:00:00',
            started_at: null,
            finished_at: null,
            court_id: null,
            court_name: 'Piscina 1',
            group_name: null,
            phase: 'custom',
            round: 1,
            slot: 4,
          },
        ],
      },
    })

    renderDetail()

    const row = (await screen.findByRole('link', { name: /Tiburones/ })).closest('tr')
    expect(row).not.toBeNull()
    // Un cruce personalizado no tiene serie: decir «Todos contra todos» sería mentir.
    expect(row).toHaveTextContent('Personalizado · Fecha 1')
    expect(row).not.toHaveTextContent('Todos contra todos')
  })

  it('el número del cruce y su origen se leen en la fila', async () => {
    mocks.session = session
    mocks.client = createFakeSupabase({
      tables: {
        my_tournaments: [{ ...tournament, format: 'custom' }],
        profiles: [{ id: 'user-ana', display_name: 'Ana', locale: 'es' }],
        platform_admins: [],
        teams: [{ id: 'team-2', tournament_id: 't1', name: 'Delfines' }],
        match_overview: [
          {
            id: 'match-7',
            tournament_id: 't1',
            clock_state: 'idle',
            // El local ya se resolvió a un equipo; el visitante espera el 1º del Grupo A.
            home_team_id: 'team-2',
            away_team_id: null,
            home_label: null,
            away_label: null,
            home_source_match_id: null,
            away_source_match_id: null,
            home_source_group_id: null,
            home_source_group_position: null,
            home_source_group_title: null,
            away_source_group_id: 'group-1',
            away_source_group_position: 1,
            away_source_group_title: 'Grupo A',
            home_score: null,
            away_score: null,
            elapsed_ms: 0,
            period: 1,
            scheduled_at: null,
            started_at: null,
            finished_at: null,
            court_id: null,
            court_name: null,
            group_name: null,
            phase: 'custom',
            round: 3,
            slot: 1,
            custom_number: 7,
            custom_group_id: 'group-1',
            custom_group_title: 'Grupo A',
            title: null,
          },
        ],
      },
    })

    renderDetail()

    const row = (await screen.findByRole('link', { name: /Delfines/ })).closest('tr')
    expect(row).not.toBeNull()
    // El número es la identidad del cruce en la mesa y en el mapa.
    expect(row).toHaveTextContent('#7 · Delfines — 1º Grupo A')
    // En la fase, el agrupador ubica el cruce en el cuadro sin repetir la fecha dos veces.
    expect(row).toHaveTextContent('Personalizado · Grupo A · Fecha 3')
  })
})

describe('estadísticas del torneo', () => {
  const statsPlayer = {
    id: 'p1',
    tournament_id: 't1',
    team_id: 'team-1',
    first_name: 'Ana',
    last_name: 'Gómez',
    cap_number: 7,
    is_captain: false,
    is_vice_captain: false,
    status: 'enabled',
    photo_path: null,
    user_id: null,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  }

  function statsClient(): FakeSupabase {
    return createFakeSupabase({
      tables: {
        my_tournaments: [tournament],
        profiles: [{ id: 'user-ana', display_name: 'Ana', locale: 'es' }],
        platform_admins: [],
        teams: [{ id: 'team-1', tournament_id: 't1', name: 'Tiburones', photo_path: null }],
        players: [statsPlayer],
        player_tournament_stats: [
          { player_id: 'p1', tournament_id: 't1', goals: 3, fouls: 1, expulsions: 0 },
        ],
        team_tournament_stats: [
          { team_id: 'team-1', tournament_id: 't1', goals_for: 3, goals_against: 1, fouls: 1 },
        ],
      },
    })
  }

  it('cada estadística tiene su sub-barra y su tabla rotulada', async () => {
    mocks.session = session
    mocks.client = statsClient()

    renderDetail('/panel/torneos/copa-primavera?seccion=estadisticas')

    const bar = await screen.findByRole('tablist', { name: 'Estadísticas del torneo' })
    const tabs = within(bar).getAllByRole('tab')
    expect(tabs.map((tab) => tab.textContent)).toEqual([
      'Goleadores',
      'Faltas y expulsiones',
      'Valla menos vencida',
    ])
    expect(within(bar).getByRole('tab', { name: 'Goleadores' })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    // Cada apartado lleva su icono: la palabra sola no distingue a quién se le está mirando.
    for (const tab of tabs) expect(tab.querySelector('svg')).not.toBeNull()

    // Una tabla por estadística, con las mismas columnas rotuladas que el resto del torneo.
    const panel = screen.getByRole('tabpanel', { name: 'Goleadores' })
    for (const column of ['Foto', 'Deportista', 'Equipo', 'Gorro', 'Goles']) {
      expect(within(panel).getByRole('columnheader', { name: column })).toBeInTheDocument()
    }
    expect(within(panel).getByRole('link', { name: /Ana Gómez/ })).toBeInTheDocument()
    expect(within(panel).getByRole('row', { name: /Ana Gómez/ })).toHaveTextContent('3')
  })

  it('faltas y expulsiones se leen en una sola tabla, una columna cada una', async () => {
    mocks.session = session
    mocks.client = statsClient()

    renderDetail('/panel/torneos/copa-primavera?seccion=estadisticas&estadistica=disciplina')

    const panel = await screen.findByRole('tabpanel', { name: 'Faltas y expulsiones' })
    for (const column of ['Faltas', 'Expulsiones']) {
      expect(within(panel).getByRole('columnheader', { name: column })).toBeInTheDocument()
    }

    const row = within(panel).getByRole('row', { name: /Ana Gómez/ })
    // Los dos últimos números de la fila: faltas y expulsiones, en ese orden.
    expect(
      within(row)
        .getAllByRole('cell')
        .slice(-2)
        .map((cell) => cell.textContent),
    ).toEqual(['1', '0'])
  })

  it('cambiar de estadística la escribe en la URL y cambia la tabla', async () => {
    mocks.session = session
    mocks.client = statsClient()

    const { router } = renderDetail('/panel/torneos/copa-primavera?seccion=estadisticas')
    const bar = await screen.findByRole('tablist', { name: 'Estadísticas del torneo' })

    await userEvent.click(within(bar).getByRole('tab', { name: 'Valla menos vencida' }))

    await waitFor(() => {
      expect(router.state.location.search).toEqual({
        seccion: 'estadisticas',
        estadistica: 'valla',
      })
    })
    const panel = screen.getByRole('tabpanel', { name: 'Valla menos vencida' })
    expect(within(panel).getByRole('columnheader', { name: 'A favor' })).toBeInTheDocument()
    expect(within(panel).getByRole('columnheader', { name: 'En contra' })).toBeInTheDocument()
    expect(within(panel).getByRole('row', { name: /Tiburones/ })).toHaveTextContent('1')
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
    // La visibilidad se dice con el ojo y su palabra, al lado del nombre: en borrador todavía no
    // es efectiva, así que se anuncia en futuro.
    expect(screen.getByText('Será privado')).toBeInTheDocument()
    // Sin secciones que todavía no existen: ni tarjetas vacías ni un párrafo que las anuncie.
    expect(screen.queryByRole('heading', { name: /canchas/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: /fixture/i })).not.toBeInTheDocument()
    // Las secciones son pestañas de la cabecera: Equipos existe desde esta entrega.
    expect(screen.getByRole('tab', { name: 'Equipos' })).toBeInTheDocument()
    // La vuelta al panel es navegación discreta, no la acción dominante: además del riel,
    // el contenido tiene su propio enlace de vuelta (en pantalla angosta el riel está cerrado).
    const back = within(screen.getByRole('main')).getByRole('link', { name: 'Volver' })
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
