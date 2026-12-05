/**
 * Preferencia de la navegación del área privada.
 *
 * En escritorio el riel tiene dos formas del mismo estado «visible»: **expandido** (232 px, con
 * etiquetas) y **minimizado** (solo iconos). No hay un tercer «oculto» en escritorio: la
 * navegación nunca desaparece del todo, se achica, y por eso el control para abrirla sigue siempre
 * a mano, dentro del propio riel.
 *
 * Se lee antes del primer render del layout (inicializador de `useState`), así cambiar de ruta no
 * muestra el riel en una forma para cambiarla un cuadro después. **Sin preferencia, el riel abre
 * minimizado**: es el estado que deja el ancho para el trabajo —una tabla de plantel o un cuadro de
 * playoff no caben en 232 px de riel— y las etiquetas están a un clic. El pie del riel ya dice
 * *Ajustes* con su nombre accesible y el `title`, así que minimizado nadie queda sin saber qué
 * toca.
 *
 * `open` y `closed` son los valores del esquema anterior y se siguen leyendo, mapeados a
 * expandido y minimizado, para que nadie pierda su elección al actualizar.
 */
export const PANEL_NAV_STORAGE_KEY = 'krono-panel-nav'

export type PanelSection = 'tournaments' | 'teams' | 'invites' | 'admin'

/**
 * Apartado del área privada al que pertenece una ruta.
 *
 * *Torneos* no es solo `/panel`: el alta (`/panel/torneos/nuevo`) y el detalle
 * (`/panel/torneos/$slug`) son pantallas del mismo apartado, y tienen que marcarlo como actual
 * para que el riel diga dónde está la persona. No alcanza con quitarle `exact` al `Link`: el
 * router resuelve `/panel` por prefijo y entonces `/panel/ajustes` —que no es un apartado del
 * riel— quedaría marcado también. La regla vive acá, en una sola función, en vez de repartirse
 * entre enlaces.
 *
 * `Ajustes` no es un apartado del riel: es configuración de la persona y vive en su menú, así que
 * `/panel/ajustes` no marca ningún destino.
 *
 * *Equipos* es su propio apartado y también su página de detalle (`/panel/equipos/*`), igual
 * que *Torneos* con el alta y el detalle. *Invitaciones* es una sola pantalla, sin detalle.
 */
export function panelSection(pathname: string): PanelSection | null {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname
  if (path === '/panel' || path === '/panel/torneos' || path.startsWith('/panel/torneos/')) {
    return 'tournaments'
  }
  if (path === '/panel/equipos' || path.startsWith('/panel/equipos/')) return 'teams'
  if (path === '/panel/invitaciones') return 'invites'
  if (path === '/admin' || path.startsWith('/admin/')) return 'admin'
  return null
}

export function readPanelNavExpanded(): boolean {
  try {
    const stored = localStorage.getItem(PANEL_NAV_STORAGE_KEY)
    // Solo la elección explícita de abrir ensancha el riel: sin preferencia —o con un valor que
    // este esquema no conoce— arranca minimizado, que es el estado por defecto del área privada.
    return stored === 'expanded' || stored === 'open'
  } catch {
    // Almacenamiento bloqueado: la barra sigue funcionando, solo no se recuerda.
    return false
  }
}

export function writePanelNavExpanded(expanded: boolean): void {
  try {
    localStorage.setItem(PANEL_NAV_STORAGE_KEY, expanded ? 'expanded' : 'compact')
  } catch {
    // Modo privado o almacenamiento bloqueado: la elección vale para esta sesión.
  }
}
