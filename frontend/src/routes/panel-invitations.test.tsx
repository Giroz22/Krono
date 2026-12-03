import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { PanelInvitationsPage } from '@/routes/panel-invitations'
import { createFakeSupabase, type FakeSupabase } from '@/test/fakeSupabase'
import { renderRoute } from '@/test/renderRoute'

/**
 * Bandeja de invitaciones: la persona decide si entra al equipo.
 *
 * Se prueba que la invitación se lee con lo justo (equipo, torneo, gorro) y que aceptar y rechazar
 * llaman a la RPC con la decisión correcta. Quien invita no puede decidir por nadie.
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

const invite = {
  id: 'invite-1',
  player_id: 'player-1',
  first_name: 'Ana',
  cap_number: 4,
  team_id: 'team-1',
  team_name: 'Tiburones',
  tournament_id: 't1',
  tournament_name: 'Copa Primavera',
  tournament_slug: 'copa-primavera',
  created_at: '2026-12-01T00:00:00Z',
}

function invitesClient(invites: unknown[]): FakeSupabase {
  return createFakeSupabase({
    rpcs: {
      my_player_invites: { data: invites },
      respond_player_invite: { data: null },
    },
  })
}

function renderInbox() {
  return renderRoute(
    {
      panel: <p>mis torneos</p>,
      panelInvitations: <PanelInvitationsPage />,
    },
    '/panel/invitaciones',
  )
}

describe('bandeja de invitaciones', () => {
  beforeEach(() => {
    mocks.session = session
    mocks.client = invitesClient([invite])
  })

  afterEach(() => {
    cleanup()
    mocks.client = null
  })

  it('muestra el equipo, el torneo y el gorro de la invitación', async () => {
    renderInbox()

    expect(await screen.findByText(/Tiburones/)).toBeInTheDocument()
    expect(screen.getByText('Copa Primavera')).toBeInTheDocument()
    expect(screen.getByText('#4')).toBeInTheDocument()
  })

  it('aceptar llama a la RPC con la decisión', async () => {
    const client = invitesClient([invite])
    mocks.client = client

    renderInbox()

    await userEvent.click(await screen.findByRole('button', { name: /Aceptar/ }))

    await waitFor(() => {
      expect(client.rpcCalls.some((call) => call.name === 'respond_player_invite')).toBe(true)
    })
    expect(
      client.rpcCalls.find((call) => call.name === 'respond_player_invite')?.args,
    ).toMatchObject({ p_invite_id: 'invite-1', p_accept: true })
  })

  it('rechazar llama a la RPC con la decisión contraria', async () => {
    const client = invitesClient([invite])
    mocks.client = client

    renderInbox()

    await userEvent.click(await screen.findByRole('button', { name: /Rechazar/ }))

    await waitFor(() => {
      expect(client.rpcCalls.some((call) => call.name === 'respond_player_invite')).toBe(true)
    })
    expect(
      client.rpcCalls.find((call) => call.name === 'respond_player_invite')?.args,
    ).toMatchObject({ p_invite_id: 'invite-1', p_accept: false })
  })

  it('sin invitaciones lo dice y ofrece los equipos', async () => {
    mocks.client = invitesClient([])

    renderInbox()

    expect(await screen.findByText('No tenés invitaciones pendientes.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Ver mis equipos' })).toBeInTheDocument()
  })
})
