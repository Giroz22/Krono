import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { PanelLayout } from '@/routes/panel'
import { PanelTournamentPage } from '@/routes/panel-tournament'
import { createFakeSupabase, type FakeSupabase } from '@/test/fakeSupabase'
import { renderRoute } from '@/test/renderRoute'

/**
 * Edición de un torneo: el formulario arranca cargado, guarda contra `update_tournament` y vuelve
 * al detalle con la confirmación. La pantalla no decide permisos sola: `my_role` abre la puerta y
 * la base la vuelve a cerrar con la RPC.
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

function editClient(
  rows: Record<string, unknown>[],
  rpc: { data?: unknown; error?: unknown } = { data: tournament },
): FakeSupabase {
  return createFakeSupabase({
    tables: { my_tournaments: rows, profiles: [{ id: 'user-ana', display_name: 'Ana' }] },
    rpcs: { update_tournament: rpc },
  })
}

/** Abre la ventana de edición desde el detalle. */
async function renderEdit() {
  renderRoute(
    {
      panelLayout: <PanelLayout />,
      panel: <p>mis torneos</p>,
      panelTournament: <PanelTournamentPage />,
    },
    '/panel/torneos/copa-primavera',
  )
  await userEvent.click(await screen.findByRole('button', { name: 'Cambiar la imagen del torneo' }))
  return screen.findByRole('dialog', { name: 'Editar torneo' })
}

describe('edición de un torneo', () => {
  beforeEach(() => {
    mocks.session = session
    mocks.client = editClient([tournament])
  })

  afterEach(() => {
    cleanup()
    mocks.client = null
  })

  it('arranca con los datos del torneo cargados, en una ventana', async () => {
    const dialog = await renderEdit()

    await waitFor(() => {
      expect(within(dialog).getByLabelText('Nombre del torneo')).toHaveValue('Copa Primavera')
    })
    // Editar se guarda solo: no hay botón de guardar ni de cancelar.
    expect(within(dialog).queryByRole('button', { name: 'Guardar cambios' })).toBeNull()
    expect(within(dialog).getByText('Se guarda solo')).toBeInTheDocument()
    expect(within(dialog).getByLabelText('Categoría')).toHaveValue('mixed')
    expect(within(dialog).getByLabelText('Sede')).toHaveValue('Pileta del Club')
    // Formato y fechas viven en Fixture: definen el cuadro y su calendario, no el formulario.
  })

  it('guarda los cambios solo, con la RPC de edición', async () => {
    const client = editClient([tournament], {
      data: { ...tournament, name: 'Copa de Otoño' },
    })
    mocks.client = client

    const dialog = await renderEdit()

    const name = within(dialog).getByLabelText('Nombre del torneo')
    await userEvent.clear(name)
    await userEvent.type(name, 'Copa de Otoño')

    await waitFor(() => {
      expect(client.rpcCalls).toHaveLength(1)
    })
    const call = client.rpcCalls[0]
    expect(call?.name).toBe('update_tournament')
    expect(call?.args).toMatchObject({
      p_id: 't1',
      p_name: 'Copa de Otoño',
      p_category: 'mixed',
      p_format: 'groups_playoff',
      p_starts_on: '2027-03-14',
      p_ends_on: '2027-03-15',
      p_venue: 'Pileta del Club',
    })
    // Ni el estado ni el dueño se mandan: no se editan por esta vía.
    expect(Object.keys(call?.args ?? {})).not.toContain('p_status')
    expect(Object.keys(call?.args ?? {})).not.toContain('p_owner_id')

    // La confirmación aparece sobre el propio formulario: la ventana no se cierra.
    expect(await screen.findByText('Guardado.')).toBeInTheDocument()
  })

  it('un torneo que la persona no administra no ofrece la edición', async () => {
    mocks.client = editClient([{ ...tournament, my_role: 'scorer' }])

    renderRoute(
      {
        panelLayout: <PanelLayout />,
        panel: <p>mis torneos</p>,
        panelTournament: <PanelTournamentPage />,
      },
      '/panel/torneos/copa-primavera',
    )

    await screen.findByRole('heading', { name: 'Copa Primavera' })
    expect(screen.queryByRole('button', { name: 'Cambiar la imagen del torneo' })).not.toBeInTheDocument()
  })

  it('traduce el rechazo del servidor sin mostrar el código', async () => {
    mocks.client = editClient([tournament], {
      error: { code: 'KR013', message: 'tournament_not_editable' },
    })

    const dialog = await renderEdit()

    const name = within(dialog).getByLabelText('Nombre del torneo')
    await userEvent.clear(name)
    await userEvent.type(name, 'Copa Nueva')

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Solo quien administra el torneo puede cambiar sus datos.')
    expect(alert).not.toHaveTextContent('KR013')
  })

  it('el detalle abre la edición en una ventana, no en otra página', async () => {
    mocks.client = editClient([{ ...tournament, my_role: 'owner' }])
    renderRoute(
      {
        panelLayout: <PanelLayout />,
        panel: <p>mis torneos</p>,
        panelTournament: <PanelTournamentPage />,
      },
      '/panel/torneos/copa-primavera',
    )

    await userEvent.click(await screen.findByRole('button', { name: 'Cambiar la imagen del torneo' }))
    const dialog = await screen.findByRole('dialog', { name: 'Editar torneo' })
    // La ventana se abre sobre el detalle: el titular sigue detrás y no hay navegación.
    expect(dialog).toHaveAttribute('aria-modal', 'true')
    expect(screen.getByRole('heading', { name: 'Copa Primavera' })).toBeInTheDocument()
  })

  it('el anotador ve el torneo pero no el acceso a editar', async () => {
    mocks.client = editClient([{ ...tournament, my_role: 'scorer' }])
    renderRoute(
      {
        panelLayout: <PanelLayout />,
        panel: <p>mis torneos</p>,
        panelTournament: <PanelTournamentPage />,
      },
      '/panel/torneos/copa-primavera',
    )

    await screen.findByRole('heading', { name: 'Copa Primavera' })
    expect(screen.queryByRole('button', { name: 'Cambiar la imagen del torneo' })).not.toBeInTheDocument()
  })
})
