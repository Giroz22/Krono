import { PanelLeftClose, PanelLeftOpen } from 'lucide-react'
import type { RefObject } from 'react'

/**
 * Control del riel de navegación: lo achica a iconos y lo vuelve a expandir.
 *
 * Vive **dentro del riel**, en su renglón superior: en escritorio reemplaza al rótulo
 * `Navegación` cuando el riel está minimizado, y en pantalla angosta el riel lo usa para cerrar
 * el overlay. Como el riel minimizado nunca desaparece, el control sigue a mano sin ocupar un
 * lugar en el encabezado.
 *
 * Es un `button` de 44 px con `aria-expanded` y `aria-controls` apuntando al `nav`: el nombre
 * accesible dice qué va a pasar, y el icono —un solo trazo, `aria-hidden`— acompaña.
 *
 * Sin caja hasta el hover: el riel ya tiene la línea del sistema como separador y una caja
 * alrededor del control competiría con los destinos.
 */
export function PanelNavToggle({
  expanded,
  controls,
  onToggle,
  buttonRef,
  expandedLabel = 'Ocultar navegación',
  collapsedLabel = 'Mostrar navegación',
}: {
  /** El riel está expandido (con etiquetas) o minimizado (solo iconos). */
  expanded: boolean
  /** `id` del `<nav>` que el botón muestra u oculta. */
  controls: string
  onToggle: () => void
  /** El riel devuelve el foco acá cuando el overlay se cierra. */
  buttonRef?: RefObject<HTMLButtonElement | null>
  /** Nombres accesibles; cambian según el riel sea columna o overlay. */
  expandedLabel?: string
  collapsedLabel?: string
}) {
  const Icon = expanded ? PanelLeftClose : PanelLeftOpen
  const label = expanded ? expandedLabel : collapsedLabel

  return (
    <button
      ref={buttonRef}
      type="button"
      className="nav-toggle"
      aria-expanded={expanded}
      aria-controls={controls}
      aria-label={label}
      title={label}
      onClick={onToggle}
    >
      <Icon aria-hidden className="icon" size={16} />
    </button>
  )
}
