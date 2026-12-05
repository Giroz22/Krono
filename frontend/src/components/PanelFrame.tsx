import { useId, useRef, useState, type ReactNode } from 'react'
import { AppShell } from '@/components/AppShell'
import { PanelNavToggle } from '@/components/PanelNavToggle'
import { PanelRail } from '@/components/PanelRail'
import { PanelTopBar } from '@/components/PanelTopBar'
import { readPanelNavExpanded, writePanelNavExpanded } from '@/lib/panelNav'
import { useWideViewport } from '@/lib/mediaQuery'

/**
 * Marco completo del área privada: una barra arriba, el riel y el contenido.
 *
 * La barra (`PanelTopBar`) es **una sola** en todos los anchos: lleva la persona a la derecha y,
 * abajo de 1024 px —donde el riel está fuera de pantalla—, el control que lo abre y la marca a la
 * izquierda. En escritorio esa izquierda está vacía mientras el riel muestra la marca; minimizado,
 * el riel es solo el control y la marca pasa a la barra. La marca existe una sola vez.
 *
 * Dos formas de navegación, porque son dos cosas distintas:
 *
 * - **Escritorio**: el riel tiene dos estados visibles, **expandido** y **minimizado** (solo
 *   iconos), y el control vive dentro del riel, con la marca al lado. Minimizar es una
 *   **preferencia** y se guarda; se lee en el inicializador del estado, antes del primer render,
 *   así cambiar de apartado no muestra el riel en una forma para cambiarla un cuadro después.
 *   **Sin preferencia arranca minimizado**: el ancho es del trabajo y las etiquetas están a un
 *   clic.
 * - **Pantalla angosta**: el riel es un overlay modal que arranca cerrado y se abre desde la
 *   barra —cerrado no hay riel donde poner el control—. Ahí no se persiste: un diálogo que se
 *   abre solo al entrar tapa el contenido que la persona vino a ver, y abrir un panel un instante
 *   no es una preferencia que valga la pena recordar.
 *
 * La barra no repite destinos: el riel es la única navegación. Al pie del riel queda solo el
 * atajo a los ajustes, sobre la misma regla; la entrada de cuenta —con la apariencia, los ajustes
 * y la salida— vive en la barra.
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
      topBar={
        <PanelTopBar
          // Minimizado, el riel es solo el control: la marca se muda a la barra y vuelve al riel
          // cuando se expande. En pantalla angosta la barra la lleva siempre.
          withBrand={compact}
          railToggle={
            <PanelNavToggle
              expanded={overlayOpen}
              controls={navId}
              onToggle={toggleNav}
              buttonRef={toggleRef}
            />
          }
        />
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
        />
      }
      navState={wide ? (compact ? 'compact' : 'expanded') : overlayOpen ? 'expanded' : 'closed'}
      header={false}
      footer={false}
    >
      <main className="panel-main">{children}</main>
    </AppShell>
  )
}
