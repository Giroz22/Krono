import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useSearch } from '@tanstack/react-router'
import { PanelLayout } from '@/routes/panel'
import { PanelSettingsPage } from '@/routes/panel-settings'
import { createFakeSupabase, type FakeSupabase } from '@/test/fakeSupabase'
import { renderRoute } from '@/test/renderRoute'

/**
 * `/panel/ajustes`: el perfil se sigue guardando contra `profiles`, la foto se sigue validando
 * antes de subir y el email queda de solo lectura.
 */

const mocks = vi.hoisted(() => ({
  client: null as unknown,
  session: null as unknown,
  signOut: vi.fn(async () => {}),
}))

vi.mock('@/lib/supabase', () => ({
  isSupabaseConfigured: true,
  getSupabase: () => mocks.client,
}))

vi.mock('@/features/auth/session', () => ({
  useSession: () => mocks.session,
  refreshProfile: async () => {},
  signOutCurrentUser: () => mocks.signOut(),
}))

const session = {
  status: 'authenticated',
  user: {
    id: 'user-ana',
    email: 'ana@krono.test',
    displayName: 'Ana',
    avatarPath: null,
  },
}

function settingsClient(profile: Record<string, unknown> = {}): FakeSupabase {
  return createFakeSupabase({
    tables: {
      profiles: [{ id: 'user-ana', display_name: 'Ana', locale: 'es', ...profile }],
      platform_admins: [],
    },
  })
}

function LoginProbe() {
  const search = useSearch({ from: '/login' })
  return <p>{`login:${search.redirect ?? 'sin-redirect'}`}</p>
}

function renderSettings(path = '/panel/ajustes') {
  return renderRoute(
    {
      panelLayout: <PanelLayout />,
      panel: <p>mis torneos</p>,
      panelSettings: <PanelSettingsPage />,
      login: <LoginProbe />,
      home: <p>portada</p>,
    },
    path,
  )
}

describe('/panel/ajustes', () => {
  beforeEach(() => {
    mocks.session = session
  })

  afterEach(() => {
    cleanup()
    mocks.client = null
    mocks.signOut.mockClear()
  })

  it('sin sesión redirige a /login conservando la ruta pedida', async () => {
    mocks.session = { status: 'anonymous' }
    mocks.client = settingsClient()

    renderSettings('/panel/ajustes')

    await waitFor(() => {
      expect(screen.getByText('login:/panel/ajustes')).toBeInTheDocument()
    })
  })

  it('es una página propia: título, alcance y apartado activo', async () => {
    mocks.client = settingsClient()

    renderSettings()

    expect(await screen.findByRole('heading', { name: 'Ajustes' })).toBeInTheDocument()
    expect(screen.getByText(/tu foto, el nombre con el que te ven y el idioma/i)).toBeInTheDocument()
    // Los torneos no viven acá: eso es `/panel`.
    expect(screen.queryByText('mis torneos')).not.toBeInTheDocument()

    // Ajustes no es un destino del riel: es configuración de la persona y vive en su menú, así
    // que esta pantalla no marca ningún apartado.
    const nav = screen.getByRole('navigation', { name: 'Secciones de tu cuenta' })
    expect(nav.querySelectorAll('[aria-current="page"]')).toHaveLength(0)
    expect(screen.getByRole('link', { name: 'Torneos' })).not.toHaveAttribute('aria-current')
  })

  it('guarda el perfil contra profiles', async () => {
    const client = settingsClient()
    mocks.client = client

    renderSettings()

    const nameInput = await screen.findByLabelText('Nombre visible')
    await userEvent.clear(nameInput)
    await userEvent.type(nameInput, 'Ana Gómez')
    await userEvent.selectOptions(screen.getByLabelText('Categoría'), 'Elite Masculina')
    await userEvent.click(screen.getByRole('button', { name: 'Guardar perfil' }))

    await waitFor(() => {
      expect(client.writes).toContainEqual({
        table: 'profiles',
        patch: { display_name: 'Ana Gómez', locale: 'es', category: 'Elite Masculina' },
      })
    })
    expect(await screen.findByRole('status')).toHaveTextContent('Guardamos tu perfil.')
  })

  it('sube una foto a la carpeta propia y la guarda en el perfil', async () => {
    const user = userEvent.setup({ applyAccept: false })
    mocks.client = settingsClient()
    const client = mocks.client as FakeSupabase

    renderSettings()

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

  it('rechaza un archivo que no es una imagen antes de subir', async () => {
    const user = userEvent.setup({ applyAccept: false })
    mocks.client = settingsClient()
    const client = mocks.client as FakeSupabase

    renderSettings()

    const input = await screen.findByLabelText('Subir foto')
    await user.upload(input, new File([new Uint8Array(8)], 'notas.txt', { type: 'text/plain' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(/PNG, JPEG o WebP/i)
    expect(client.uploads).toHaveLength(0)
    expect(client.writes).toHaveLength(0)
  })

  it('frena una imagen absurda antes de intentar decodificarla', async () => {
    const user = userEvent.setup({ applyAccept: false })
    mocks.client = settingsClient()
    const client = mocks.client as FakeSupabase

    renderSettings()

    const input = await screen.findByLabelText('Subir foto')
    const huge = new File([new Uint8Array(8)], 'enorme.png', { type: 'image/png' })
    Object.defineProperty(huge, 'size', { value: 30 * 1024 * 1024 + 1 })
    await user.upload(input, huge)

    expect(await screen.findByRole('alert')).toHaveTextContent(/30 MB/i)
    expect(client.uploads).toHaveLength(0)
  })

  it('con foto guardada ofrece quitarla y deja la columna en null', async () => {
    mocks.client = settingsClient({ avatar_path: 'user-ana/foto.png' })
    const client = mocks.client as FakeSupabase

    renderSettings()

    await userEvent.click(await screen.findByRole('button', { name: 'Quitar foto' }))

    await waitFor(() => {
      expect(client.writes).toContainEqual({ table: 'profiles', patch: { avatar_path: null } })
    })
    expect(client.removals).toEqual([{ bucket: 'avatars', paths: ['user-ana/foto.png'] }])
    expect(await screen.findByRole('status')).toHaveTextContent('Quitamos tu foto de perfil.')
  })

  it('muestra el email de solo lectura con su explicación', async () => {
    mocks.client = settingsClient()

    renderSettings()

    expect(await screen.findByText('ana@krono.test')).toBeInTheDocument()
    expect(screen.getByText(/tu email no se edita desde acá/i)).toBeInTheDocument()
    expect(screen.queryByLabelText(/^email$/i)).not.toBeInTheDocument()
  })

  it('Salir vuelve a la portada y cierra la sesión', async () => {
    mocks.client = settingsClient()

    renderSettings()

    await userEvent.click(await screen.findByRole('button', { name: 'Salir' }))

    await waitFor(() => {
      expect(screen.getByText('portada')).toBeInTheDocument()
    })
    expect(mocks.signOut).toHaveBeenCalledTimes(1)
  })
})
