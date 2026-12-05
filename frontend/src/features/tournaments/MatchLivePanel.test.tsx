import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MatchLivePanel } from './MatchLivePanel'
import { clearQueue, newEventId, readQueue } from './offlineQueue'
import { renderRoute } from '@/test/renderRoute'
import { createFakeSupabase, type FakeSupabaseConfig } from '@/test/fakeSupabase'
import type { MatchOverview } from './overview'
import type { Team } from './teams'

/**
 * La mesa sin conexión.
 *
 * Lo que hay que poder afirmar: una jugada registrada con el wifi caído **no se pierde**, se ve en la
 * pantalla como pendiente y, cuando vuelve la red, se manda una sola vez con la hora que tenía.
 */

const mocks = vi.hoisted(() => ({ client: null as unknown }))

vi.mock('@/lib/supabase', () => ({
  isSupabaseConfigured: true,
  getSupabase: () => mocks.client,
}))

const alfa: Team = {
  id: 't1',
  tournament_id: 'tour-1',
  name: 'Alfa',
  delegate_id: null,
  photo_path: null,
  banner_path: null,
  created_by: null,
  created_at: '',
  updated_at: '',
}
const bravo: Team = { ...alfa, id: 't2', name: 'Bravo' }

const match = {
  id: 'm1',
  tournament_id: 'tour-1',
  phase: 'group',
  round: 1,
  slot: 1,
  group_name: 'A',
  home_team_id: 't1',
  away_team_id: 't2',
  home_label: null,
  away_label: null,
  home_source_match_id: null,
  away_source_match_id: null,
  scheduled_at: '2099-03-14T09:00:00',
  scheduled_at_utc: '2099-03-14T14:00:00+00:00',
  starts_soon_at: '2099-03-14T13:45:00+00:00',
  late_at: '2099-03-14T14:05:00+00:00',
  tournament_time_zone: 'America/Bogota',
  clock_state: 'running',
  period: 1,
  elapsed_ms: 60_000,
  started_at: '2099-03-14T14:00:00+00:00',
  finished_at: null,
  home_score: 0,
  away_score: 0,
  court_id: null,
  court_name: null,
  custom_number: null,
  custom_group_id: null,
  custom_group_title: null,
  home_source_group_id: null,
  home_source_group_position: null,
  home_source_group_title: null,
  away_source_group_id: null,
  away_source_group_position: null,
  away_source_group_title: null,
  title: null,
} as unknown as MatchOverview

const clock = {
  clock_state: 'running',
  period: 1,
  elapsed_ms: 60_000,
  home_score: 0,
  away_score: 0,
  started_at: '2099-03-14T14:00:00+00:00',
  capacity_ms: 1_800_000,
  period_ms: 60_000,
  period_minutes: 15,
  intermission_ends_at: null,
  timeout_ends_at: null,
  timeout_team_id: null,
  referee_timeout_started_at: null,
}

const networkError = { message: 'Failed to fetch', code: '', details: 'TypeError: Failed to fetch' }

/**
 * El fake lee su configuración en cada pedido, así que el test puede cambiar lo que responde a
 * mitad de camino (la red que vuelve) mutando el mismo objeto.
 */
function panelClient(config: FakeSupabaseConfig) {
  config.tables = {
    match_events: [],
    players: [
      {
        id: 'p1',
        tournament_id: 'tour-1',
        team_id: 't1',
        first_name: 'Ana',
        last_name: 'Díaz',
        cap_number: 7,
        role: 'player',
        status: 'active',
        is_captain: false,
        is_vice_captain: false,
        user_id: null,
        photo_path: null,
        banner_path: null,
        created_at: '',
        updated_at: '',
      },
    ],
    offenses: [{ code: '16.3.1', label: 'Pararse del área', sort_order: 1 }],
    ...config.tables,
  }
  config.rpcs = { match_clock: { data: [clock] }, ...config.rpcs }
  return createFakeSupabase(config)
}

function renderPanel() {
  return renderRoute(
    {
      panelLayout: (
        <MatchLivePanel
          match={match}
          home={alfa}
          away={bravo}
          canScore
          teams={[alfa, bravo]}
          timeoutsPerPeriod={1}
          timeoutSeconds={60}
        />
      ),
    },
    '/panel',
  )
}

async function recordGoal(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole('button', { name: 'Agregar acción de Alfa' }))
  const dialog = await screen.findByRole('dialog', { name: 'Acción · Alfa' })
  await user.click(within(dialog).getByRole('button', { name: 'Registrar' }))
  return dialog
}

