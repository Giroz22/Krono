import { PanelLeftClose, PanelLeftOpen } from 'lucide-react'
import type { RefObject } from 'react'

/**
 * Control del riel de navegación: lo oculta y lo vuelve a mostrar.
 *
 * Vive en el encabezado, **a la izquierda de la marca**, y solo en las rutas con sesión. Es un
 * `button` de 44 px con `aria-expanded` y `aria-controls` apuntando al `nav`: el nombre accesible
 * dice qué va a pasar, y el icono —un solo trazo, `aria-hidden`— acompaña.
 *
 * Sin caja hasta el hover: el encabezado ya tiene dos controles con borde a la derecha y una
 * tercera caja delante de KRONO competiría con la marca.
 */
export function PanelNavToggle({
  open,
  controls,
  onToggle,
  buttonRef,
}: {
  open: boolean
  /** `id` del `<nav>` que el botón muestra u oculta. */
  controls: string
  onToggle: () => void
  /** El riel devuelve el foco acá cuando se cierra. */
  buttonRef?: RefObject<HTMLButtonElement | null>
}) {
  const Icon = open ? PanelLeftClose : PanelLeftOpen
  const label = open ? 'Ocultar navegación' : 'Mostrar navegación'

  return (
    <button
      ref={buttonRef}
      type="button"
      className="nav-toggle"
      aria-expanded={open}
      aria-controls={controls}
      aria-label={label}
      title={label}
      onClick={onToggle}
    >
      <Icon aria-hidden className="icon" size={16} />
    </button>
  )
}
