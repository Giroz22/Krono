import { RefreshCw } from 'lucide-react'

/**
 * Aviso de que el tablero va por latido y no por Realtime.
 *
 * Realtime es el camino normal: cada cambio del partido llega solo y el tablero vuelve a pedir la
 * muestra. Cuando esa conexión no está —el cupo de conexiones del plan lleno, la red del predio
 * caída, la tabla sin publicar— la pantalla **no se congela**: el `refetchInterval` sigue trayendo
 * la verdad cada pocos segundos. Lo que no puede pasar es que alguien mire un marcador quieto y crea
 * que el partido no se movió, ni que la mesa crea que su pantalla está al día.
 *
 * Por eso el aviso dice el intervalo real y no «error»: no es una falla de la persona ni del
 * partido, es la forma en que la pantalla se está actualizando. Desaparece solo cuando el canal
 * vuelve, y no se anuncia a lectores de pantalla como alarma (no es `role="alert"`); está al lado
 * del estado del partido, que sí es `role="status"`.
 */
export function PollingNote({ seconds }: { seconds: number }) {
  return (
    <p className="mt-1 flex items-center justify-center gap-1.5 text-xs text-frost-dim">
      <RefreshCw aria-hidden className="icon shrink-0" size={12} />
      Sin tiempo real: se actualiza cada {seconds} s
    </p>
  )
}
