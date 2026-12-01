import { useEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

/**
 * Ventana centrada del sistema: `role="dialog"`, fondo oscurecido, salida visible y `Escape`.
 *
 * Se usa cuando el detalle de una fila no cabe —o no debe caber— en la lista: el equipo con su
 * plantel, el deportista con sus datos. Bloquea el scroll del fondo, atrapa el foco y lo devuelve
 * a quien la abrió al cerrarse; el teclado nunca queda detrás del overlay.
 */
export function Dialog({
  title,
  onClose,
  children,
  size = 'md',
}: {
  title: string
  onClose: () => void
  children: ReactNode
  /** `lg` para ventanas de trabajo, donde hay secciones o formularios largos. */
  size?: 'md' | 'lg'
}) {
  const panelRef = useRef<HTMLDivElement>(null)
  const opener = useRef<HTMLElement | null>(null)
  // `onClose` llega como función nueva en cada render (la pantalla de atrás se refresca cada
  // segundo mientras corre el reloj). Si el efecto dependiera de ella, se rearmaría en cada tick y
  // volvería a robar el foco: el desplegable se cerraba y no se podía escribir.
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  useEffect(() => {
    opener.current = document.activeElement as HTMLElement | null
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    // El foco entra en el primer control de la ventana, no en el fondo.
    const frame = requestAnimationFrame(() => {
      const first = panelRef.current?.querySelector<HTMLElement>(FOCUSABLE)
      ;(first ?? panelRef.current)?.focus()
    })

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.stopPropagation()
        onCloseRef.current()
        return
      }
      if (event.key !== 'Tab' || !panelRef.current) return

      const items = Array.from(panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE))
      if (items.length === 0) return
      const first = items[0]!
      const last = items[items.length - 1]!
      const active = document.activeElement
      const inside = active instanceof Node && panelRef.current.contains(active)

      if (event.shiftKey && (!inside || active === first)) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && (!inside || active === last)) {
        event.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', onKeyDown)
    return () => {
      cancelAnimationFrame(frame)
      document.removeEventListener('keydown', onKeyDown)
      document.body.style.overflow = previousOverflow
      opener.current?.focus()
    }
  }, [])

  return createPortal(
    <div className="dialog-overlay" onClick={onClose}>
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        className={size === 'lg' ? 'dialog dialog--lg' : 'dialog'}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="dialog__head">
          <h2 className="dialog__title">{title}</h2>
          <button
            type="button"
            className="icon-action"
            aria-label="Cerrar"
            title="Cerrar"
            onClick={onClose}
          >
            <X aria-hidden className="icon" size={16} />
          </button>
        </div>
        <div className="dialog__body">{children}</div>
      </div>
    </div>,
    document.body,
  )
}
