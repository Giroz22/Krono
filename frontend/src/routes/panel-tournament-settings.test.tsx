import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { PanelLayout } from '@/routes/panel'
import { PanelTournamentPage } from '@/routes/panel-tournament'
import type { MyTournament } from '@/features/panel/data'
import { createFakeSupabase, type FakeSupabase, type TableResponse } from '@/test/fakeSupabase'
import { renderRoute } from '@/test/renderRoute'

/**
 * Configuración del torneo dentro de la ventana de edición, por secciones: publicar, abrir la
 * inscripción con fecha límite, elegir quién arma los equipos y crear los dos links.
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

function settingsClient(
  row: MyTournament = tournament,
  rpcs: Record<string, { data?: unknown; error?: unknown }> = {},
  tables: Record<string, TableResponse> = {},
): FakeSupabase {
  return createFakeSupabase({
    tables: {
      my_tournaments: [row],
      teams: [],
      tournament_invites: [],
      tournament_staff: [],
      profiles: [{ id: 'user-ana', display_name: 'Ana' }],
      ...tables,
    },
    rpcs: {
      update_tournament_settings: { data: row },
      create_invite: {
        data: {
          id: 'inv-1',
          tournament_id: 't1',
          kind: 'staff',
          role: 'scorer',
          token: 'a'.repeat(32),
          created_by: 'user-ana',
          created_at: '2026-01-01T00:00:00Z',
          expires_on: null,
          revoked_at: null,
        },
      },
      ...rpcs,
    },
  })
}

/** Abre la ventana de edición desde el detalle del torneo. */
async function renderEdit() {
  renderRoute(
    {
      panelLayout: <PanelLayout />,
      panel: <p>mis torneos</p>,
      panelTournament: <PanelTournamentPage />,
    },
    '/panel/torneos/copa-primavera',
  )
  await userEvent.click(await screen.findByRole('button', { name: 'Ajustar' }))
  await screen.findByRole('dialog', { name: 'Editar torneo' })
}

/** Cambia de sección dentro de la ventana. */
async function openSection(label: 'Datos' | 'Accesos' | 'Fixture') {
  const dialog = screen.getByRole('dialog', { name: 'Editar torneo' })
  await userEvent.click(within(dialog).getByRole('tab', { name: label }))
}

