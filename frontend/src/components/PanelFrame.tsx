import { useId, useState, type ReactNode } from 'react'
import { AppShell } from '@/components/AppShell'
import { PanelNavToggle } from '@/components/PanelNavToggle'
import { PanelShell } from '@/components/PanelShell'
import { readPanelNavOpen, writePanelNavOpen } from '@/lib/panelNav'

/**
 * Marco completo del área privada: encabezado con el control de la barra, barra y contenido.
 *
 * Existe para que `/panel`, `/panel/ajustes` y `/admin` compartan una sola navegación y un solo
 * botón: el estado abierto/cerrado vive acá y se recuerda entre rutas y visitas.
 *
 * La preferencia se lee en el inicializador del estado, antes del primer render: cambiar de
 * apartado nunca muestra la barra para esconderla un cuadro después.
 */
export function PanelFrame({ isAdmin, children }: { isAdmin: boolean; children: ReactNode }) {
  const [navOpen, setNavOpen] = useState(readPanelNavOpen)
  const navId = `panel-nav-${useId()}`

  function toggleNav() {
    setNavOpen((current) => {
      writePanelNavOpen(!current)
      return !current
    })
  }

  return (
    <AppShell navToggle={<PanelNavToggle open={navOpen} controls={navId} onToggle={toggleNav} />}>
      <PanelShell isAdmin={isAdmin} navOpen={navOpen} navId={navId}>
        {children}
      </PanelShell>
    </AppShell>
  )
}
