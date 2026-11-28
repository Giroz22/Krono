import type { ReactNode, RefObject } from 'react'
import { CircleAlert } from 'lucide-react'

export type AuthAlertProps = {
  children: ReactNode
  /** Acción de recuperación dentro del aviso (por ejemplo, reenviar la confirmación). */
  action?: ReactNode
  alertRef?: RefObject<HTMLDivElement | null>
}

/**
 * Aviso de error del formulario. Lleva icono y frase además del color, y se puede enfocar
 * para que el teclado y el lector de pantalla lo encuentren después de un envío fallido.
 */
export function AuthAlert({ children, action, alertRef }: AuthAlertProps) {
  return (
    <div ref={alertRef} tabIndex={-1} className="auth-alert" role="alert">
      <CircleAlert aria-hidden className="icon auth-alert__icon" size={16} />
      <div className="min-w-0 flex-1">
        <div className="auth-alert__body">{children}</div>
        {action ? <div className="mt-3">{action}</div> : null}
      </div>
    </div>
  )
}
