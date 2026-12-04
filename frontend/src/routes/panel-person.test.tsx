import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, screen } from '@testing-library/react'
import { PanelPersonPage } from '@/routes/panel-person'
import { createFakeSupabase, type FakeSupabase } from '@/test/fakeSupabase'
import { renderPanelDeepRoute } from '@/test/renderPanelDeepRoute'

/**
 * Página de la persona: el apodo, sus fotos y los torneos en los que jugó.
 *
 * Lo que se prueba es que la pantalla dice la verdad de los datos que recibe —nombre visible,
 * gorro habitual, equipo y gorro de cada torneo— y que el editor aparece solo donde la base deja
 * escribir: la propia persona o el administrador de plataforma.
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

const carla = {
  id: 'user-carla',
  display_name: 'carla.m',
  avatar_path: 'user-carla/foto.png',
  banner_path: null,
  locale: 'es',
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
}

const tournaments = [
  { id: 't1', name: 'Copa Primavera 2027', slug: 'copa-primavera-2027', status: 'published' },
  { id: 't2', name: 'Máster del Río 2027', slug: 'master-del-rio-2027', status: 'finished' },
]

const teams = [{ id: 'team-1', name: 'Tiburones' }]

const squad = [
  { id: 'p1', user_id: 'user-carla', tournament_id: 't1', team_id: 'team-1', cap_number: 9 },
  { id: 'p2', user_id: 'user-carla', tournament_id: 't2', team_id: 'team-1', cap_number: 9 },
]

function client(
  overrides: { admins?: Record<string, unknown>[]; squad?: Record<string, unknown>[] } = {},
) {
  return createFakeSupabase({
    tables: {
      profiles: [carla],
      players: overrides.squad ?? squad,
      tournaments,
      teams,
      platform_admins: overrides.admins ?? [],
    },
  }) as FakeSupabase
}

function renderPerson(profileId = 'user-carla') {
  return renderPanelDeepRoute({
    path: '/personas/$profileId',
    url: `/panel/personas/${profileId}`,
    component: <PanelPersonPage />,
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

describe('/panel/personas/$profileId', () => {
  it('muestra el nombre visible, el gorro habitual y los torneos con equipo y gorro', async () => {
    renderPerson()

    expect(await screen.findByRole('heading', { name: 'carla.m' })).toBeInTheDocument()
    // El gorro habitual, con el que más jugó.
    expect(screen.getByText('Gorro #9')).toBeInTheDocument()

    // El total es el contador dorado del apartado: dos torneos, no dos filas.
    expect(screen.getByRole('heading', { name: /torneos/i })).toHaveTextContent('2')

    // Una tabla, no una lista de renglones: encabezados y rótulos de la versión apilada.
    const table = screen.getByRole('table')
    expect(table.querySelector('caption')).toHaveTextContent(/torneos en los que jugó/i)
    expect(screen.getByRole('columnheader', { name: 'Torneo' })).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'Equipo' })).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'Gorro' })).toBeInTheDocument()
    expect(screen.getAllByText('Tiburones')).toHaveLength(2)
    // El torneo es la puerta de la fila: la página pública del torneo, que ve cualquiera.
    expect(screen.getByRole('link', { name: 'Copa Primavera 2027' })).toHaveAttribute(
      'href',
      '/torneos/copa-primavera-2027',
    )
    // Y cada fila lleva su rótulo para apilarse en el teléfono.
    expect(table.querySelectorAll('td[data-label="Gorro"]')).toHaveLength(2)
  })

  it('quien no es la persona ni administra no ve ningún control de edición', async () => {
    renderPerson()

    await screen.findByRole('heading', { name: 'carla.m' })
    expect(screen.queryByRole('button', { name: 'Editar nombre visible' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Cambiar la foto de perfil' })).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Cambiar el banner de la persona' }),
    ).not.toBeInTheDocument()
  })

  it('la propia persona edita su nombre visible, su foto y su banner', async () => {
    mocks.session = {
      status: 'authenticated',
      user: { id: 'user-carla', email: 'carla@krono.test', displayName: 'carla.m', avatarPath: null },
    }
    renderPerson()

    expect(await screen.findByRole('button', { name: 'Editar nombre visible' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cambiar la foto de perfil' })).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Cambiar el banner de la persona' }),
    ).toBeInTheDocument()
  })

  it('el administrador de plataforma edita el perfil de otra persona', async () => {
    mocks.session = {
      status: 'authenticated',
      user: { id: 'user-ana', email: 'ana@krono.test', displayName: 'Ana', avatarPath: null },
    }
    mocks.client = client({ admins: [{ profile_id: 'user-ana' }] })
    renderPerson()

    expect(await screen.findByRole('button', { name: 'Editar nombre visible' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cambiar la foto de perfil' })).toBeInTheDocument()
  })

  it('sin torneos jugados lo dice en una frase, sin contador ni tabla vacía', async () => {
    mocks.client = client({ squad: [] })
    renderPerson()

    await screen.findByRole('heading', { name: 'carla.m' })
    expect(await screen.findByText('Todavía no jugó ningún torneo.')).toBeInTheDocument()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Torneos' })).toBeInTheDocument()
    expect(screen.queryByText('Gorro #9')).not.toBeInTheDocument()
  })
})
