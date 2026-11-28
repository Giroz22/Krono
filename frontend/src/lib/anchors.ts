/** Anclas internas que viajan en la URL (`/panel#mi-perfil`). */

export const PROFILE_SECTION_ID = 'mi-perfil'

/**
 * Lleva el foco visual a una sección de la pantalla actual.
 *
 * Con enrutado del lado del cliente, cambiar solo el hash no dispara el salto nativo del
 * navegador, y al llegar desde otra ruta el destino todavía no existe en el DOM. Por eso se
 * reintenta unos cuadros antes de rendirse.
 */
export function scrollToSection(id: string, attempt = 0): void {
  const target = document.getElementById(id)
  if (target) {
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
    target.scrollIntoView({ block: 'start', behavior: reduceMotion ? 'auto' : 'smooth' })
    return
  }
  if (attempt < 30) requestAnimationFrame(() => scrollToSection(id, attempt + 1))
}
