import { useEffect, useState } from 'react'
import { avatarInitials, avatarPublicUrl } from '@/lib/avatar'

export type AvatarProps = {
  /** Nombre visible: alimenta las iniciales del fallback. */
  name: string | null | undefined
  /** Ruta del objeto en el bucket, no una URL. */
  path?: string | null
  /** Bucket donde vive la foto. El perfil usa `avatars`; el deportista, `player-photos`. */
  bucket?: string
  /** 32 en el encabezado, 96 en el perfil. El archivo original se dibuja a densidad completa. */
  size?: 32 | 96
  /**
   * Texto alternativo. Vacío cuando el nombre ya está al lado del avatar dentro del mismo
   * control: ahí la foto decora y repetir el nombre haría que el lector lo anuncie dos veces.
   */
  alt?: string
  className?: string
}

const sizeClass: Record<32 | 96, string> = {
  32: 'h-8 w-8 text-xs',
  96: 'h-24 w-24 text-2xl',
}

/**
 * Foto de perfil con caída a iniciales.
 *
 * La imagen se pide al leer (`getPublicUrl`), nunca se guarda la URL: si el objeto se borra o
 * Storage no responde, el `onError` deja las iniciales en su lugar sin romper la pantalla.
 */
export function Avatar({
  name,
  path = null,
  bucket,
  size = 32,
  alt = '',
  className = '',
}: AvatarProps) {
  const [failed, setFailed] = useState(false)

  // Una foto nueva (otra ruta) merece otro intento de carga.
  useEffect(() => {
    setFailed(false)
  }, [path])

  const url = failed ? null : avatarPublicUrl(path, bucket)
  const decorative = alt === ''

  return (
    <span
      className={`avatar ${sizeClass[size]} ${className}`}
      role={decorative ? undefined : 'img'}
      aria-label={decorative ? undefined : alt}
      aria-hidden={decorative ? true : undefined}
      data-avatar-size={size}
    >
      {url ? (
        <img
          src={url}
          alt=""
          width={size}
          height={size}
          decoding="async"
          className="h-full w-full object-cover"
          onError={() => setFailed(true)}
        />
      ) : (
        <span className="avatar-initials" aria-hidden>
          {avatarInitials(name)}
        </span>
      )}
    </span>
  )
}
