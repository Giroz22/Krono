import type { ReactNode } from 'react'
import { mediaUrl, type MediaBucket } from '@/lib/media'

/**
 * Cabecera con banner: la imagen ocupa la franja de arriba a todo el ancho de la ventana y se ve
 * **completa**, con el alto que le da su propia proporción. La vuelta y el control de la imagen van
 * en un renglón arriba de la foto, sobre la página; la información va debajo. Nada se apoya encima
 * de la imagen: un banner puede traer su propio texto y no admite otro encima.
 *
 * `DESIGN.md` § Cabecera con banner. La franja (`.banner-header__band`) sale del ancho de
 * contenido con `100vw` y descuenta el riel con `--rail-offset`, así que llega a los bordes de la
 * ventana también en el panel. Sin banner cargado no hay hueco: el componente devuelve la vuelta y
 * sus hijos con el espaciado de siempre.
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
            flujo. La fila de `.banner-header__top` es la misma en los dos casos. */}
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
      {/* La vuelta y el control de la imagen van sobre la página, no sobre la foto: el banner se
          muestra entero, sin velo ni texto que lo tape. */}
      {top || topEnd ? (
        <div className="banner-header__top">
          {top}
          {topEnd}
        </div>
      ) : null}
      <div className="banner-header__band">
        {/* Decorativa: el nombre y los datos vienen abajo, en texto real. */}
        <img className="banner-header__image" src={url} alt="" aria-hidden />
      </div>
      <div className="banner-header__content">{children}</div>
    </div>
  )
}
