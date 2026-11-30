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
