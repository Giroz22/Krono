import { useId, useState, type ReactNode } from 'react'

/**
 * Navegación interna del torneo: equipos, fixture y —cuando exista el plantel— jugadores.
 *
 * No son rutas todavía: es un cambio de vista dentro del mismo detalle, como las pestañas de un
 * panel. El torneo se lee en capas y esta barra dice en cuál estás sin agregar un nivel al menú
 * lateral. El estado de la pestaña vive en la pantalla; volver a entrar arranca en equipos.
 */
export type TournamentTab = { id: string; label: string; content: ReactNode }

export function TournamentTabs({
  tabs,
  initial,
  value,
  onChange,
}: {
  tabs: TournamentTab[]
  /** Pestaña con la que se entra; por defecto, la primera. */
  initial?: string
  /** Pestaña abierta cuando el estado vive afuera (en la URL). */
  value?: string
  onChange?: (id: string) => void
}) {
  const [own, setOwn] = useState(initial ?? tabs[0]?.id ?? '')
  const id = useId()
  const active = value ?? own
  const current = tabs.find((tab) => tab.id === active) ?? tabs[0]

  function select(next: string) {
    setOwn(next)
    onChange?.(next)
  }

  return (
    <div className="mt-10">
      <div role="tablist" aria-label="Secciones del torneo" className="tournament-tabs">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            id={`${id}-${tab.id}`}
            aria-selected={tab.id === current?.id}
            aria-controls={`${id}-${tab.id}-panel`}
            className="tournament-tabs__tab"
            onClick={() => select(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {current ? (
        <div
          role="tabpanel"
          id={`${id}-${current.id}-panel`}
          aria-labelledby={`${id}-${current.id}`}
          className="mt-4"
        >
          {current.content}
        </div>
      ) : null}
    </div>
  )
}
