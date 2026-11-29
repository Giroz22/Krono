import { PanelLeftClose, PanelLeftOpen } from 'lucide-react'

/**
 * Control de la navegación del área privada: la esconde y la vuelve a mostrar.
 *
 * Vive en el encabezado, a la izquierda del selector de apariencia, y solo en las rutas con
 * sesión. Es un `button` de 44 px con `aria-expanded` y `aria-controls` apuntando al `nav`: el
 * nombre accesible dice qué va a pasar, y el icono —un solo trazo, `aria-hidden`— acompaña.
 * Cuando la barra está oculta, este control es la única puerta a la navegación, así que sigue
 * siendo alcanzable con Tab en el orden natural del encabezado.
 */
export function PanelNavToggle({
  open,
  controls,
  onToggle,
}: {
  open: boolean
  /** `id` del `<nav>` que el botón muestra u oculta. */
  controls: string
  onToggle: () => void
}) {
  const Icon = open ? PanelLeftClose : PanelLeftOpen
  const label = open ? 'Ocultar navegación' : 'Mostrar navegación'

  return (
    <button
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
