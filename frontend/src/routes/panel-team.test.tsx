import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { PanelTeamPage } from '@/routes/panel-team'
import { TeamScreen } from '@/features/teams/TeamScreen'
import { createFakeSupabase, type FakeSupabase } from '@/test/fakeSupabase'
import { renderRoute } from '@/test/renderRoute'

/**
 * Página del equipo: banner, plantel y las puertas del autoservicio.
 *
 * El editor vive acá y no en una ventana sobre la lista. Lo que se prueba es que cada rol ve lo
 * que la base le permite: nombre, imágenes y gorro para quien administra el equipo, lectura para
 * el resto, y nada cuando el torneo ya terminó.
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

const team = {
  id: 'team-1',
  tournament_id: 't1',
  name: 'Tiburones',
  delegate_id: null,
  photo_path: null,
  banner_path: null,
  created_by: 'user-ana',
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
}

const ana = {
  id: 'player-1',
  tournament_id: 't1',
  team_id: 'team-1',
  first_name: 'Ana',
  last_name: 'Gómez',
  nickname: 'Pulpo',
  cap_number: 4,
  category: 'Elite Femenina',
  profiles: { display_name: 'Ana Gómez', avatar_path: 'user-ana/face.png' },
  is_captain: true,
  is_vice_captain: false,
  status: 'enabled',
  user_id: null,
  photo_path: null,
  banner_path: null,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
}

function teamClient(
  role = 'captain',
  status: 'published' | 'finished' = 'published',
  photoPath: string | null = null,
): FakeSupabase {
  return createFakeSupabase({
    tables: {
      teams: [{ ...team, photo_path: photoPath }],
      players: [ana],
      my_teams: [
        {
          id: 'team-1',
          tournament_id: 't1',
          name: 'Tiburones',
          photo_path: photoPath,
          banner_path: null,
          tournament_slug: 'copa-primavera',
          tournament_name: 'Copa Primavera',
          tournament_status: status,
          my_role: role,
        },
      ],
      tournaments: [
        { id: 't1', slug: 'copa-primavera', name: 'Copa Primavera', status, is_public: true },
      ],
    },
    rpcs: {
      update_team: { data: { ...team, name: 'Tiburones Azules' } },
      set_player_cap: { data: ana },
      delete_team: { data: null },
      create_player: { data: ana },
      update_player: { data: ana },
      update_team_player: { data: ana },
      delete_player: { data: null },
      set_team_photo: { data: { ...team, photo_path: null } },
    },
  })
}

function renderTeam() {
  return renderRoute(
    {
      panel: <p>mis torneos</p>,
      panelTeam: <PanelTeamPage />,
    },
    '/panel/equipos/team-1',
  )
}

/** La misma pantalla en la consulta pública: `scope` es lo único que cambia. */
function renderPublicTeam(profileId: string | null = null) {
  return renderRoute(
    {
      publicTeam: (
        <TeamScreen
          teamId="team-1"
          scope={profileId ? 'panel' : 'public'}
          profileId={profileId}
        />
      ),
    },
    '/torneos/copa-primavera/equipos/team-1',
  )
}

