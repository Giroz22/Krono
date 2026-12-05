import { getSupabase, isSupabaseConfigured } from './supabase'

/**
 * Foto de perfil: la base guarda la **ruta** del objeto, nunca la URL
 * (`public.profiles.avatar_path`, ver backend/README.md § Foto de perfil).
 *
 * La URL pública se arma al leer, con el bucket `avatars`. Así el cambio de dominio del
 * proyecto no invalida ninguna fila y la foto se puede mostrar sin sesión.
 */

export const AVATAR_BUCKET = 'avatars'

/** Solo estos tres formatos: son los que el bucket acepta (`image/png|jpeg|webp`). La subida
 * recodifica a JPEG cualquier otro formato decodificable, así que el bucket siempre recibe uno de
 * estos. */
export const AVATAR_MIME_EXTENSIONS: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
}

/** Iniciales para el fallback: una letra por palabra, dos como máximo. */
export function avatarInitials(name: string | null | undefined): string {
  const words = (name ?? '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)

  if (words.length === 0) return '?'
  if (words.length === 1) return words[0]!.charAt(0).toLocaleUpperCase('es')

  return (words[0]!.charAt(0) + words[1]!.charAt(0)).toLocaleUpperCase('es')
}

/**
 * URL pública de la foto, o `null` cuando no hay ruta o el build no está conectado.
 * No lanza: el encabezado tiene que renderizar aunque Storage no esté disponible.
 */
export function avatarPublicUrl(
  path: string | null | undefined,
  bucket: string = AVATAR_BUCKET,
): string | null {
  if (!path || !isSupabaseConfigured) return null
  try {
    return getSupabase().storage.from(bucket).getPublicUrl(path).data.publicUrl ?? null
  } catch {
    return null
  }
}

/**
 * Ruta del objeto nuevo: `<uid>/<timestamp>-<sufijo>.<ext>`.
 *
 * La carpeta propia la exige el constraint de la tabla y la política de Storage; el timestamp
 * cambia la URL en cada subida, así que la foto nueva nunca se sirve desde la caché de la vieja.
 */
export function avatarObjectPath(ownerId: string, file: Pick<File, 'type'>, now = Date.now()): string {
  const extension = AVATAR_MIME_EXTENSIONS[file.type] ?? 'png'
  return `${ownerId}/${now}-${randomSuffix()}.${extension}`
}

/** Bucket de las fotos de deportistas: la ruta también arranca con el id del dueño. */
export const PLAYER_PHOTO_BUCKET = 'player-photos'

function randomSuffix(): string {
  const cryptoApi = globalThis.crypto
  if (cryptoApi && typeof cryptoApi.randomUUID === 'function') {
    return cryptoApi.randomUUID().slice(0, 8)
  }
  return Math.random().toString(36).slice(2, 10)
}
