import { useId, useRef, useState, type ReactNode } from 'react'
import { AppShell } from '@/components/AppShell'
import { PanelNavToggle } from '@/components/PanelNavToggle'
import { PanelRail } from '@/components/PanelRail'
import { SessionEntry } from '@/features/auth/SessionEntry'
import { readPanelNavExpanded, writePanelNavExpanded } from '@/lib/panelNav'
import { useWideViewport } from '@/lib/mediaQuery'

/**
 * Marco completo del área privada: riel y contenido. **Sin encabezado en escritorio**: la marca,
 * el control del riel, la apariencia y la cuenta viven en el riel, y el contenido arranca en el
 * borde superior de la ventana. Abajo de 1024 px vuelve un encabezado mínimo —control y marca—
 * porque el riel está fuera de pantalla y es lo único que puede abrirlo.
 *
 * Dos formas de navegación, porque son dos cosas distintas:
 *
 * - **Escritorio**: el riel tiene dos estados visibles, **expandido** y **minimizado** (solo
 *   iconos), y el control vive dentro del riel, con la marca al lado. Minimizar es una
 *   **preferencia** y se guarda; se lee en el inicializador del estado, antes del primer render,
 *   así cambiar de apartado no muestra el riel expandido para achicarlo un cuadro después.
 * - **Pantalla angosta**: el riel es un overlay modal que arranca cerrado y se abre desde el
 *   encabezado —cerrado no hay riel donde poner el control—. Ahí no se persiste: un diálogo que se
 *   abre solo al entrar tapa el contenido que la persona vino a ver, y abrir un panel un instante
 *   no es una preferencia que valga la pena recordar.
 *
 * La marca del encabezado no se dibuja en el área privada: el riel la lleva en su renglón
 * superior. El encabezado reducido de pantalla angosta tampoco repite apariencia ni cuenta: las
 * dos están en el pie del riel.
 */
export function PanelFrame({ isAdmin, children }: { isAdmin: boolean; children: ReactNode }) {
  const wide = useWideViewport()
  const [railExpanded, setRailExpanded] = useState(readPanelNavExpanded)
  const [overlayOpen, setOverlayOpen] = useState(false)
  const navId = `panel-nav-${useId()}`
  const toggleRef = useRef<HTMLButtonElement>(null)

  const compact = wide && !railExpanded
  const railVisible = wide || overlayOpen

  function toggleNav() {
    if (!wide) {
      setOverlayOpen((current) => !current)
      return
    }
    setRailExpanded((current) => {
      writePanelNavExpanded(!current)
      return !current
    })
  }

  // `Escape` es atajo en escritorio y salida obligatoria en el overlay. En los dos casos la
  // elección se escribe: minimizar la navegación lateral es una decisión, no un accidente.
  function closeNav() {
    if (!wide) {
      setOverlayOpen(false)
      return
    }
    setRailExpanded(false)
    writePanelNavExpanded(false)
  }

  return (
    <AppShell
      navToggle={
        wide ? undefined : (
          <PanelNavToggle
            expanded={overlayOpen}
            controls={navId}
            onToggle={toggleNav}
            buttonRef={toggleRef}
          />
        )
      }
      navRail={
        <PanelRail
          isAdmin={isAdmin}
          navId={navId}
          open={railVisible}
          compact={compact}
          modal={!wide}
          onToggle={toggleNav}
          onClose={closeNav}
          returnFocusTo={toggleRef}
          toggleRef={toggleRef}
          account={<SessionEntry scope="panel" />}
        />
      }
      navState={wide ? (compact ? 'compact' : 'expanded') : overlayOpen ? 'expanded' : 'closed'}
      header={!wide}
      headerEnd={false}
      footer={false}
    >
      <main className="panel-main">{children}</main>
    </AppShell>
  )
}
