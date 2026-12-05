import { AVATAR_BUCKET, avatarObjectPath } from '@/lib/avatar'
import { IMAGE_MAX_BYTES, IMAGE_MAX_DIMENSION, prepareImage } from '@/lib/image'
import { getSupabase } from '@/lib/supabase'

/**
 * Escritura de la foto de perfil: objeto en Storage + puntero en `profiles.avatar_path`.
 *
 * El orden importa. Primero sube el archivo y después mueve el puntero: si algo falla en el
 * medio, la fila sigue apuntando a una foto que existe. La limpieza del objeto anterior es
 * *best effort* — si falla, la persona ya tiene su foto nueva y no se le reporta un error que
 * no puede resolver.
 */

export async function uploadAvatar(
  profileId: string,
  file: File,
  previousPath: string | null,
): Promise<string> {
  // Se achica antes de tocar Storage: una foto de teléfono de 8 MB entra como JPEG de pocos cientos
  // de KB y el bucket de 2 MB deja de ser el motivo del fallo.
  const prepared = await prepareImage(file, {
    maxBytes: IMAGE_MAX_BYTES.photo,
    maxDimension: IMAGE_MAX_DIMENSION.photo,
  })
  const path = avatarObjectPath(profileId, prepared)
  const supabase = getSupabase()

  const { error: uploadError } = await supabase.storage
    .from(AVATAR_BUCKET)
    .upload(path, prepared, { contentType: prepared.type, upsert: false })

  if (uploadError) {
    throw new Error('No pudimos subir la foto. Revisá la conexión e intentá de nuevo.')
  }

  const { error: updateError } = await supabase
    .from('profiles')
    .update({ avatar_path: path })
    .eq('id', profileId)

  if (updateError) {
    // Sin puntero, el objeto nuevo no lo usa nadie: se descarta para no dejar basura.
    await removeAvatarObjects([path])
    throw new Error('No pudimos guardar la foto en tu perfil. Probá de nuevo.')
  }

  if (previousPath && previousPath !== path) await removeAvatarObjects([previousPath])

  return path
}

export async function clearAvatar(
  profileId: string,
  previousPath: string | null,
): Promise<void> {
  const supabase = getSupabase()

  const { error } = await supabase
    .from('profiles')
    .update({ avatar_path: null })
    .eq('id', profileId)

  if (error) throw new Error(error.message)

  if (previousPath) await removeAvatarObjects([previousPath])
}

/** Borra objetos del bucket propio. Nunca lanza: es limpieza, no parte del guardado. */
async function removeAvatarObjects(paths: string[]): Promise<void> {
  try {
    await getSupabase().storage.from(AVATAR_BUCKET).remove(paths)
  } catch {
    // La política solo permite borrar dentro de la carpeta propia; si Storage no responde,
    // el objeto queda huérfano y la interfaz no convierte eso en un error para la persona.
  }
}