describe('la mesa registra una jugada sin conexión', () => {
  beforeEach(() => {
    clearQueue()
  })

  it('guarda el gol en el navegador y lo muestra como pendiente', async () => {
    const user = userEvent.setup()
    mocks.client = panelClient({ rpcs: { record_match_event: { error: networkError } } })

    renderPanel()
    await recordGoal(user)

    // La jugada quedó en la cola local, con la hora del partido que la mesa estaba viendo.
    const queue = readQueue()
    expect(queue).toHaveLength(1)
    expect(queue[0]).toMatchObject({ matchId: 'm1', tournamentId: 'tour-1', period: 1 })
    expect(queue[0]?.clockMs).toBeGreaterThanOrEqual(60_000)
    expect(queue[0]?.input).toMatchObject({ kind: 'goal', teamId: 't1' })

    // Y la mesa la ve, sin tener que adivinar si entró o no.
    const pending = (await screen.findByText(/sin enviar/)).closest('li')
    expect(pending).not.toBeNull()
    expect(pending).toHaveTextContent('Gol')
    expect(
      await screen.findByText(/Sin conexión: la jugada quedó guardada en este dispositivo/),
    ).toBeInTheDocument()
    expect(await screen.findByText(/1 jugada guardada en este dispositivo/)).toBeInTheDocument()
  })

  it('con el navegador sin red ni siquiera intenta el envío', async () => {
    const user = userEvent.setup()
    mocks.client = panelClient({ rpcs: {} })
    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true })

    try {
      renderPanel()
      await recordGoal(user)

      expect(readQueue()).toHaveLength(1)
      const sends = (mocks.client as ReturnType<typeof createFakeSupabase>).rpcCalls.filter(
        (call) => call.name === 'record_match_event',
      )
      expect(sends).toHaveLength(0)
    } finally {
      Object.defineProperty(navigator, 'onLine', { value: true, configurable: true })
    }
  })

  it('la manda sola al volver la conexión, con la hora original', async () => {
    const user = userEvent.setup()
    const config: FakeSupabaseConfig = {
      tables: {},
      rpcs: { record_match_event: { error: networkError } },
    }
    const client = panelClient(config)
    mocks.client = client

    renderPanel()
    await recordGoal(user)
    expect(readQueue()).toHaveLength(1)
    const queuedId = readQueue()[0]?.id ?? ''
    const queuedClock = readQueue()[0]?.clockMs ?? 0

    // El servidor vuelve: la tabla ya tiene el evento y la RPC responde bien.
    const stored = {
      id: queuedId,
      match_id: 'm1',
      tournament_id: 'tour-1',
      kind: 'goal',
      team_id: 't1',
      player_id: null,
      period: 1,
      clock_ms: 60_000,
      duration_minutes: null,
      duration_seconds: null,
      note: null,
      created_by: 'user-1',
      created_at: '2099-03-14T14:05:00+00:00',
      annulled_at: null,
      annulled_by: null,
      annul_reason: null,
      is_penalty: false,
      offense_code: null,
      is_expulsion: false,
      expulsion_minutes: null,
    }
    config.rpcs!.record_match_event = { data: stored }
    config.tables!.match_events = [stored]

    // Vuelve la red: la mesa puede mandar lo guardado en el acto, sin esperar el reintento.
    await user.click(await screen.findByRole('button', { name: 'Reintentar ahora' }))

    await waitFor(() => expect(readQueue()).toHaveLength(0))
    // El último envío es el de la cola: lleva el id que propuso el navegador y la hora guardada.
    const sends = client.rpcCalls.filter((call) => call.name === 'record_match_event')
    expect(sends.at(-1)?.args).toMatchObject({
      p_event_id: queuedId,
      p_match_id: 'm1',
      p_clock_ms: queuedClock,
      p_period: 1,
    })
    expect(queuedClock).toBeGreaterThanOrEqual(60_000)
    // El gol ya no está «sin enviar»: ahora es una fila del servidor.
    await waitFor(() => expect(screen.queryByText(/sin enviar/)).not.toBeInTheDocument())
    const saved = (await screen.findByText(/Gol/)).closest('li')
    expect(saved).toHaveTextContent('Gol')
  })
})

describe('el id del evento', () => {
  it('es único y tiene forma de uuid', () => {
    const ids = new Set(Array.from({ length: 20 }, () => newEventId()))
    expect(ids.size).toBe(20)
    for (const id of ids) expect(id).toMatch(/^[0-9a-f-]{36}$/)
  })
})

describe('la mesa sabe cuándo su pantalla va por latido', () => {
  it('con el canal en vivo no hay aviso', async () => {
    mocks.client = panelClient({})
    renderPanel()
    await screen.findByRole('button', { name: 'Agregar acción de Alfa' })
    expect(screen.queryByText(/Sin tiempo real/)).toBeNull()
  })

  it('si el canal falla avisa que se actualiza cada 15 s mientras corre', async () => {
    mocks.client = panelClient({ realtimeStatus: 'CHANNEL_ERROR' })
    renderPanel()
    expect(
      await screen.findByText(/Sin tiempo real: se actualiza cada 15 s/),
    ).toBeInTheDocument()
  })
})
