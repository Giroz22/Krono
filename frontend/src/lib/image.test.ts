import { describe, expect, it } from 'vitest'
import { imageFormatError, prepareImage, scaledDimensions } from '@/lib/image'

/**
 * La preparación de imágenes: lo que se decide sin tocar el canvas (formato y tamaño de salida) y
 * el atajo que deja intacta una imagen que ya entra en el bucket.
 */
describe('preparación de imágenes', () => {
  it('acepta cualquier imagen y rechaza lo que no lo es', () => {
    expect(imageFormatError({ type: 'image/jpeg' })).toBeNull()
    expect(imageFormatError({ type: 'image/heic' })).toBeNull()
    expect(imageFormatError({ type: 'application/pdf' })).toMatch(/PNG, JPEG o WebP/i)
  })

  it('limita el lado mayor sin agrandar ni deformar', () => {
    expect(scaledDimensions(4000, 3000, 1024)).toEqual({ width: 1024, height: 768 })
    expect(scaledDimensions(4000, 1000, 2048)).toEqual({ width: 2048, height: 512 })
    expect(scaledDimensions(800, 600, 2048)).toEqual({ width: 800, height: 600 })
    expect(scaledDimensions(3000, 6000, 1024)).toEqual({ width: 512, height: 1024 })
  })

  it('no recodifica una imagen liviana que el bucket ya acepta', async () => {
    const file = new File([new Uint8Array(1024)], 'foto.png', { type: 'image/png' })
    await expect(
      prepareImage(file, { maxBytes: 2 * 1024 * 1024, maxDimension: 1024 }),
    ).resolves.toBe(file)
  })
})
