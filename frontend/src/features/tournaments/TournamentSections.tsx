import { TournamentTabList, TournamentTabPanel, type TournamentTab } from './TournamentTabs'

/**
 * Las secciones del torneo: la barra y el panel.
 *
 * Cambiar de sección **no mueve la página**. Antes la barra subía al borde superior para que la
 * sección nueva arrancara desde arriba, y eso sacaba a la persona del lugar donde había puesto los
 * ojos: mirar la tabla de un grupo y saltar a *Equipos* devolvía la vista al encabezado. Ahora la
 * vista se queda donde estaba —sin memoria de la sección anterior y sin saltos— y lo único que
 * cambia es el panel. El alto mínimo de una pantalla evita que una sección corta acorte la página
 * y el navegador recorte el scroll de golpe.
 */
export function TournamentSections({
  tabs,
  active,
  baseId,
  onSelect,
}: {
  tabs: TournamentTab[]
  active: string
  baseId: string
  onSelect: (id: string) => void
}) {
  return (
    <>
      <div className="mt-4">
        <TournamentTabList tabs={tabs} active={active} onSelect={onSelect} baseId={baseId} />
      </div>
      <div className="min-h-[calc(100dvh-4rem)]">
        <TournamentTabPanel tabs={tabs} active={active} baseId={baseId} />
      </div>
    </>
  )
}
