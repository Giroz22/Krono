/**
 * Preparación de imágenes antes de subirlas.
 *
 * El problema real: una foto de teléfono pesa entre 3 y 8 MB y llega en HEIC; los buckets aceptan
 * PNG, JPEG o WebP y 2 MB (fotos) o 4 MB (banners). El navegador, no el servidor, es el lugar para
 * achicarla: se decodifica, se limita el lado mayor y se vuelve a codificar en JPEG hasta entrar en
 * el límite. Así la subida no falla por peso ni por un formato que el bucket no acepta.
 *
 * No usa dependencias: `createImageBitmap` + `canvas` son estándar. La orientación EXIF se respeta
 * al decodificar (`from-image`), así una foto vertical no se guarda acostada.
 */

/** Más que esto no se intenta decodificar: evita colgar la pestaña con un archivo enorme. */
export const IMAGE_SOURCE_MAX_BYTES = 30 * 1024 * 1024

/** Lado mayor de salida: 2048 para un banner, 1024 para una foto que se mira a 96 px. */
export const IMAGE_MAX_DIMENSION = {
  banner: 2048,
  photo: 1024,
} as const

/** Límites de los buckets, en bytes. El bucket `avatars` y las fotos comparten los 2 MB. */
export const IMAGE_MAX_BYTES = {
  banner: 4 * 1024 * 1024,
  photo: 2 * 1024 * 1024,
} as const

const SUPPORTED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp'])
const ALREADY_LIGHT_BYTES = 1024 * 1024

/** Solo se rechaza lo que no es una imagen; el formato concreto se resuelve al recodificar. */
export function imageFormatError(file: Pick<File, 'type'> & { name?: string }): string | null {
  if (file.type.startsWith('image/')) return null
  // Algunos selectores del sistema no declaran el tipo del archivo: la extensión alcanza para
  // intentar decodificarlo. Si no se puede, el error de decodificación lo explica.
  const extension = (file.name ?? '').split('.').pop()?.toLowerCase() ?? ''
  if (['jpg', 'jpeg', 'png', 'webp', 'heic', 'heif', 'avif', 'gif'].includes(extension)) return null
  return 'Elegí una imagen PNG, JPEG o WebP. El formato de ese archivo no está permitido.'
}

/** Escala proporcional para que el lado mayor no pase de `maxDimension`. Nunca agranda. */
export function scaledDimensions(
  width: number,
  height: number,
  maxDimension: number,
): { width: number; height: number } {
  const scale = Math.min(1, maxDimension / Math.max(width, height))
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  }
}

/**
 * Devuelve un archivo listo para el bucket: el mismo si ya es liviano y de un formato aceptado, o
 * una copia JPEG achicada si pesa de más o viene en otro formato. Lanza con un mensaje para la
 * persona cuando no se puede decodificar o achicar.
 */
export async function prepareImage(
  file: File,
  options: { maxBytes: number; maxDimension: number },
): Promise<File> {
  const formatProblem = imageFormatError(file)
  if (formatProblem) throw new Error(formatProblem)

  if (file.size > IMAGE_SOURCE_MAX_BYTES) {
    throw new Error('La imagen pesa más de 30 MB. Elegí una más chica o sacale una captura.')
  }

  if (SUPPORTED_TYPES.has(file.type) && file.size <= ALREADY_LIGHT_BYTES) return file

  if (typeof document === 'undefined') {
    throw new Error('No pudimos preparar la imagen en este navegador.')
  }

  const decoded = await decodeImage(file)
  try {
    let target = scaledDimensions(decoded.width, decoded.height, options.maxDimension)
    const canvas = document.createElement('canvas')

    // Hasta cuatro pasadas: primero baja la calidad; si no alcanza, achica la imagen.
    for (let attempt = 0; attempt < 4; attempt += 1) {
      canvas.width = target.width
      canvas.height = target.height
      const context = canvas.getContext('2d')
      if (!context) throw new Error('No pudimos preparar la imagen en este navegador.')

      // Fondo del sistema: una PNG con transparencia no se vuelve un cuadrado negro.
      context.fillStyle = '#101714'
      context.fillRect(0, 0, target.width, target.height)
      context.imageSmoothingQuality = 'high'
      context.drawImage(decoded.source, 0, 0, target.width, target.height)

      for (const quality of [0.88, 0.78, 0.68, 0.55]) {
        const blob = await toBlob(canvas, quality)
        if (blob.size <= options.maxBytes) {
          return new File([blob], `${fileBaseName(file.name)}.jpg`, {
            type: 'image/jpeg',
            lastModified: Date.now(),
          })
        }
      }

      target = scaledDimensions(target.width, target.height, Math.round(Math.max(target.width, target.height) * 0.8))
    }

    throw new Error('No pudimos achicar la imagen lo suficiente. Probá con una más chica.')
  } finally {
    decoded.release()
  }
}

type DecodedImage = {
  source: CanvasImageSource
  width: number
  height: number
  release: () => void
}

async function decodeImage(file: File): Promise<DecodedImage> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        release: () => bitmap.close(),
      }
    } catch {
      // Safari viejo no entiende `imageOrientation`; se intenta por `<img>`.
    }
  }

  const url = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = url
    await new Promise<void>((resolve, reject) => {
      if (image.decode) {
        image.decode().then(resolve).catch(reject)
        return
      }
      image.onload = () => resolve()
      image.onerror = () => reject(new Error('decode_failed'))
    })
    return {
      source: image,
      width: image.naturalWidth,
      height: image.naturalHeight,
      release: () => URL.revokeObjectURL(url),
    }
  } catch {
    URL.revokeObjectURL(url)
    throw new Error(
      'No pudimos abrir esa imagen. Los formatos HEIC del iPhone suelen fallar: compartila como JPG o sacale una captura.',
    )
  }
}

function toBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('La imagen no se pudo convertir.'))),
      'image/jpeg',
      quality,
    )
  })
}

function fileBaseName(name: string): string {
  const base = name.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9_-]+/g, '-').slice(0, 40)
  return base || 'imagen'
}
