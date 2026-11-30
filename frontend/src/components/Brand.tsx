import { Link } from '@tanstack/react-router'

/**
 * La marca: KRONO con el punto dorado, siempre enlace a la portada.
 *
 * Un solo componente porque la marca aparece en dos lugares y no puede divergir: en el encabezado
 * de las rutas públicas y del acceso, y en el renglón superior del riel del área privada —donde el
 * encabezado ya no la repite—. El nombre accesible es el mismo en los dos: es el camino de vuelta
 * a la portada que el riel no ocupa con un enlace suelto.
 */
export function Brand() {
  return (
    <Link to="/" aria-label="Krono, ir a la portada" className="site-brand">
      <span className="font-display text-base font-bold uppercase tracking-[0.34em]">Krono</span>
      <span aria-hidden className="detail-dot" />
    </Link>
  )
}
