import type { ReactNode } from 'react'
import { mediaUrl, type MediaBucket } from '@/lib/media'

/**
 * Cabecera con banner: la imagen de fondo de arriba, el degradado y la información abajo.
 *
 * `DESIGN.md` § Cabecera con banner: el banner ocupa el ancho, alto fijo y `object-fit: cover`;
 * termina en un degradado hacia el fondo de la página, y **la información arranca donde empieza el
 * degradado** —nunca encima de la foto, donde el contraste se pierde—. Sin banner cargado no hay
 * hueco: el componente devuelve a sus hijos con el espaciado de siempre.
 */
export function BannerHeader({
  bucket,
  path,
  children,
}: {
  bucket: MediaBucket
  path: string | null | undefined
  children: ReactNode
}) {
  const url = mediaUrl(bucket, path)

  if (!url) return <>{children}</>

  return (
    <div className="banner-header">
      {/* Decorativa: el nombre y los datos vienen abajo, en texto real. */}
      <img className="banner-header__image" src={url} alt="" aria-hidden />
      <div className="banner-header__fade" aria-hidden />
      <div className="banner-header__content">{children}</div>
    </div>
  )
}
