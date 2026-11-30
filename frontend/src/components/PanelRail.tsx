import { useEffect, useRef, type ReactNode, type RefObject } from 'react'
import { LogOut, X } from 'lucide-react'
import { Brand } from '@/components/Brand'
import { PanelNav } from '@/components/PanelNav'
import { PanelNavToggle } from '@/components/PanelNavToggle'
import { ThemeToggle } from '@/components/ThemeToggle'
import { signOutCurrentUser } from '@/features/auth/session'

const FOCUSABLE = 'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])'

/**
 * Riel de navegación del área privada: una sola superficie de alto completo, pegada al borde
 * izquierdo del viewport, con la línea vertical del sistema como separador.
 *
 * En escritorio tiene **dos formas** y las dos son estado visible: expandido (232 px, con
 * etiquetas) y **minimizado** (solo iconos, 72 px). La parte superior del riel muestra la marca
 * —el encabezado no la repite en el área privada— y, a su izquierda, el control que alterna las
 * dos formas: minimizado no hay un lugar afuera donde ponerlo, y expandido ocupa el renglón que
 * antes era del rótulo. El contenido —encabezado incluido— se corre con `padding-inline-start`
 * (lo hace `AppShell`), así que el riel y el encabezado nunca se tapan: no hay pelea de
 * `z-index`, solo dos columnas que conviven.
 *
 * Abajo de 1024 px no hay ancho que descontar sin dejar el contenido sin sitio, así que el mismo
 * riel se comporta como **overlay**: scrim oscuro detrás, ancho `min(280px, 86vw)`, scroll del
 * fondo bloqueado, `role="dialog"` con trampa de foco y cierre por scrim, `Escape` o el botón del
 * renglón superior. Al cerrar, el foco vuelve al botón del encabezado que lo abrió, porque ahí no
 * hay riel donde volver. En escritorio no es modal: no hay trampa ni scrim.
 * Cerrado (solo pantalla angosta) sigue montado —`aria-controls` tiene que resolver y la
 * transición necesita el elemento—, pero `aria-hidden` + `inert` lo sacan del árbol accesible y
 * del orden de tabulación.
 */
export function PanelRail({
  isAdmin,
  navId,
  open,
  compact,
  modal,
  onToggle,
  onClose,
  returnFocusTo,
  toggleRef,
  account,
}: {
  isAdmin: boolean
  navId: string
  open: boolean
  /** Riel minimizado: solo iconos. Nunca en el overlay de pantalla angosta. */
  compact: boolean
  /** Pantalla angosta: el riel es un diálogo, no una columna. */
  modal: boolean
  /** Alterna expandido/minimizado en escritorio. */
  onToggle: () => void
  onClose: () => void
  /** Botón del encabezado que abrió el overlay: recibe el foco al cerrar. */
  returnFocusTo: RefObject<HTMLButtonElement | null>
  /** El propio control del riel, para devolverle el foco si hiciera falta. */
  toggleRef: RefObject<HTMLButtonElement | null>
  /** Entrada de cuenta (`SessionEntry`): en el área privada vive al pie, no en un encabezado. */
  account: ReactNode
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

    // Con el overlay recién abierto en pantalla angosta, el foco entra en el primer destino: la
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

  // El foco no se queda en un overlay que ya no está: vuelve al control del encabezado.
  useEffect(() => {
    if (wasOpen.current && !open && modal) returnFocusTo.current?.focus()
    wasOpen.current = open
  }, [open, modal, returnFocusTo])

  const dialog = modal && open

  return (
    <>
      {dialog ? <div className="panel-scrim" aria-hidden onClick={onClose} /> : null}

      <aside
        className="panel-rail"
        data-state={open ? 'open' : 'closed'}
        data-compact={compact ? 'true' : 'false'}
        data-modal={modal ? 'true' : 'false'}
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
          {/* Masthead: la marca en el borde de la grilla (24 px) y el control del riel en el
              extremo derecho de ese mismo renglón, como el control de una ventana. Minimizado
              queda solo el control, centrado: es lo único que entra en 72 px. En el overlay la
              marca se dibuja acá —el encabezado está tapado— y la salida visible es la X. */}
          <div className="panel-rail__head">
            {compact && !modal ? null : <Brand />}
            {modal ? (
              <button
                type="button"
                className="panel-rail__close"
                onClick={onClose}
                aria-label="Cerrar navegación"
              >
                <X aria-hidden className="icon" size={16} />
              </button>
            ) : (
              <PanelNavToggle
                expanded={!compact}
                controls={navId}
                onToggle={onToggle}
                buttonRef={toggleRef}
                expandedLabel="Minimizar navegación"
                collapsedLabel="Expandir navegación"
              />
            )}
          </div>
          <PanelNav isAdmin={isAdmin} navId={navId} compact={compact} />

          {/* Bloque de la persona, al pie y debajo de su regla: apariencia, cuenta y salida. En el
              área privada no hay encabezado donde ponerlo. Minimizado quedan solo la salida y los
              destinos: la apariencia y la cuenta vuelven al expandir, porque un menú de 18 rem no
              entra en 72 px. */}
          <div className="panel-rail__person">
            <ThemeToggle />
            <hr className="rule" />
            <div className="panel-rail__account">
              {account}
              <button
                type="button"
                className="panel-rail__signout"
                title={compact ? 'Cerrar sesión' : undefined}
                onClick={() => void signOutCurrentUser()}
              >
                <LogOut aria-hidden className="icon" size={16} />
                <span className={compact ? 'sr-only' : 'panel-nav__text'}>Cerrar sesión</span>
              </button>
            </div>
          </div>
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