describe('configuración del torneo', () => {
  beforeEach(() => {
    mocks.session = session
    mocks.client = settingsClient()
  })

  afterEach(() => {
    cleanup()
    mocks.client = null
  })

  it('la visibilidad se cambia aparte del estado', async () => {
    const client = settingsClient(tournament, {
      set_tournament_public: { data: { ...tournament, is_public: true } },
    })
    mocks.client = client

    await renderEdit()
    // Publicación e inscripción viven en Datos: ya no hay sección «Inscripción».
    await openSection('Datos')

    const panel = await screen.findByRole('region', { name: 'Publicación e inscripción' })
    // El botón dice el paso siguiente («hacer público» o «hacer privado») y es el único del panel.
    const [toggle] = within(panel).getAllByRole('button')
    await userEvent.click(toggle!)

    await waitFor(() => {
      expect(client.rpcCalls.some((call) => call.name === 'set_tournament_public')).toBe(true)
    })
    expect(
      client.rpcCalls.find((call) => call.name === 'set_tournament_public')?.args,
    ).toMatchObject({ p_id: 't1', p_is_public: true })
  })

  it('el estado sólo ofrece los pasos del ciclo de vida', async () => {
    mocks.client = settingsClient()

    await renderEdit()
    await openSection('Datos')

    const panel = await screen.findByRole('region', { name: 'Publicación e inscripción' })
    const select = within(panel).getByLabelText('Estado') as HTMLSelectElement
    const option = (value: string) =>
      select.querySelector(`option[value="${value}"]`) as HTMLOptionElement

    // Desde borrador se puede publicar o cancelar; saltar a en curso o a finalizado, no.
    expect(option('published').disabled).toBe(false)
    expect(option('cancelled').disabled).toBe(false)
    expect(option('in_progress').disabled).toBe(true)
    expect(option('finished').disabled).toBe(true)
  })

  it('en borrador la visibilidad se anuncia como futura', async () => {
    mocks.client = settingsClient()

    await renderEdit()
    await openSection('Datos')

    const panel = await screen.findByRole('region', { name: 'Publicación e inscripción' })
    expect(within(panel).getByText('Será privado')).toBeInTheDocument()
  })

  it('abrir la inscripción guarda la ventana sin perder el modo de equipos', async () => {
    const client = settingsClient()
    mocks.client = client

    await renderEdit()
    await openSection('Datos')

    await userEvent.click(await screen.findByRole('button', { name: 'Abierta' }))

    await waitFor(() => {
      expect(client.rpcCalls.some((call) => call.name === 'update_tournament_settings')).toBe(true)
    })
    expect(
      client.rpcCalls.find((call) => call.name === 'update_tournament_settings')?.args,
    ).toMatchObject({
      p_id: 't1',
      p_registration_open: true,
      p_team_mode: 'organizer',
    })
  })

  it('elegir que se anoten solos cambia el modo de equipos', async () => {
    const client = settingsClient()
    mocks.client = client

    await renderEdit()
    // Quién arma los equipos se movió a Fixture.
    await openSection('Fixture')

    await userEvent.click(await screen.findByRole('button', { name: 'Se anotan solos' }))

    await waitFor(() => {
      expect(
        client.rpcCalls.find((call) => call.name === 'update_tournament_settings')?.args,
      ).toMatchObject({ p_team_mode: 'delegate' })
    })
  })

  it('muestra quiénes son staff, con su rol', async () => {
    // El nombre viene del embed con `profiles`: es lo único visible de otra cuenta.
    mocks.client = settingsClient(tournament, {}, {
      tournament_staff: [
        {
          tournament_id: 't1',
          profile_id: 'user-beto',
          role: 'scorer',
          profiles: { display_name: 'Beto' },
        },
        {
          tournament_id: 't1',
          profile_id: 'user-caro',
          role: 'registrar',
          profiles: { display_name: 'Caro' },
        },
      ],
    })

    await renderEdit()
    await openSection('Accesos')

    const list = await screen.findByRole('list', { name: 'Staff del torneo' })
    expect(within(list).getByText('Beto')).toBeInTheDocument()
    expect(within(list).getByText('Anotador')).toBeInTheDocument()
    expect(within(list).getByText('Caro')).toBeInTheDocument()
    expect(within(list).getByText('Registrador')).toBeInTheDocument()
  })

  it('sin staff, lo dice en una línea', async () => {
    mocks.client = settingsClient()

    await renderEdit()
    await openSection('Accesos')

    expect(await screen.findByText('Sin staff todavía.')).toBeInTheDocument()
  })

  it('en formato personalizado el fixture no se genera: se arma a mano', async () => {
    mocks.client = settingsClient({ ...tournament, format: 'custom' })

    await renderEdit()
    await openSection('Fixture')

    expect(
      await screen.findByText(
        'En formato personalizado el cuadro se arma a mano desde la pestaña Fixture.',
      ),
    ).toBeInTheDocument()
    // Ofrecer un botón que la base va a rechazar (KR043) es peor que no ofrecerlo.
    expect(screen.queryByRole('button', { name: /Generar fixture|Regenerar fixture/ })).toBeNull()
  })

  it('en los formatos automáticos el fixture se genera', async () => {
    mocks.client = settingsClient()

    await renderEdit()
    await openSection('Fixture')

    expect(await screen.findByRole('button', { name: 'Generar fixture' })).toBeInTheDocument()
  })

  it('pasar a personalizado guarda el formato y deja el cuadro editable', async () => {
    const client = settingsClient(tournament)
    mocks.client = client

    await renderEdit()
    await openSection('Fixture')

    const region = await screen.findByRole('region', { name: 'Formato del torneo' })
    await userEvent.selectOptions(within(region).getByLabelText('Formato'), 'custom')

    await waitFor(() => {
      expect(client.rpcCalls.some((call) => call.name === 'update_tournament')).toBe(true)
    })
    expect(
      client.rpcCalls.find((call) => call.name === 'update_tournament')?.args,
    ).toMatchObject({ p_id: 't1', p_format: 'custom' })
  })

  it('salir del personalizado con cruces se explica sin código', async () => {
    mocks.client = settingsClient({ ...tournament, format: 'custom' }, {
      update_tournament: { error: { code: 'KR048', message: 'format_needs_empty_fixture' } },
    })

    await renderEdit()
    await openSection('Fixture')

    const region = await screen.findByRole('region', { name: 'Formato del torneo' })
    await userEvent.selectOptions(within(region).getByLabelText('Formato'), 'round_robin')

    expect(
      await screen.findByText(
        'Para pasar a un formato automático, primero borrá los cruces personalizados.',
      ),
    ).toBeInTheDocument()
  })

  it('crea el link de staff con su RPC', async () => {
    const client = settingsClient()
    mocks.client = client

    await renderEdit()
    await openSection('Accesos')

    await userEvent.click(await screen.findByRole('button', { name: 'Crear link de staff' }))

    await waitFor(() => {
      expect(client.rpcCalls.some((call) => call.name === 'create_invite')).toBe(true)
    })
    expect(client.rpcCalls.find((call) => call.name === 'create_invite')?.args).toMatchObject({
      p_tournament_id: 't1',
      p_kind: 'staff',
      p_role: 'scorer',
    })
  })
})
