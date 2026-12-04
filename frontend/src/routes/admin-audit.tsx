import { AdminSection } from '@/features/platformAdmin/AdminSection'
import { AdminAudit } from '@/features/platformAdmin/AdminAudit'
import { AUDIT_PAGE_SIZE } from '@/features/platformAdmin/data'

/**
 * Apartado *Auditoría* de `/admin`: las últimas acciones del rol, con nombre propio.
 *
 * Es la sección que más pesa —una tabla con nombres resueltos en dos consultas más— y por eso es
 * la que más gana con la separación: el registro no se pide hasta que alguien entra acá.
 */
export function AdminAuditPage() {
  return (
    <AdminSection title="Auditoría" note={<span className="note">Últimas {AUDIT_PAGE_SIZE} acciones</span>}>
      <AdminAudit />
    </AdminSection>
  )
}
