/**
 * Preferencia de la navegación del área privada.
 *
 * Se lee antes del primer render del layout (inicializador de `useState`), así cambiar de ruta no
 * muestra la barra y después la esconde. El valor guardado es la preferencia explícita de la
 * persona: sin preferencia, la navegación se muestra.
 */
export const PANEL_NAV_STORAGE_KEY = 'krono-panel-nav'

export function readPanelNavOpen(): boolean {
  try {
    return localStorage.getItem(PANEL_NAV_STORAGE_KEY) !== 'closed'
  } catch {
    // Almacenamiento bloqueado: la barra sigue funcionando, solo no se recuerda.
    return true
  }
}

export function writePanelNavOpen(open: boolean): void {
  try {
    localStorage.setItem(PANEL_NAV_STORAGE_KEY, open ? 'open' : 'closed')
  } catch {
    // Modo privado o almacenamiento bloqueado: la elección vale para esta sesión.
  }
}
