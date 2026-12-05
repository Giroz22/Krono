import { useRef, useState } from 'react'
import { ImagePlus, type LucideIcon } from 'lucide-react'
import { imageFormatError } from '@/lib/image'
import { uploadImage, type MediaBucket } from '@/lib/media'

/**
 * Botón de subida de una imagen de identidad —banner o foto— con validación previa.
 *
 * No sabe de tablas: sube al bucket en la carpeta del dueño y entrega la ruta para que quien lo usa
 * la guarde por RPC. El error nombra el problema y la salida —formato, peso—, nunca el código HTTP.
 */
export function ImageUpload({
  bucket,
  ownerId,
  label,
  actionLabel,
  onUploaded,
  onError,
  compact = false,
  icon: Icon = ImagePlus,
}: {
  bucket: MediaBucket
  ownerId: string
  /** Nombre accesible: dice qué imagen cambia. */
  label: string
  actionLabel: string
  onUploaded: (path: string) => void | Promise<void>
  onError: (message: string) => void
  /** `true` para un icono solo, dentro de una fila de datos. */
  compact?: boolean
  /** Icono del control; la imagen es el de por defecto. */
  icon?: LucideIcon
}) {
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)

  async function upload(file: File) {
    const problem = imageFormatError(file)
    if (problem) {
      onError(problem)
      return
    }
    setBusy(true)
    try {
      await onUploaded(await uploadImage(bucket, ownerId, file))
    } catch (failure) {
      onError(failure instanceof Error ? failure.message : 'No pudimos subir la imagen. Probá de nuevo.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <button
        type="button"
        className={compact ? 'icon-action' : 'control'}
        aria-label={label}
        title={label}
        disabled={busy}
        onClick={() => input.current?.click()}
      >
        <Icon aria-hidden className="icon" size={16} />
        {compact ? null : busy ? 'Subiendo…' : actionLabel}
      </button>
      <input
        ref={input}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="sr-only"
        aria-label={label}
        onChange={(event) => {
          const file = event.target.files?.[0]
          event.target.value = ''
          if (file) void upload(file)
        }}
      />
    </>
  )
}
