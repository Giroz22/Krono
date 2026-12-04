import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'

/**
 * Navegación interna del torneo: partidos, equipos, deportistas y el resto de las vistas.
 *
 * No son rutas: es un cambio de vista dentro del mismo detalle. La barra vive **dentro de la
 * cabecera con banner** (es el borde de abajo de la foto) y el panel de la pestaña activa viene
 * después, en la página. Por eso son dos piezas y no una: comparten el `baseId` para que
 * `aria-controls`/`aria-labelledby` apunten al mismo par.
 */
export type TournamentTab = {
  id: string
  label: string
  /** Icono que distingue el apartado. La barra del torneo no los usa; la sub-barra, sí. */
  icon?: LucideIcon
  content: ReactNode
}

export function TournamentTabList({
  tabs,
  active,
  onSelect,
  baseId,
  label = 'Secciones del torneo',
  variant = 'bar',
}: {
  tabs: TournamentTab[]
  /** Pestaña abierta. La decide la pantalla: viaja en la URL. */
  active: string
  onSelect: (id: string) => void
  /** Prefijo de los ids que conectan cada pestaña con su panel. */
  baseId: string
  /** Nombre del grupo para quien no ve la barra. */
  label?: string
  /**
   * `bar` es la barra del torneo, en el encabezado de la pantalla. `segmented` es la sub-barra de
   * una sección —hoy, Estadísticas—: el mismo control un nivel más abajo, con la forma del
   * segmentado que ya usa el resto del producto, para que no se lea como una segunda cabecera.
   */
  variant?: 'bar' | 'segmented'
}) {
  const listClass = variant === 'segmented' ? 'segmented flex-wrap justify-center' : 'tournament-tabs'
  const itemClass =
    variant === 'segmented'
      ? 'segmented-item gap-2 px-3 text-sm normal-case tracking-normal'
      : 'tournament-tabs__tab'

  const list = (
    <div role="tablist" aria-label={label} className={listClass}>
      {tabs.map((tab) => {
        const Icon = tab.icon
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            id={`${baseId}-${tab.id}`}
            aria-selected={tab.id === active}
            aria-controls={`${baseId}-${tab.id}-panel`}
            className={itemClass}
            onClick={() => onSelect(tab.id)}
          >
            {Icon ? <Icon aria-hidden className="icon" size={14} /> : null}
            {tab.label}
          </button>
        )
      })}
    </div>
  )

  // La sub-barra se centra en la columna de contenido: es un grupo de pastillas chico y alinearlo
  // a la izquierda lo dejaba colgando debajo de una barra de pestañas que sí está centrada.
  return variant === 'segmented' ? <div className="flex justify-center">{list}</div> : list
}

export function TournamentTabPanel({
  tabs,
  active,
  baseId,
}: {
  tabs: TournamentTab[]
  active: string
  baseId: string
}) {
  const current = tabs.find((tab) => tab.id === active) ?? tabs[0]
  if (!current) return null

  return (
    <div
      role="tabpanel"
      id={`${baseId}-${current.id}-panel`}
      aria-labelledby={`${baseId}-${current.id}`}
      className="mt-6"
    >
      {current.content}
    </div>
  )
}
