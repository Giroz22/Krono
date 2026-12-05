import { avatarPublicUrl, AVATAR_MIME_EXTENSIONS } from './avatar'
import { getSupabase } from './supabase'

/**
 * Imágenes de identidad: banner de torneo, de equipo, de deportista y de perfil, y foto del equipo.
 *
 * Igual que el avatar: la fila guarda la **ruta** dentro del bucket, nunca una URL, y la carpeta es
 * siempre el id del dueño (`<id>/<archivo>`) porque así lo exige el constraint de la tabla y la
 * política de Storage. Los banners aceptan hasta 4 MiB: se miran de fondo y una foto de cabecera
 * pesa más que una cara de 96 px.
 */

export const MEDIA_BUCKETS = {
  teamPhoto: 'team-photos',
  teamBanner: 'team-banners',
  tournamentBanner: 'tournament-banners',
  playerPhoto: 'player-photos',
  playerBanner: 'player-banners',
  profileBanner: 'profile-banners',
  /** Foto de la cuenta: la misma que cae como respaldo en la ficha del torneo. */
  profileAvatar: 'avatars',
} as const

export type MediaBucket = (typeof MEDIA_BUCKETS)[keyof typeof MEDIA_BUCKETS]

export const BANNER_MAX_BYTES = 4 * 1024 * 1024

/** Mensaje del archivo, o `null` si se puede subir. Nombra el problema y la salida. */
export function imageFileError(
  file: Pick<File, 'type' | 'size'>,
  maxBytes: number = BANNER_MAX_BYTES,
): string | null {
  if (!AVATAR_MIME_EXTENSIONS[file.type]) {
    return 'Elegí una imagen PNG, JPEG o WebP. El formato de ese archivo no está permitido.'
  }
  if (file.size > maxBytes) {
    const limit = maxBytes >= 1024 * 1024 ? `${Math.round(maxBytes / (1024 * 1024))} MB` : `${maxBytes / 1024} KB`
    return `La imagen pasa los ${limit}. Achicá el archivo o elegí otra.`
  }
  return null
}

/** URL pública de una imagen, o `null` sin ruta o sin base configurada. */
export function mediaUrl(bucket: MediaBucket, path: string | null | undefined): string | null {
  return avatarPublicUrl(path, bucket)
}

/**
 * Sube la imagen a la carpeta del dueño y devuelve la ruta para guardar en la fila.
 * El timestamp en el nombre invalida la caché: la imagen nueva no se sirve desde la vieja.
 */
export async function uploadImage(
  bucket: MediaBucket,
  ownerId: string,
  file: File,
): Promise<string> {
  const extension = AVATAR_MIME_EXTENSIONS[file.type] ?? 'png'
  const suffix =
    globalThis.crypto && typeof globalThis.crypto.randomUUID === 'function'
      ? globalThis.crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10)
  const path = `${ownerId}/${Date.now()}-${suffix}.${extension}`

  const { error } = await getSupabase()
    .storage.from(bucket)
    .upload(path, file, { cacheControl: '3600', upsert: false, contentType: file.type })

  if (error) throw error
  return path
}
