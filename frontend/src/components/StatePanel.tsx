import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'

export type StatePanelProps = {
  icon: LucideIcon
  /** Rótulo del bloque: qué se está mirando, no adorno. */
  label: string
  title: string
  children?: ReactNode
  /** Acción de recuperación (reintentar) o siguiente paso real. Nunca un enlace muerto. */
  action?: ReactNode
}

/**
 * Estado de un bloque de datos: vacío, error o no configurado.
 *
 * Es un panel con etiqueta, titular y una línea que explica qué va a aparecer ahí. Un espacio
 * en blanco no informa; esto sí, y siempre dice cuál es el próximo paso.
 */
export function StatePanel({ icon: Icon, label, title, children, action }: StatePanelProps) {
  return (
    <div className="panel px-5 py-6 sm:px-7 sm:py-8">
      <div className="sm:grid sm:grid-cols-[minmax(0,11rem)_minmax(0,1fr)] sm:gap-8">
        <p className="label flex items-center gap-2 self-start sm:pt-0.5">
          <Icon aria-hidden className="icon" size={14} />
          {label}
        </p>
        <div>
          <p className="mt-2 font-display text-lg font-semibold text-frost sm:mt-0 sm:text-xl">
            {title}
          </p>
          {children ? (
            <div className="mt-2 max-w-[60ch] text-sm leading-relaxed text-frost-dim">
              {children}
            </div>
          ) : null}
          {action ? <div className="mt-5">{action}</div> : null}
        </div>
      </div>
    </div>
  )
}

/** Esqueleto de carga de un bloque de datos: reserva el alto para que nada salte al llegar. */
export function LoadingPanel({ label }: { label: string }) {
  return (
    <div className="panel px-5 py-6 sm:px-7" role="status" aria-live="polite">
      <span className="sr-only">{label}</span>
      <div className="space-y-3" aria-hidden>
        <div className="h-3 w-24 animate-pulse rounded-full bg-emerald/25" />
        <div className="h-5 w-2/3 animate-pulse rounded-full bg-emerald/15" />
        <div className="h-3 w-1/2 animate-pulse rounded-full bg-emerald/10" />
      </div>
    </div>
  )
}
