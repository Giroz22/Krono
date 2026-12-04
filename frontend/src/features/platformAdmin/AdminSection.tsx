import { useId, type ReactNode } from 'react'

/**
 * El renglón de arriba de cada apartado del panel de plataforma: su dato al costado y la regla.
 *
 * El rótulo **no se dibuja**: la barra de apartados ya dijo en cuál estás, y repetir «Auditoría»
 * debajo de la barra que dice AUDITORÍA es el mismo dato dos veces (DESIGN.md § *Identidad*,
 * regla 8). El `h2` existe igual —`sr-only`— porque la sección necesita nombre accesible y
 * `aria-labelledby`; lo que se va es la palabra en pantalla, no el encabezado.
 *
 * La nota es el dato que acompaña al contenido —«Incluye borradores y privados», el contador de
 * cuentas, «Últimas 50 acciones»— y va al mismo ras, del otro lado. Quien la pasa elige el
 * tratamiento tipográfico: `.note` para una frase, el dorado para una cifra.
 */
export function AdminSection({ title, note, children }: { title: string; note?: ReactNode; children: ReactNode }) {
  const id = useId()

  return (
    <section aria-labelledby={id} className="mt-8">
      {/* Sin nota no se dibuja el renglón: quedaría un hueco de aire sobre la línea. */}
      {note ? (
        <div className="flex items-end justify-between gap-4 pb-3">
          <h2 id={id} className="sr-only">
            {title}
          </h2>
          <span className="ms-auto">{note}</span>
        </div>
      ) : (
        <h2 id={id} className="sr-only">
          {title}
        </h2>
      )}
      <hr className="rule" />
      <div className="mt-6">{children}</div>
    </section>
  )
}
