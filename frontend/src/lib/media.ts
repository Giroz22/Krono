import { avatarPublicUrl, AVATAR_MIME_EXTENSIONS } from './avatar'
import { IMAGE_MAX_BYTES, IMAGE_MAX_DIMENSION, prepareImage } from './image'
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

/**
 * Banner por defecto de cada identidad. Son piezas propias, sin texto: el nombre y los datos
 * siempre vienen del contenido real. Se sirven desde `public/banners` con la base del build, así
 * también funcionan bajo `/<repo>/` en GitHub Pages.
 */
const DEFAULT_BANNERS: Partial<Record<MediaBucket, string>> = {
  [MEDIA_BUCKETS.tournamentBanner]: 'banners/tournament.svg',
  [MEDIA_BUCKETS.teamBanner]: 'banners/team.svg',
  [MEDIA_BUCKETS.playerBanner]: 'banners/player.svg',
  [MEDIA_BUCKETS.profileBanner]: 'banners/profile.svg',
}

export function defaultBannerUrl(bucket: MediaBucket): string | null {
  const asset = DEFAULT_BANNERS[bucket]
  if (!asset) return null
  return `${import.meta.env.BASE_URL ?? '/'}${asset}`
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
  // Las fotos que se miran a 96 px no necesitan más de 1024 px; un banner, 2048. El peso lo fija
  // el bucket: 2 MB para fotos, 4 MB para banners.
  const isPhoto = bucket === MEDIA_BUCKETS.teamPhoto || bucket === MEDIA_BUCKETS.playerPhoto
  const prepared = await prepareImage(file, {
    maxBytes: isPhoto ? IMAGE_MAX_BYTES.photo : IMAGE_MAX_BYTES.banner,
    maxDimension: isPhoto ? IMAGE_MAX_DIMENSION.photo : IMAGE_MAX_DIMENSION.banner,
  })

  const extension = AVATAR_MIME_EXTENSIONS[prepared.type] ?? 'jpg'
  const suffix =
    globalThis.crypto && typeof globalThis.crypto.randomUUID === 'function'
      ? globalThis.crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10)
  const path = `${ownerId}/${Date.now()}-${suffix}.${extension}`

  const { error } = await getSupabase()
    .storage.from(bucket)
    .upload(path, prepared, { cacheControl: '3600', upsert: false, contentType: prepared.type })

  if (error) {
    throw new Error('No pudimos subir la imagen. Revisá la conexión e intentá de nuevo.')
  }
  return path
}
