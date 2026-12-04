import { useQuery } from '@tanstack/react-query'
import { History, TriangleAlert } from 'lucide-react'
import { LoadingPanel, StatePanel } from '@/components/StatePanel'
import { dateTimeLabel } from '@/lib/labels'
import { auditActionLabel, describeAuditDetail } from './adminErrors'
import { AUDIT_PAGE_SIZE, auditLogQuery } from './data'

/**
 * Registro de auditoría: las últimas acciones del rol, con nombre propio.
 *
 * Se lee como un libro de actas —fecha, quién, qué, sobre qué—, no como un volcado de tabla. El
 * `detail` de cada acción se traduce a una frase; el uuid no se muestra nunca.
 */
export function AdminAudit() {
  const query = useQuery(auditLogQuery)

  if (query.isPending) return <LoadingPanel label="Cargando la auditoría…" />

  if (query.isError) {
    return (
      <StatePanel
        icon={TriangleAlert}
        label="Error de conexión"
        title="No pudimos cargar la auditoría."
        action={
          <button type="button" className="control" onClick={() => void query.refetch()}>
            Reintentar
          </button>
        }
      >
        La consulta a la base falló. El registro sigue guardado; no se pierde nada.
      </StatePanel>
    )
  }

  if (query.data.length === 0) {
    return (
      <StatePanel icon={History} label="Sin actividad" title="Todavía no hay acciones registradas.">
        Cada despublicación, cada cambio de rol de administrador y cada borrado —de cuenta o de
        torneo— deja una fila acá. El
        alta inicial del primer administrador se hace por SQL y no tiene actor humano, así que no
        aparece.
      </StatePanel>
    )
  }

  return (
    <div className="panel overflow-hidden">
      <table className="data-table data-table--stack">
        <caption className="sr-only">
          Últimas {AUDIT_PAGE_SIZE} acciones del administrador de plataforma
        </caption>
        <thead>
          <tr>
            <th scope="col">Fecha</th>
            <th scope="col">Acción</th>
            <th scope="col">Actor</th>
            <th scope="col">Objetivo</th>
            <th scope="col">Detalle</th>
          </tr>
        </thead>
        <tbody>
          {query.data.map((entry) => {
            const detail = describeAuditDetail(entry.action, entry.detail)

            return (
              <tr key={entry.id}>
                <th scope="row" className="cell-lead cell-num whitespace-nowrap sm:min-w-0">
                  {dateTimeLabel(entry.created_at)}
                </th>
                <td data-label="Acción">{auditActionLabel(entry.action)}</td>
                <td data-label="Actor">{entry.actorName ?? 'Sin actor registrado'}</td>
                <td data-label="Objetivo">
                  {entry.targetName ??
                    (entry.target_kind === 'tournament' ? 'Torneo eliminado' : 'Cuenta eliminada')}
                </td>
                <td data-label="Detalle">{detail ?? '—'}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
