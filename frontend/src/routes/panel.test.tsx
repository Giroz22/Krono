import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { PanelPage } from '@/routes/panel'
import { createFakeSupabase, type FakeSupabase } from '@/test/fakeSupabase'
import { renderRoute } from '@/test/renderRoute'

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
  user: { id: 'user-ana', email: 'ana@krono.test', displayName: 'Ana' },
}

function panelClient(tournaments: Record<string, unknown>[]): FakeSupabase {
  return createFakeSupabase({
    tables: {
      my_tournaments: tournaments,
      profiles: [{ id: 'user-ana', display_name: 'Ana', locale: 'es' }],
      platform_admins: [],
    },
  })
}

describe('/panel', () => {
  beforeEach(() => {
    mocks.session = session
  })

  afterEach(() => {
    cleanup()
    mocks.client = null
  })

  it('saluda con el nombre visible de la persona', async () => {
    mocks.client = panelClient([])

    renderRoute(<PanelPage />, '/panel')

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Hola, Ana' })).toBeInTheDocument()
    })
  })

  it('sin torneos muestra un vacío honesto, sin botón de crear', async () => {
    mocks.client = panelClient([])

    renderRoute(<PanelPage />, '/panel')

    await waitFor(() => {
      expect(screen.getByText('Todavía no tenés torneos.')).toBeInTheDocument()
    })

    // Dice qué va a aparecer y cuál es el próximo paso real...
    expect(screen.getByText(/acá van a aparecer los torneos que organices/i)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Ver torneos publicados' })).toBeInTheDocument()
    // ...y no ofrece una pantalla que todavía no existe.
    expect(screen.queryByRole('button', { name: /crear torneo/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /crear torneo/i })).not.toBeInTheDocument()
  })

  it('lista los torneos con estado, fechas y rol', async () => {
    mocks.client = panelClient([
      {
        id: 't1',
        slug: 'copa-primavera',
        name: 'Copa Primavera',
        category: 'mixed',
        format: 'round_robin',
        status: 'published',
        is_public: true,
        owner_id: 'user-ana',
        venue: 'Pileta del Club',
        starts_on: '2026-03-14',
        ends_on: '2026-03-15',
        squad_max: 12,
        lineup_max: 10,
        self_registration: true,
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
        my_role: 'owner',
      },
      {
        id: 't2',
        slug: 'copa-otono',
        name: 'Copa Otoño',
        category: 'women',
        format: 'groups_playoff',
        status: 'draft',
        is_public: false,
        owner_id: 'other',
        venue: null,
        starts_on: null,
        ends_on: null,
        squad_max: 12,
        lineup_max: 10,
        self_registration: false,
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
        my_role: 'scorer',
      },
    ])

    renderRoute(<PanelPage />, '/panel')

    await waitFor(() => {
      expect(screen.getByText('Copa Primavera')).toBeInTheDocument()
    })
    expect(screen.getByText('Copa Otoño')).toBeInTheDocument()
    expect(screen.getByText('Publicado')).toBeInTheDocument()
    expect(screen.getByText('Borrador')).toBeInTheDocument()
    expect(screen.getByText('Organizador')).toBeInTheDocument()
    expect(screen.getByText('Staff · anotador')).toBeInTheDocument()
    expect(screen.getByText('Mixto')).toBeInTheDocument()
    expect(screen.queryByText('Todavía no tenés torneos.')).not.toBeInTheDocument()
  })

  it('guarda el perfil contra profiles', async () => {
    const client = panelClient([])
    mocks.client = client

    renderRoute(<PanelPage />, '/panel')

    const nameInput = await screen.findByLabelText('Nombre visible')
    await userEvent.clear(nameInput)
    await userEvent.type(nameInput, 'Ana Gómez')
    await userEvent.click(screen.getByRole('button', { name: 'Guardar perfil' }))

    await waitFor(() => {
      expect(client.writes).toContainEqual({
        table: 'profiles',
        patch: { display_name: 'Ana Gómez', locale: 'es' },
      })
    })
    expect(await screen.findByRole('status')).toHaveTextContent('Guardamos tu perfil.')
  })

  it('si la consulta falla lo dice y ofrece reintentar', async () => {
    mocks.client = createFakeSupabase({
      tables: {
        my_tournaments: { rows: [], error: { message: 'upstream unavailable' } },
        profiles: [{ id: 'user-ana', display_name: 'Ana', locale: 'es' }],
        platform_admins: [],
      },
    })

    renderRoute(<PanelPage />, '/panel')

    await waitFor(() => {
      expect(screen.getByText('No pudimos cargar tus torneos.')).toBeInTheDocument()
    })
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeInTheDocument()
    // Nunca un cero ni un vacío falso: el contador no inventa un dato que no llegó.
    expect(screen.queryByText('Todavía no tenés torneos.')).not.toBeInTheDocument()
    expect(screen.getByLabelText('— torneos en tu panel')).toHaveTextContent('—')
  })

  it('sube una foto a la carpeta propia y la guarda en el perfil', async () => {
    const user = userEvent.setup({ applyAccept: false })
    mocks.client = panelClient([])
    const client = mocks.client as FakeSupabase

    renderRoute(<PanelPage />, '/panel')

    const input = await screen.findByLabelText('Subir foto')
    await user.upload(input, new File([new Uint8Array(8)], 'foto.png', { type: 'image/png' }))

    await waitFor(() => {
      expect(client.uploads).toHaveLength(1)
    })
    const path = client.uploads[0]!.path
    expect(path.startsWith('user-ana/')).toBe(true)
    expect(client.uploads[0]!.bucket).toBe('avatars')
    expect(client.writes).toContainEqual({ table: 'profiles', patch: { avatar_path: path } })
    expect(await screen.findByRole('status')).toHaveTextContent('Listo: cambiamos tu foto de perfil.')
  })

  it('rechaza un formato que no es imagen del bucket antes de subir', async () => {
    const user = userEvent.setup({ applyAccept: false })
    mocks.client = panelClient([])
    const client = mocks.client as FakeSupabase

    renderRoute(<PanelPage />, '/panel')

    const input = await screen.findByLabelText('Subir foto')
    await user.upload(input, new File([new Uint8Array(8)], 'anim.gif', { type: 'image/gif' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(/PNG, JPEG o WebP/i)
    expect(client.uploads).toHaveLength(0)
    expect(client.writes).toHaveLength(0)
  })

  it('rechaza una imagen de más de 2 MB antes de subir', async () => {
    const user = userEvent.setup({ applyAccept: false })
    mocks.client = panelClient([])
    const client = mocks.client as FakeSupabase

    renderRoute(<PanelPage />, '/panel')

    const input = await screen.findByLabelText('Subir foto')
    await user.upload(
      input,
      new File([new Uint8Array(2 * 1024 * 1024 + 1)], 'grande.png', { type: 'image/png' }),
    )

    expect(await screen.findByRole('alert')).toHaveTextContent(/2 MB/i)
    expect(client.uploads).toHaveLength(0)
  })

  it('con foto guardada ofrece quitarla y deja la columna en null', async () => {
    mocks.client = createFakeSupabase({
      tables: {
        my_tournaments: [],
        profiles: [
          { id: 'user-ana', display_name: 'Ana', locale: 'es', avatar_path: 'user-ana/foto.png' },
        ],
        platform_admins: [],
      },
    })
    const client = mocks.client as FakeSupabase

    renderRoute(<PanelPage />, '/panel')

    await userEvent.click(await screen.findByRole('button', { name: 'Quitar foto' }))

    await waitFor(() => {
      expect(client.writes).toContainEqual({ table: 'profiles', patch: { avatar_path: null } })
    })
    expect(client.removals).toEqual([{ bucket: 'avatars', paths: ['user-ana/foto.png'] }])
    expect(await screen.findByRole('status')).toHaveTextContent('Quitamos tu foto de perfil.')
  })
})
