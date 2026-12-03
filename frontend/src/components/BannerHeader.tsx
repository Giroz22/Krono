import type { ReactNode } from 'react'
import { mediaUrl, type MediaBucket } from '@/lib/media'

/**
 * Cabecera con banner: la imagen ocupa la franja de arriba, a todo el ancho de la ventana, y la
 * información va debajo, en la grilla.
 *
 * `DESIGN.md` § Cabecera con banner. La franja (`.banner-header__band`) sale del ancho de
 * contenido con `100vw` y descuenta el riel con `--rail-offset`, así que llega a los bordes de la
 * ventana también en el panel. La información va abajo, alineada a la grilla, y **el degradado
 * arranca justo con ella** y muere en el fondo de la página: el texto nunca queda sobre la foto
 * desnuda, donde el contraste se pierde. Sin banner cargado no hay hueco: el componente devuelve a
 * sus hijos con el espaciado de siempre.
 */
export function BannerHeader({
  bucket,
  path,
  veilFrom = 'content',
  children,
}: {
  bucket: MediaBucket
  path: string | null | undefined
  /**
   * Dónde arranca el degradado. `content` (por defecto) lo hace con la información; `tabs` lo
   * baja hasta la barra de secciones del torneo, que es el borde de abajo de la foto.
   */
  veilFrom?: 'content' | 'tabs'
  children: ReactNode
}) {
  const url = mediaUrl(bucket, path)

  if (!url) return <>{children}</>

  return (
    <div className="banner-header" data-veil={veilFrom}>
      <div className="banner-header__band">
        {/* Decorativa: el nombre y los datos vienen abajo, en texto real. */}
        <img className="banner-header__image" src={url} alt="" aria-hidden />
      </div>
      <div className="banner-header__content">{children}</div>
    </div>
  )
}
