import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import { CircleAlert, CircleCheck, Info } from 'lucide-react'

export type FeedbackTone = 'success' | 'error' | 'info'

export type Feedback = { tone: FeedbackTone; message: string }

const icons = {
  success: CircleCheck,
  error: CircleAlert,
  info: Info,
} as const

/** La confirmación de una acción se anuncia y se va; el error se queda hasta la próxima acción. */
const SUCCESS_TIMEOUT_MS = 7_000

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
    if (next.tone === 'success') {
      timeout.current = setTimeout(() => setFeedback(null), SUCCESS_TIMEOUT_MS)
    }
  }, [])

  useEffect(() => () => {
    if (timeout.current) clearTimeout(timeout.current)
  }, [])

  return { feedback, announce, clear }
}

export function ActionFeedback({
  feedback,
  focusRef,
}: {
  feedback: Feedback | null
  /** Para llevar el foco al aviso después de un fallo: el teclado y el lector lo encuentran. */
  focusRef?: RefObject<HTMLDivElement | null>
}) {
  if (!feedback) return null
  const Icon = icons[feedback.tone]

  return (
    <div
      ref={focusRef}
      tabIndex={focusRef ? -1 : undefined}
      className="feedback"
      data-tone={feedback.tone}
      role={feedback.tone === 'error' ? 'alert' : 'status'}
      aria-live={feedback.tone === 'error' ? 'assertive' : 'polite'}
    >
      <Icon aria-hidden className="icon feedback__icon" size={16} />
      <div className="feedback__body">{feedback.message}</div>
    </div>
  )
}
