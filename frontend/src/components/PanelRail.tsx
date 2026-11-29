import { useEffect, useRef, type RefObject } from 'react'
import { X } from 'lucide-react'
import { PanelNav } from '@/components/PanelNav'

const FOCUSABLE = 'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])'

/**
 * Riel de navegación del área privada: una sola superficie de alto completo, pegada al borde
 * izquierdo del viewport, con la línea vertical del sistema como separador.
 *
 * Se oculta deslizándose hacia la izquierda, fuera de pantalla. El contenido —encabezado
 * incluido— se corre con `padding-inline-start` (lo hace `AppShell`), así que el riel y el
 * encabezado nunca se tapan: no hay pelea de `z-index`, solo dos columnas que conviven.
 *
 * Abajo de 1024 px no hay ancho que descontar sin dejar el contenido sin sitio, así que el mismo
 * riel se comporta como **overlay**: scrim oscuro detrás, ancho `min(280px, 86vw)`, scroll del
 * fondo bloqueado, `role="dialog"` con trampa de foco y cierre por scrim o `Escape`. Al cerrar,
 * el foco vuelve al botón del encabezado que lo abrió. En escritorio no es modal: no hay trampa
 * ni scrim, solo `Escape` como atajo.
 *
 * Cerrado sigue montado —`aria-controls` tiene que resolver y la transición necesita el
 * elemento—, pero `aria-hidden` + `inert` lo sacan del árbol accesible y del orden de tabulación.
 */
export function PanelRail({
  isAdmin,
  navId,
  open,
  modal,
  onClose,
  returnFocusTo,
}: {
  isAdmin: boolean
  navId: string
  open: boolean
  /** Pantalla angosta: el riel es un diálogo, no una columna. */
  modal: boolean
  onClose: () => void
  /** Botón del encabezado que abrió el riel: recibe el foco al cerrar. */
  returnFocusTo: RefObject<HTMLButtonElement | null>
}) {
  const panelRef = useRef<HTMLDivElement>(null)
  const wasOpen = useRef(open)

  useEffect(() => {
    if (!open) return
    const panel = panelRef.current

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.stopPropagation()
        onClose()
        return
      }
      if (!modal || event.key !== 'Tab' || !panel) return

      const items = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE))
      if (items.length === 0) {
        event.preventDefault()
        return
      }
      const first = items[0]!
      const last = items[items.length - 1]!
      const active = document.activeElement
      const inside = active instanceof Node && panel.contains(active)

      if (event.shiftKey && (!inside || active === first)) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && (!inside || active === last)) {
        event.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', onKeyDown)
    const unlock = modal && panel ? lockPageScroll() : undefined

    // Con el riel recién abierto en pantalla angosta, el foco entra en el primer destino: la
    // pantalla de atrás ya está inerte para el teclado.
    if (modal) {
      // El foco entra en el primer destino, no en el botón de cerrar: quien abre la navegación
      // quiere navegar. La salida sigue a un Shift+Tab y en Escape.
      const firstDestination = panel?.querySelector<HTMLElement>(
        'nav a[href], nav button:not([disabled]), nav [tabindex]:not([tabindex="-1"])',
      )
      ;(firstDestination ?? panel?.querySelector<HTMLElement>(FOCUSABLE))?.focus()
    }

    return () => {
      document.removeEventListener('keydown', onKeyDown)
      unlock?.()
    }
  }, [open, modal, onClose])

  // El foco no se queda en un riel que ya no está: vuelve al control que lo abrió.
  useEffect(() => {
    if (wasOpen.current && !open) returnFocusTo.current?.focus()
    wasOpen.current = open
  }, [open, returnFocusTo])

  const dialog = modal && open

  return (
    <>
      {dialog ? <div className="panel-scrim" aria-hidden onClick={onClose} /> : null}

      <aside
        className="panel-rail"
        data-state={open ? 'open' : 'closed'}
        aria-hidden={open ? undefined : true}
        inert={!open}
      >
        <div
          ref={panelRef}
          className="panel-rail__panel"
          role={dialog ? 'dialog' : undefined}
          aria-modal={dialog ? true : undefined}
          aria-label={dialog ? 'Navegación' : undefined}
        >
          <div className="panel-rail__head">
            <p className="label panel-rail__label">Navegación</p>
            {/* En pantalla angosta el riel tapa el botón del encabezado: sin una salida visible,
                cerrar depende de saber que se toca afuera. */}
            {modal ? (
              <button
                type="button"
                className="panel-rail__close"
                onClick={onClose}
                aria-label="Cerrar navegación"
              >
                <X aria-hidden className="icon" size={16} />
              </button>
            ) : null}
          </div>
          <PanelNav isAdmin={isAdmin} navId={navId} />
        </div>
      </aside>
    </>
  )
}

/**
 * Bloquea el scroll del fondo mientras el overlay está abierto, compensando el ancho que deja
 * libre la barra de scroll para que la página no salte al abrirse y cerrarse.
 */
function lockPageScroll(): () => void {
  const { body, documentElement } = document
  const previousOverflow = body.style.overflow
  const previousPadding = body.style.paddingInlineEnd
  const scrollbar = window.innerWidth - documentElement.clientWidth

  body.style.overflow = 'hidden'
  if (scrollbar > 0) body.style.paddingInlineEnd = `${scrollbar}px`

  return () => {
    body.style.overflow = previousOverflow
    body.style.paddingInlineEnd = previousPadding
  }
}
