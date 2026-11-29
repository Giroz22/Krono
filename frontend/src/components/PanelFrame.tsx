import { useId, useRef, useState, type ReactNode } from 'react'
import { AppShell } from '@/components/AppShell'
import { PanelNavToggle } from '@/components/PanelNavToggle'
import { PanelRail } from '@/components/PanelRail'
import { readPanelNavOpen, writePanelNavOpen } from '@/lib/panelNav'
import { useWideViewport } from '@/lib/mediaQuery'

/**
 * Marco completo del área privada: encabezado con el control del riel, riel y contenido.
 *
 * Existe para que `/panel`, `/panel/ajustes` y `/admin` compartan un solo riel y un solo botón.
 *
 * Dos estados, porque son dos cosas distintas:
 *
 * - **Escritorio**: abierto/cerrado es una **preferencia** y se guarda; se lee en el inicializador
 *   del estado, antes del primer render, así cambiar de apartado no muestra el riel para
 *   esconderlo un cuadro después.
 * - **Pantalla angosta**: el riel es un overlay modal. Ahí no se persiste y arranca cerrado: un
 *   diálogo que se abre solo al entrar tapa el contenido que la persona vino a ver, y abrir un
 *   panel un instante no es una preferencia que valga la pena recordar.
 */
export function PanelFrame({ isAdmin, children }: { isAdmin: boolean; children: ReactNode }) {
  const wide = useWideViewport()
  const [railOpen, setRailOpen] = useState(readPanelNavOpen)
  const [overlayOpen, setOverlayOpen] = useState(false)
  const navId = `panel-nav-${useId()}`
  const toggleRef = useRef<HTMLButtonElement>(null)

  const navOpen = wide ? railOpen : overlayOpen

  function toggleNav() {
    if (!wide) {
      setOverlayOpen((current) => !current)
      return
    }
    setRailOpen((current) => {
      writePanelNavOpen(!current)
      return !current
    })
  }

  // `Escape` es atajo en escritorio y salida obligatoria en el overlay; en los dos casos la
  // elección se escribe, porque apagar la navegación lateral es una decisión, no un accidente.
  function closeNav() {
    if (!wide) {
      setOverlayOpen(false)
      return
    }
    setRailOpen(false)
    writePanelNavOpen(false)
  }

  return (
    <AppShell
      navToggle={
        <PanelNavToggle
          open={navOpen}
          controls={navId}
          onToggle={toggleNav}
          buttonRef={toggleRef}
        />
      }
      navRail={
        <PanelRail
          isAdmin={isAdmin}
          navId={navId}
          open={navOpen}
          modal={!wide}
          onClose={closeNav}
          returnFocusTo={toggleRef}
        />
      }
      navOpen={navOpen}
    >
      <main className="panel-main">{children}</main>
    </AppShell>
  )
}
