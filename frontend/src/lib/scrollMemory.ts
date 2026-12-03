/**
 * Memoria de scroll por URL.
 *
 * Una SPA no conserva dónde estaba la página: al volver, el navegador la rearma desde cero. Esta
 * memoria guarda la posición de cada URL visitada —`pathname` + `search`, así cada pestaña del
 * torneo tiene la suya— en `sessionStorage`, y la devuelve al reentrar. Vive en la sesión del
 * navegador y no en la base: es una comodidad de navegación, no un dato del producto.
 */

const STORE_KEY = 'krono.scroll.positions'
/** Techo de entradas guardadas: más que eso es basura acumulada, no memoria útil. */
const MAX_ENTRIES = 60

type Store = Record<string, number>

function readStore(): Store {
  try {
    const raw = window.sessionStorage.getItem(STORE_KEY)
    if (!raw) return {}
    const parsed: unknown = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? (parsed as Store) : {}
  } catch {
    // Modo privado o almacenamiento lleno: sin memoria se navega igual, no es un fallo.
    return {}
  }
}

function writeStore(store: Store) {
  try {
    window.sessionStorage.setItem(STORE_KEY, JSON.stringify(store))
  } catch {
    // Idem: perder la memoria de scroll nunca puede romper una pantalla.
  }
}

/** Guarda dónde quedó una URL. Reinsertar mueve la entrada al final: lo último usado es lo último que se conserva. */
export function rememberScroll(url: string, top: number): void {
  const store = readStore()
  delete store[url]
  store[url] = Math.max(0, Math.round(top))
  const entries = Object.entries(store)
  writeStore(Object.fromEntries(entries.slice(-MAX_ENTRIES)))
}

/** Dónde quedó una URL, o `null` si es la primera vez. */
export function recallScroll(url: string): number | null {
  const store = readStore()
  const top = store[url]
  return typeof top === 'number' && Number.isFinite(top) ? top : null
}

/** Sólo para los tests: cada caso arranca sin memoria heredada. */
export function forgetScroll(): void {
  try {
    window.sessionStorage.removeItem(STORE_KEY)
  } catch {
    // Nada que limpiar.
  }
}
