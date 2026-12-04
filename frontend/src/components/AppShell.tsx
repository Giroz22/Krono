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
 * El área privada no usa este encabezado: trae el suyo (`topBar`, `PanelTopBar`), una barra con la
 * persona a la derecha y, abajo de 1024 px, el control del riel y la marca a la izquierda. Se
 * dibuja con la misma estructura que el encabezado —la regla incluida— y **no es fija**: scrollea
 * con la página.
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
  topBar,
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
  /**
   * Barra propia de un área que no lleva el encabezado del sitio (`PanelTopBar` en el área
   * privada). Reemplaza al encabezado, no se suma a él, y hereda su separación: la regla la pone
   * este marco, no la barra.
   */
  topBar?: ReactNode
  /** Falso en el área privada: el pie del sitio no se repite adentro del producto. */
  footer?: boolean
}) {
  const hasRail = Boolean(navRail)

  /**
   * El contenido, con dos formas según haya barra propia o no.
   *
   * Con `topBar` la columna pierde `min-h-dvh` (lo toma el cuerpo, que ahora también aloja la
   * barra) y pasa a `flex-1`: si no, la página mediría una pantalla **más** el alto de la barra y
   * aparecería scroll donde no hay nada que leer.
   */
  const column = (
    <div
      className={
        topBar
          ? 'mx-auto flex w-full max-w-6xl flex-1 flex-col px-5 sm:px-8'
          : 'mx-auto flex min-h-dvh w-full max-w-6xl flex-col px-5 sm:px-8'
      }
    >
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
  )

  return (
    <div
      className={hasRail ? 'app-shell' : undefined}
      data-nav={hasRail ? (navState ?? 'expanded') : undefined}
    >
      {navRail}

      <div className={topBar ? 'app-shell__body flex min-h-dvh flex-col' : 'app-shell__body'}>
        {/* La barra del área privada va **fuera** de la columna centrada y sin envoltorio con
            margen: su superficie y su separador cruzan todo el ancho —el del cuerpo, que ya
            descuenta el riel—, no sólo el del contenido. El margen de la página lo lleva la
            propia barra, así el fondo llega a los bordes y lo que viaja adentro no. */}
        {topBar}

        {column}
      </div>
    </div>
  )
}
