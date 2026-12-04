import { useEffect, useRef } from 'react'
import { TournamentTabList, TournamentTabPanel, type TournamentTab } from './TournamentTabs'

/**
 * Las secciones del torneo: la barra, el panel y la regla de scroll.
 *
 * Cambiar de sección **sube la barra al borde de arriba** y deja la información debajo. No se
 * recuerda la posición anterior: leer Partidos, ir a Equipos y volver tiene que empezar por el
 * principio de la sección, no a mitad de la lista de antes.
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
  const barRef = useRef<HTMLDivElement>(null)
  const previous = useRef(active)

  useEffect(() => {
    // Sólo cuando la sección cambia de verdad: entrar al torneo deja la cabecera a la vista.
    if (previous.current === active) return
    previous.current = active

    // La sección nueva carga sus datos después de montarse: se reintenta unos cuadros hasta que la
    // barra queda arriba de todo (o la página ya no da para más scroll).
    let frame = 0
    let tries = 0

    let lastScroll = -1

    function settle() {
      const bar = barRef.current
      if (!bar) return
      const top = bar.getBoundingClientRect().top
      if (Math.abs(top) > 1) window.scrollTo(0, Math.max(0, window.scrollY + top))

      tries += 1
      const stuck = window.scrollY === lastScroll
      lastScroll = window.scrollY
      // Se corta cuando la barra llegó arriba o cuando la página ya no da más scroll.
      if (tries < 40 && Math.abs(bar.getBoundingClientRect().top) > 1 && !stuck) {
        frame = requestAnimationFrame(settle)
      }
    }

    frame = requestAnimationFrame(settle)
    return () => cancelAnimationFrame(frame)
  }, [active])

  return (
    <>
      <div className="mt-4" ref={barRef}>
        <TournamentTabList tabs={tabs} active={active} onSelect={onSelect} baseId={baseId} />
      </div>
      {/* Alto mínimo de una pantalla: así la barra siempre puede quedar arriba, aunque la sección
          tenga pocas filas. */}
      <div className="min-h-[calc(100dvh-4rem)]">
        <TournamentTabPanel tabs={tabs} active={active} baseId={baseId} />
      </div>
    </>
  )
}
