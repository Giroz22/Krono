import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AVATAR_MAX_BYTES, avatarFileError, avatarObjectPath } from '@/lib/avatar'
import { clearAvatar, uploadAvatar } from '@/features/panel/avatarActions'
import { createFakeSupabase, type FakeSupabase } from '@/test/fakeSupabase'

/**
 * La foto son dos escrituras: el objeto en Storage y la ruta en `profiles.avatar_path`.
 * Lo que se prueba acá es el orden y el límite: la carpeta propia, el tipo declarado y que un
 * borrado fallido no convierta un guardado exitoso en un error para la persona.
 */

const mocks = vi.hoisted(() => ({ client: null as unknown }))

vi.mock('@/lib/supabase', () => ({
  isSupabaseConfigured: true,
  getSupabase: () => mocks.client,
}))

const PROFILE_ID = 'user-ana'

function image(name = 'foto.png', type = 'image/png', size = 1024): File {
  return new File([new Uint8Array(size)], name, { type })
}

function client(overrides: Parameters<typeof createFakeSupabase>[0] = {}): FakeSupabase {
  return createFakeSupabase({
    tables: { profiles: [{ id: PROFILE_ID, display_name: 'Ana', locale: 'es', avatar_path: null }] },
    ...overrides,
  })
}

describe('validación de la foto', () => {
  it('acepta PNG, JPEG y WebP', () => {
    expect(avatarFileError(image('a.png', 'image/png'))).toBeNull()
    expect(avatarFileError(image('a.jpg', 'image/jpeg'))).toBeNull()
    expect(avatarFileError(image('a.webp', 'image/webp'))).toBeNull()
  })

  it('rechaza un formato que no es imagen del bucket', () => {
    const problem = avatarFileError(image('anim.gif', 'image/gif'))
    expect(problem).toMatch(/PNG, JPEG o WebP/i)
  })

  it('rechaza un archivo de más de 2 MiB', () => {
    const problem = avatarFileError(image('grande.png', 'image/png', AVATAR_MAX_BYTES + 1))
    expect(problem).toMatch(/2 MB/)
  })

  it('arma la ruta dentro de la carpeta propia', () => {
    const path = avatarObjectPath(PROFILE_ID, { type: 'image/webp' }, 1_700_000_000_000)
    expect(path.startsWith(`${PROFILE_ID}/`)).toBe(true)
    expect(path.endsWith('.webp')).toBe(true)
  })
})

describe('guardado de la foto', () => {
  beforeEach(() => {
    mocks.client = client()
  })

  afterEach(() => {
    mocks.client = null
  })

  it('sube a la carpeta de la sesión y guarda la ruta, no la URL', async () => {
    const fake = mocks.client as FakeSupabase

    const path = await uploadAvatar(PROFILE_ID, image(), null)

    expect(fake.uploads).toHaveLength(1)
    expect(fake.uploads[0]!.path.startsWith(`${PROFILE_ID}/`)).toBe(true)
    expect(fake.uploads[0]!.bucket).toBe('avatars')
    expect(fake.uploads[0]!.path).toBe(path)
    expect(fake.writes).toContainEqual({ table: 'profiles', patch: { avatar_path: path } })
    expect(path).not.toMatch(/^https?:/)
  })

  it('borra el objeto anterior después de mover el puntero', async () => {
    const fake = mocks.client as FakeSupabase

    await uploadAvatar(PROFILE_ID, image(), `${PROFILE_ID}/vieja.png`)

    expect(fake.removals).toEqual([{ bucket: 'avatars', paths: [`${PROFILE_ID}/vieja.png`] }])
  })

  it('si la subida falla no toca la fila', async () => {
    mocks.client = client({ storageError: { message: 'payload too large' } })
    const fake = mocks.client as FakeSupabase

    await expect(uploadAvatar(PROFILE_ID, image(), `${PROFILE_ID}/vieja.png`)).rejects.toThrow()

    expect(fake.writes).toHaveLength(0)
    expect(fake.removals).toHaveLength(0)
  })

  it('si el borrado del objeto anterior falla, el guardado igual termina bien', async () => {
    const fake = client()
    const remove = vi.fn().mockRejectedValue(new Error('storage unavailable'))
    const from = fake.storage.from.bind(fake.storage)
    ;(fake.storage as unknown as { from: typeof from }).from = (bucket: string) => ({
      ...from(bucket),
      remove,
    })
    mocks.client = fake

    await expect(uploadAvatar(PROFILE_ID, image(), `${PROFILE_ID}/vieja.png`)).resolves.toBeTruthy()
    expect(remove).toHaveBeenCalled()
  })

  it('quitar la foto deja la columna en null y borra el objeto', async () => {
    const fake = mocks.client as FakeSupabase

    await clearAvatar(PROFILE_ID, `${PROFILE_ID}/foto.png`)

    expect(fake.writes).toContainEqual({ table: 'profiles', patch: { avatar_path: null } })
    expect(fake.removals).toEqual([{ bucket: 'avatars', paths: [`${PROFILE_ID}/foto.png`] }])
  })
})
