import type { ReactNode } from 'react'
import { ArrowUpRight } from 'lucide-react'
import { SiteHeader } from '@/components/SiteHeader'

/**
 * Marco de toda la aplicación: la misma marca, la misma línea divisoria y el mismo pie en la
 * portada y en los paneles. Una pantalla nueva no rearma el encabezado: lo hereda de acá.
 *
 * El área privada suma un **riel de alto completo** que vive fuera de este ancho de contenido:
 * es `fixed` contra el borde izquierdo del viewport y el cuerpo se corre con
 * `padding-inline-start`, con el ancho que corresponda al estado del riel —expandido o
 * minimizado—. Por eso el encabezado y el contenido no se tapan nunca con el riel —no hay
 * apilamiento, hay dos columnas— y por eso el riel no es un hijo de esta caja.
 *
 * En el área privada de escritorio **no hay encabezado**: la marca, el control del riel, la
 * apariencia y la cuenta viven en el riel, y el contenido arranca en el borde superior. Abajo de
 * 1024 px el riel está fuera de pantalla, así que vuelve un encabezado mínimo —control y marca,
 * nada más— que es lo único que puede abrir la navegación.
 *
 * El pie del sitio tampoco entra en el área privada (`footer={false}`): adentro de Krono no hace
 * falta recordar de qué es la aplicación ni ofrecer el código fuente. La pantalla termina en su
 * contenido.
 *
 * El encabezado es uno solo (`SiteHeader`) y no sabe en qué ruta está: la sección activa se marca
 * en el contenido de cada pantalla y en el riel, donde no compite con la navegación de cuenta.
 */
export function AppShell({
  children,
  navToggle,
  navRail,
  navState,
  header = true,
  showBrand = true,
  headerNav,
  headerEnd = true,
  footer = true,
}: {
  children: ReactNode
  /** Control del encabezado: solo en pantalla angosta, donde el riel cerrado no tiene dónde vivir. */
  navToggle?: ReactNode
  /** Riel de navegación de alto completo; se dibuja fuera del contenedor de contenido. */
  navRail?: ReactNode
  /** Forma del riel cuando existe: `expanded` (232 px), `compact` (solo iconos) o `closed` (overlay cerrado). */
  navState?: 'expanded' | 'compact' | 'closed'
  /** Falso en el área privada de escritorio: el riel ya lleva la marca y los controles. */
  header?: boolean
  /** Falso cuando la marca ya está en el riel: el encabezado no la repite. */
  showBrand?: boolean
  /** Navegación del sitio público (lista de torneos), entre la marca y la cuenta. */
  headerNav?: ReactNode
  /** Falso cuando la apariencia y la cuenta viven en el riel. */
  headerEnd?: boolean
  /** Falso en el área privada: el pie del sitio no se repite adentro del producto. */
  footer?: boolean
}) {
  const hasRail = Boolean(navRail)

  return (
    <div
      className={hasRail ? 'app-shell' : undefined}
      data-nav={hasRail ? (navState ?? 'expanded') : undefined}
    >
      {navRail}

      <div className="app-shell__body">
        <div className="mx-auto flex min-h-dvh w-full max-w-6xl flex-col px-5 sm:px-8">
          {header ? (
            <>
              <SiteHeader navToggle={navToggle} nav={headerNav} brand={showBrand} end={headerEnd} />

              <hr className="rule" />
            </>
          ) : null}

          {/* Sin <main> acá: en el área privada la navegación no puede quedar dentro del landmark
              principal. Cada pantalla (o `PanelFrame`) declara el suyo. */}
          <div className="flex-1 pb-4">{children}</div>

          {footer ? (
            <footer className="mt-16 pb-8">
              <hr className="rule" />
              <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-sm text-frost-dim">
                  Krono — gestión de torneos de hockey subacuático
                </p>
                <a
                  href="https://github.com/Giroz22/Krono"
                  className="link-quiet inline-flex items-center gap-1.5 text-sm"
                >
                  Código fuente
                  <ArrowUpRight aria-hidden className="icon" size={14} />
                </a>
              </div>
            </footer>
          ) : null}
        </div>
      </div>
    </div>
  )
}
