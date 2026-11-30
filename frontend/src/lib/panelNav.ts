/**
 * Preferencia de la navegación del área privada.
 *
 * En escritorio el riel tiene dos formas del mismo estado «visible»: **expandido** (232 px, con
 * etiquetas) y **minimizado** (solo iconos). No hay un tercer «oculto» en escritorio: la
 * navegación nunca desaparece del todo, se achica, y por eso el control para abrirla sigue siempre
 * a mano, dentro del propio riel.
 *
 * Se lee antes del primer render del layout (inicializador de `useState`), así cambiar de ruta no
 * muestra el riel expandido para achicarlo un cuadro después. Sin preferencia, el riel abre
 * expandido: quien entra por primera vez ve las etiquetas.
 *
 * `open` y `closed` son los valores del esquema anterior y se siguen leyendo, mapeados a
 * expandido y minimizado, para que nadie pierda su elección al actualizar.
 */
export const PANEL_NAV_STORAGE_KEY = 'krono-panel-nav'

export type PanelSection = 'tournaments' | 'admin'

/**
 * Apartado del área privada al que pertenece una ruta.
 *
 * *Mis torneos* no es solo `/panel`: el alta (`/panel/torneos/nuevo`) y el detalle
 * (`/panel/torneos/$slug`) son pantallas del mismo apartado, y tienen que marcarlo como actual
 * para que el riel diga dónde está la persona. No alcanza con quitarle `exact` al `Link`: el
 * router resuelve `/panel` por prefijo y entonces `/panel/ajustes` —que no es un apartado del
 * riel— quedaría marcado también. La regla vive acá, en una sola función, en vez de repartirse
 * entre enlaces.
 *
 * `Ajustes` no es un apartado del riel: es configuración de la persona y vive en su menú, así que
 * `/panel/ajustes` no marca ningún destino.
 */
export function panelSection(pathname: string): PanelSection | null {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname
  if (path === '/panel' || path === '/panel/torneos' || path.startsWith('/panel/torneos/')) {
    return 'tournaments'
  }
  if (path === '/admin' || path.startsWith('/admin/')) return 'admin'
  return null
}

export function readPanelNavExpanded(): boolean {
  try {
    const stored = localStorage.getItem(PANEL_NAV_STORAGE_KEY)
    return stored !== 'compact' && stored !== 'closed'
  } catch {
    // Almacenamiento bloqueado: la barra sigue funcionando, solo no se recuerda.
    return true
  }
}

export function writePanelNavExpanded(expanded: boolean): void {
  try {
    localStorage.setItem(PANEL_NAV_STORAGE_KEY, expanded ? 'expanded' : 'compact')
  } catch {
    // Modo privado o almacenamiento bloqueado: la elección vale para esta sesión.
  }
}
