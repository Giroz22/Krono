import type { ReactNode } from 'react'

/**
 * Navegación interna del torneo: partidos, equipos, deportistas y el resto de las vistas.
 *
 * No son rutas: es un cambio de vista dentro del mismo detalle. La barra vive **dentro de la
 * cabecera con banner** (es el borde de abajo de la foto) y el panel de la pestaña activa viene
 * después, en la página. Por eso son dos piezas y no una: comparten el `baseId` para que
 * `aria-controls`/`aria-labelledby` apunten al mismo par.
 */
export type TournamentTab = { id: string; label: string; content: ReactNode }

export function TournamentTabList({
  tabs,
  active,
  onSelect,
  baseId,
}: {
  tabs: TournamentTab[]
  /** Pestaña abierta. La decide la pantalla: viaja en la URL. */
  active: string
  onSelect: (id: string) => void
  /** Prefijo de los ids que conectan cada pestaña con su panel. */
  baseId: string
}) {
  return (
    <div role="tablist" aria-label="Secciones del torneo" className="tournament-tabs">
      {tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          role="tab"
          id={`${baseId}-${tab.id}`}
          aria-selected={tab.id === active}
          aria-controls={`${baseId}-${tab.id}-panel`}
          className="tournament-tabs__tab"
          onClick={() => onSelect(tab.id)}
        >
          {tab.label}
        </button>
      ))}
    </div>
  )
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
