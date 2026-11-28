export type Theme = 'dark' | 'light'

export const THEME_STORAGE_KEY = 'krono-theme'

/**
 * Lee el tema que ya aplicó el script de arranque en index.html (evita el destello
 * de tema equivocado antes del primer render de React).
 */
export function readTheme(): Theme {
  return document.documentElement.dataset.theme === 'light' ? 'light' : 'dark'
}

export function applyTheme(theme: Theme): void {
  document.documentElement.dataset.theme = theme
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme)
  } catch {
    // Modo privado o almacenamiento bloqueado: el tema sigue funcionando en esta sesión.
  }
}
