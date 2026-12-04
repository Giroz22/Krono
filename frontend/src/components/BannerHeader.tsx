import type { ReactNode } from 'react'
import { mediaUrl, type MediaBucket } from '@/lib/media'

/**
 * Cabecera con banner: la imagen ocupa la franja de arriba, a todo el ancho de la ventana, la
 * vuelta va en el borde superior y la información se apoya abajo, sobre el degradado.
 *
 * `DESIGN.md` § Cabecera con banner. La franja (`.banner-header__band`) sale del ancho de
 * contenido con `100vw` y descuenta el riel con `--rail-offset`, así que llega a los bordes de la
 * ventana también en el panel. El velo arranca **antes** que el bloque de datos, para que el texto
 * se lea sobre cualquier foto, y muere en el fondo de la página. Sin banner cargado no hay hueco:
 * el componente devuelve la vuelta y sus hijos con el espaciado de siempre.
 */
export function BannerHeader({
  bucket,
  path,
  top,
  topEnd,
  children,
}: {
  bucket: MediaBucket
  path: string | null | undefined
  /**
   * Contenido del borde superior (la vuelta). Con banner se dibuja sobre la foto; sin banner,
   * delante de los hijos, como cualquier encabezado de pantalla.
   */
  top?: ReactNode
  /** Extremo opuesto del borde superior: la acción de la imagen, del lado del título. */
  topEnd?: ReactNode
  children: ReactNode
}) {
  const url = mediaUrl(bucket, path)

  if (!url) {
    return (
      <>
        {/* Sin foto no hay velo ni franja: el borde superior es un renglón más de la página, en el
            flujo. La fila absoluta de `.banner-header__top` solo tiene sentido sobre la imagen. */}
        {top || topEnd ? (
          <div className="flex items-center justify-between gap-4">
            {top}
            {topEnd}
          </div>
        ) : null}
        {children}
      </>
    )
  }

  return (
    <div className="banner-header">
      <div className="banner-header__band">
        {/* Decorativa: el nombre y los datos vienen abajo, en texto real. */}
        <img className="banner-header__image" src={url} alt="" aria-hidden />
      </div>
      {top || topEnd ? (
        <div className="banner-header__top">
          {top}
          {topEnd}
        </div>
      ) : null}
      <div className="banner-header__content">{children}</div>
    </div>
  )
}