describe('página del equipo', () => {
  beforeEach(() => {
    mocks.session = session
    mocks.client = teamClient()
  })

  afterEach(() => {
    cleanup()
    mocks.client = null
  })

  it('muestra el plantel y el rol de quien mira', async () => {
    renderTeam()

    expect(await screen.findByRole('heading', { name: 'Tiburones' })).toBeInTheDocument()
    expect(screen.getByText('Ana Gómez')).toBeInTheDocument()
    // El rol de quien mira y la marca del capitán en el plantel dicen lo mismo con la misma palabra.
    expect(screen.getAllByText('Capitán').length).toBeGreaterThan(0)
    // El botón de editar espera el estado del torneo: con el torneo abierto, está.
    expect(await screen.findByText('Copa Primavera')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Renombrar el equipo' })).toBeInTheDocument()
  })

  it('el plantel se lee como tabla, con el deportista, el gorro y su foto', async () => {
    renderTeam()

    const table = await screen.findByRole('table', {
      name: /Plantel del equipo con el gorro/,
    })
    expect(table).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'Deportista' })).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'Gorro' })).toBeInTheDocument()
    // La columna de la foto es una acción: aparece cuando el torneo ya dijo que se puede editar.
    expect(await screen.findByRole('columnheader', { name: 'Foto' })).toBeInTheDocument()
    // El nombre lleva a la ficha del deportista, que es donde están sus números.
    expect(screen.getByRole('link', { name: 'Ana Gómez' })).toBeInTheDocument()
    // Las dos imágenes del equipo se cambian desde la cabecera: el lápiz del banner y el broche
    // sobre la foto, igual que en la ficha del deportista.
    expect(screen.getByRole('button', { name: 'Cambiar la imagen del equipo' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cambiar la foto del equipo' })).toBeInTheDocument()
  })

  it('el público no ve un solo control, y el plantel no ofrece columna de foto', async () => {
    renderPublicTeam()

    expect(await screen.findByRole('heading', { name: 'Tiburones' })).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'Gorro' })).toBeInTheDocument()
    expect(screen.queryByRole('columnheader', { name: 'Foto' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Cambiar la foto del equipo' })).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Cambiar la imagen del equipo' }),
    ).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Ana Gómez' })).not.toBeInTheDocument()
  })

  it('la foto del equipo se puede quitar', async () => {
    const client = teamClient('organizer', 'published', 'team-1/foto.png')
    mocks.client = client

    renderTeam()

    await userEvent.click(await screen.findByRole('button', { name: 'Quitar la foto del equipo' }))

    await waitFor(() => {
      expect(client.rpcCalls.some((call) => call.name === 'set_team_photo')).toBe(true)
    })
    expect(client.rpcCalls.find((call) => call.name === 'set_team_photo')?.args).toMatchObject({
      p_team_id: 'team-1',
      p_path: '',
    })
  })

  it('el nombre del equipo se corrige desde su página', async () => {
    const client = teamClient('captain')
    mocks.client = client

    renderTeam()

    await userEvent.click(await screen.findByRole('button', { name: 'Renombrar el equipo' }))
    const field = screen.getByLabelText('Nombre del equipo')
    await userEvent.clear(field)
    await userEvent.type(field, 'Tiburones Azules')
    await userEvent.click(screen.getByRole('button', { name: 'Guardar nombre' }))

    await waitFor(() => {
      expect(client.rpcCalls.some((call) => call.name === 'update_team')).toBe(true)
    })
    expect(client.rpcCalls.find((call) => call.name === 'update_team')?.args).toMatchObject({
      p_team_id: 'team-1',
      p_name: 'Tiburones Azules',
    })
  })

  it('el gorro se edita en la fila del plantel', async () => {
    const client = teamClient('captain')
    mocks.client = client

    renderTeam()

    const cap = await screen.findByLabelText('Gorro de Ana Gómez')
    await userEvent.clear(cap)
    await userEvent.type(cap, '9')
    await userEvent.tab()

    await waitFor(() => {
      expect(client.rpcCalls.some((call) => call.name === 'set_player_cap')).toBe(true)
    })
    expect(client.rpcCalls.find((call) => call.name === 'set_player_cap')?.args).toMatchObject({
      p_player_id: 'player-1',
      p_cap_number: 9,
    })
  })

  it('solo el organizador puede eliminar el equipo', async () => {
    const client = teamClient('organizer')
    mocks.client = client

    renderTeam()

    await userEvent.click(await screen.findByRole('button', { name: /Eliminar equipo/ }))
    await userEvent.click(screen.getByRole('button', { name: /Confirmar baja/ }))

    await waitFor(() => {
      expect(client.rpcCalls.some((call) => call.name === 'delete_team')).toBe(true)
    })
  })

  it('una jugadora ve el plantel sin controles', async () => {
    mocks.client = teamClient('player')

    renderTeam()

    expect(await screen.findByRole('heading', { name: 'Tiburones' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Renombrar el equipo' })).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Gorro de Ana Gómez')).not.toBeInTheDocument()
    // Sin permiso de edición no hay broche: la foto se lee, no se cambia.
    expect(screen.queryByRole('button', { name: 'Cambiar la foto del equipo' })).not.toBeInTheDocument()
  })

  it('la ficha pública con sesión de organizador ofrece la edición', async () => {
    mocks.client = teamClient('organizer')

    renderPublicTeam('user-ana')

    expect(await screen.findByRole('heading', { name: 'Tiburones' })).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: 'Renombrar el equipo' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cambiar la imagen del equipo' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Agregar deportista' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Editar Ana' })).toBeInTheDocument()
  })

  it('el organizador agrega un deportista al plantel desde el equipo', async () => {
    const client = teamClient('organizer')
    mocks.client = client

    renderTeam()

    await userEvent.click(await screen.findByRole('button', { name: 'Agregar deportista' }))
    // El formulario abre en el equipo que se está mirando, no en «Sin equipo».
    expect(screen.getByLabelText('Equipo')).toHaveValue('team-1')

    await userEvent.type(screen.getByLabelText('Nombre'), 'Bruno')
    await userEvent.type(screen.getByLabelText('Apellido'), 'Sosa')
    await userEvent.selectOptions(screen.getByLabelText('Categoría'), 'Sub 19 Masculina')
    // El gorro queda vacío: el equipo se arma antes de saber los números.
    await userEvent.click(screen.getByRole('button', { name: 'Agregar' }))

    await waitFor(() => {
      expect(client.rpcCalls.some((call) => call.name === 'create_player')).toBe(true)
    })
    expect(client.rpcCalls.find((call) => call.name === 'create_player')?.args).toMatchObject({
      p_tournament_id: 't1',
      p_team_id: 'team-1',
      p_first_name: 'Bruno',
      p_cap_number: null,
      p_category: 'Sub 19 Masculina',
    })
  })

  it('el gorro se puede dejar pendiente desde la fila del plantel', async () => {
    const client = teamClient('organizer')
    mocks.client = client

    renderTeam()

    const cap = await screen.findByLabelText('Gorro de Ana Gómez')
    await userEvent.clear(cap)
    await userEvent.tab()

    await waitFor(() => {
      expect(client.rpcCalls.some((call) => call.name === 'set_player_cap')).toBe(true)
    })
    expect(client.rpcCalls.find((call) => call.name === 'set_player_cap')?.args).toMatchObject({
      p_player_id: 'player-1',
      p_cap_number: null,
    })
  })

  it('el organizador corrige el nombre del deportista desde su equipo', async () => {
    const client = teamClient('organizer')
    mocks.client = client

    renderTeam()

    await userEvent.click(await screen.findByRole('button', { name: 'Editar Ana' }))
    const dialog = await screen.findByRole('dialog', { name: 'Ana Gómez' })
    await userEvent.click(within(dialog).getByRole('button', { name: 'Editar deportista' }))

    const name = screen.getByLabelText('Nombre')
    await userEvent.clear(name)
    await userEvent.type(name, 'Ana María')
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }))

    await waitFor(() => {
      expect(client.rpcCalls.some((call) => call.name === 'update_player')).toBe(true)
    })
    expect(client.rpcCalls.find((call) => call.name === 'update_player')?.args).toMatchObject({
      p_player_id: 'player-1',
      p_team_id: 'team-1',
      p_first_name: 'Ana María',
      p_category: 'Elite Femenina',
    })
  })

  it('el organizador da de baja a un deportista del plantel', async () => {
    const client = teamClient('organizer')
    mocks.client = client

    renderTeam()

    await userEvent.click(await screen.findByRole('button', { name: 'Editar Ana' }))
    const dialog = await screen.findByRole('dialog', { name: 'Ana Gómez' })
    await userEvent.click(within(dialog).getByRole('button', { name: 'Eliminar del torneo' }))
    await userEvent.click(within(dialog).getByRole('button', { name: 'Confirmar baja' }))

    await waitFor(() => {
      expect(client.rpcCalls.some((call) => call.name === 'delete_player')).toBe(true)
    })
    expect(client.rpcCalls.find((call) => call.name === 'delete_player')?.args).toMatchObject({
      p_player_id: 'player-1',
    })
  })

  it('el capitán edita los datos del plantel pero no da de alta ni de baja', async () => {
    const client = teamClient('captain')
    mocks.client = client

    renderTeam()

    expect(await screen.findByRole('heading', { name: 'Tiburones' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Agregar deportista' })).not.toBeInTheDocument()
    // El gorro y la foto son del autoservicio; el lápiz abre la corrección del equipo.
    expect(await screen.findByLabelText('Gorro de Ana Gómez')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Editar Ana' }))
    const dialog = await screen.findByRole('dialog', { name: 'Ana Gómez' })
    expect(within(dialog).queryByText('Eliminar del torneo')).not.toBeInTheDocument()

    await userEvent.click(within(dialog).getByRole('button', { name: 'Editar deportista' }))
    const name = screen.getByLabelText('Nombre')
    await userEvent.clear(name)
    await userEvent.type(name, 'Ana María')
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }))

    await waitFor(() => {
      expect(client.rpcCalls.some((call) => call.name === 'update_team_player')).toBe(true)
    })
    expect(
      client.rpcCalls.find((call) => call.name === 'update_team_player')?.args,
    ).toMatchObject({
      p_player_id: 'player-1',
      p_first_name: 'Ana María',
      p_category: 'Elite Femenina',
    })
    expect(client.rpcCalls.some((call) => call.name === 'update_player')).toBe(false)
  })

  it('un torneo terminado ya no se edita', async () => {
    mocks.client = teamClient('organizer', 'finished')

    renderTeam()

    expect(await screen.findByRole('heading', { name: 'Tiburones' })).toBeInTheDocument()
    // El estado del torneo llega con su nombre en la línea de datos: recién ahí se sabe que cerró.
    expect(await screen.findByText('Copa Primavera')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Renombrar el equipo' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Eliminar equipo/ })).not.toBeInTheDocument()
    // El plantel tampoco: ni alta ni edición ni baja.
    expect(screen.queryByRole('button', { name: 'Agregar deportista' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Editar Ana' })).not.toBeInTheDocument()
    // Un torneo cerrado ya no cambia imágenes: ni banner ni foto.
    expect(
      screen.queryByRole('button', { name: 'Cambiar la imagen del equipo' }),
    ).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Cambiar la foto del equipo' })).not.toBeInTheDocument()
  })
})
