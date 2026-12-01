import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { CircleAlert, CircleCheck, Info, X } from 'lucide-react'

export type FeedbackTone = 'success' | 'error' | 'info'

export type Feedback = { tone: FeedbackTone; message: string }

const icons = {
  success: CircleCheck,
  error: CircleAlert,
  info: Info,
} as const

/**
 * El aviso de una acción se anuncia y se va; solo el error espera a que lo cierren. Antes el
 * «info» se quedaba para siempre, y con dos o tres acciones la pantalla se llenaba de recuadros
 * que nadie sacaba.
 */
const AUTO_DISMISS_MS = 5_000

/**
 * Estado de la confirmación efímera de una acción.
 *
 * `role="status"` en la confirmación y `role="alert"` en el error: el lector de pantalla se
 * entera de que la acción salió bien sin que la persona tenga que buscar el cambio en la tabla.
 */
export function useFeedback() {
  const [feedback, setFeedback] = useState<Feedback | null>(null)
  const timeout = useRef<ReturnType<typeof setTimeout> | null>(null)

  const clear = useCallback(() => {
    if (timeout.current) clearTimeout(timeout.current)
    timeout.current = null
    setFeedback(null)
  }, [])

  const announce = useCallback((next: Feedback) => {
    if (timeout.current) clearTimeout(timeout.current)
    setFeedback(next)
    if (next.tone !== 'error') {
      timeout.current = setTimeout(() => setFeedback(null), AUTO_DISMISS_MS)
    }
  }, [])

  useEffect(() => () => {
    if (timeout.current) clearTimeout(timeout.current)
  }, [])

  return { feedback, announce, clear }
}

/**
 * Aviso de una acción, en una **ventanita arriba de la pantalla**.
 *
 * El aviso no vive dentro del formulario que lo produjo: un resultado que aparece abajo del pliegue
 * es un resultado que nadie lee. Se muestra sobre el borde superior, se apila si hay varios y se
 * va solo cuando es una confirmación; el error espera a que la persona lo cierre.
 *
 * Se monta en un contenedor único al final del `body` para que no lo recorte ningún `overflow` ni
 * quede debajo de un panel. La API no cambia: quien anuncia sigue usando `useFeedback().announce`.
 */
export function ActionFeedback({
  feedback,
  focusRef,
  onDismiss,
}: {
  feedback: Feedback | null
  /** Para llevar el foco al aviso después de un fallo: el teclado y el lector lo encuentran. */
  focusRef?: RefObject<HTMLDivElement | null>
  /** Cerrar a mano. Sin esto, solo la confirmación se va sola. */
  onDismiss?: () => void
}) {
  const [container, setContainer] = useState<HTMLElement | null>(null)

  useEffect(() => {
    setContainer(toastStack())
  }, [])

  if (!feedback || !container) return null
  const Icon = icons[feedback.tone]

  return createPortal(
    <div
      ref={focusRef}
      tabIndex={focusRef ? -1 : undefined}
      className="feedback toast"
      data-tone={feedback.tone}
      role={feedback.tone === 'error' ? 'alert' : 'status'}
      aria-live={feedback.tone === 'error' ? 'assertive' : 'polite'}
    >
      <Icon aria-hidden className="icon feedback__icon" size={16} />
      <div className="feedback__body">{feedback.message}</div>
      {onDismiss ? (
        <button
          type="button"
          className="toast__close"
          aria-label="Descartar aviso"
          onClick={onDismiss}
        >
          <X aria-hidden className="icon" size={14} />
        </button>
      ) : null}
    </div>,
    container,
  )
}

/**
 * Contenedor único de avisos: `position: fixed` sobre el borde superior, centrado. Se crea una vez
 * y se reutiliza; existe fuera del árbol de React a propósito.
 */
function toastStack(): HTMLElement {
  const existing = document.getElementById('krono-toasts')
  if (existing) return existing

  const stack = document.createElement('div')
  stack.id = 'krono-toasts'
  stack.className = 'toast-stack'
  document.body.appendChild(stack)
  return stack
}
