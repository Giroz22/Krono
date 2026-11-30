import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { InvitePage } from '@/routes/invite'
import { createFakeSupabase, type FakeSupabase } from '@/test/fakeSupabase'
import { renderRoute } from '@/test/renderRoute'

/**
 * Pantalla pública del link de invitación: resuelve a qué invita antes de pedir sesión, y después
 * ejecuta la acción que el link permite —sumarse al staff o inscribir un equipo—.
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

const resolvedStaff = {
  kind: 'staff',
  tournament_name: 'Copa Primavera',
  tournament_slug: 'copa-primavera',
  tournament_is_public: true,
  tournament_status: 'published',
  staff_role: 'scorer',
  expires_on: null,
  registration_open: false,
}

const resolvedTeam = {
  ...resolvedStaff,
  kind: 'registration',
  staff_role: null,
  registration_open: true,
}

function inviteClient(rpcs: Record<string, { data?: unknown; error?: unknown }>): FakeSupabase {
  return createFakeSupabase({ tables: {}, rpcs })
}

function renderInvite(token = 'a'.repeat(32)) {
  return renderRoute({ invite: <InvitePage /> }, `/invitacion/${token}`)
}

describe('link de invitación', () => {
  beforeEach(() => {
    mocks.session = { status: 'anonymous' }
  })

  afterEach(() => {
    cleanup()
    mocks.client = null
  })

  it('sin sesión dice a qué torneo invita y ofrece entrar', async () => {
    mocks.client = inviteClient({ resolve_invite: { data: [resolvedStaff] } })

    renderInvite()

    expect(await screen.findByText('Copa Primavera')).toBeInTheDocument()
    expect(screen.getByText('Entrá para usar la invitación.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Entrar' })).toBeInTheDocument()
  })

  it('un link revocado lo dice sin mostrar el código', async () => {
    mocks.client = inviteClient({
      resolve_invite: { error: { code: 'KR031', message: 'invitation_revoked' } },
    })

    renderInvite()

    expect(await screen.findByText('Este link no está disponible.')).toBeInTheDocument()
    expect(screen.getByText(/revocado por el organizador/i)).toBeInTheDocument()
    expect(screen.queryByText(/KR031/)).not.toBeInTheDocument()
  })

  it('con sesión, el link de staff suma al equipo del torneo', async () => {
    mocks.session = {
      status: 'authenticated',
      user: { id: 'user-b', email: 'b@krono.test', displayName: 'B', avatarPath: null },
    }
    const client = inviteClient({
      resolve_invite: { data: [resolvedStaff] },
      join_staff_with_token: { data: 't1' },
    })
    mocks.client = client

    renderInvite()

    await userEvent.click(await screen.findByRole('button', { name: 'Sumarme al staff' }))

    await waitFor(() => {
      expect(client.rpcCalls.some((call) => call.name === 'join_staff_with_token')).toBe(true)
    })
    expect(await screen.findByText('Ya sos parte del staff.')).toBeInTheDocument()
  })

  it('con sesión, el link de inscripción inscribe el equipo', async () => {
    mocks.session = {
      status: 'authenticated',
      user: { id: 'user-c', email: 'c@krono.test', displayName: 'C', avatarPath: null },
    }
    const client = inviteClient({
      resolve_invite: { data: [resolvedTeam] },
      register_team_with_token: { data: { id: 'team-1', name: 'Tiburones' } },
    })
    mocks.client = client

    renderInvite()

    await userEvent.type(await screen.findByLabelText('Equipo'), 'Tiburones')
    await userEvent.type(screen.getByLabelText('Club'), 'Club Náutico')
    await userEvent.click(screen.getByRole('button', { name: 'Inscribir equipo' }))

    await waitFor(() => {
      expect(client.rpcCalls.some((call) => call.name === 'register_team_with_token')).toBe(true)
    })
    expect(
      client.rpcCalls.find((call) => call.name === 'register_team_with_token')?.args,
    ).toMatchObject({ p_name: 'Tiburones', p_club: 'Club Náutico' })
    expect(await screen.findByText('Equipo inscripto.')).toBeInTheDocument()
  })

  it('la inscripción cerrada se anuncia antes de intentar', async () => {
    mocks.session = {
      status: 'authenticated',
      user: { id: 'user-c', email: 'c@krono.test', displayName: 'C', avatarPath: null },
    }
    mocks.client = inviteClient({
      resolve_invite: { data: [{ ...resolvedTeam, registration_open: false }] },
    })

    renderInvite()

    expect(await screen.findByText('La inscripción está cerrada.')).toBeInTheDocument()
  })
})
