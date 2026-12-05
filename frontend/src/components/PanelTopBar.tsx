import type { ReactNode } from 'react'
import { Link, useRouterState } from '@tanstack/react-router'
import { Inbox } from 'lucide-react'
import { Brand } from '@/components/Brand'
import { SessionEntry } from '@/features/auth/SessionEntry'
import { panelSection } from '@/lib/panelNav'
import { useWideViewport } from '@/lib/mediaQuery'

/**
 * Barra del área privada: **una sola fila** arriba del contenido, con la persona a la derecha.
 *
 * La persona dejó de vivir al pie del riel. La cuenta es lo que dice quién está adentro, y eso se
 * pregunta desde cualquier pantalla: en el pie de una columna queda lejos del contenido y, cuando
 * el riel se minimiza, se angosta hasta un círculo. Acá se lee de un vistazo, en el mismo lugar
 * en todas las pantallas del panel.
 *
 * Es la fusión de dos barras en una. En escritorio la marca vive en el riel —salvo cuando el riel
 * está **minimizado**: entonces el riel es solo el control y no hay lugar para ella, así que la
 * marca pasa a la izquierda de la barra y vuelve al riel al expandirlo. Nunca se dibuja dos veces.
 * Abajo de 1024 px el riel está fuera de pantalla —lo único que puede abrirlo es el control del
 * encabezado— y ahí la izquierda trae ese control y la marca: no hay dos barras apiladas, hay una
 * sola que cumple las dos tareas.
 *
 * **Las invitaciones viven acá**, inmediatamente a la izquierda de la cuenta. No son una sección de
 * trabajo más: son una bandeja, y en el riel competían por el mismo renglón que los destinos. Acá
 * se ven sin abrir el riel —también en pantalla angosta, donde el riel es un overlay— y quedan al
 * lado de la persona, que es quien las recibe. Es un icono solo, con nombre accesible, y se marca
 * como actual cuando la ruta es la suya.
 *
 * Lo que **no** trae: el resto de los destinos. La navegación de trabajo es una sola y está en el
 * riel; repetirla acá serían dos piezas para la misma función.
 *
 * La barra **es fija**: se queda en el borde de arriba del viewport mientras el contenido scrollea.
 * La persona y la bandeja de invitaciones se preguntan desde cualquier altura de la página, y en
 * pantalla angosta la barra es además la única puerta al riel: una puerta que se va con el scroll
 * deja la navegación inalcanzable hasta volver arriba. Por eso su superficie es opaca —el contenido
 * pasa por debajo y no puede leerse a través de ella—.
 */
export function PanelTopBar({
  railToggle,
  withBrand = false,
}: {
  railToggle?: ReactNode
  /** Riel minimizado en escritorio: la marca se muda acá porque el riel es solo el control. */
  withBrand?: boolean
}) {
  const wide = useWideViewport()
  const section = useRouterState({ select: (state) => panelSection(state.location.pathname) })

  // La marca se dibuja en un solo lugar: en el riel expandido, o acá cuando el riel no la muestra.
  const showBrand = !wide || withBrand

  return (
    <header className="panel-topbar">
      {showBrand ? (
        <div className="panel-topbar__start">
          {wide ? null : railToggle}
          <Brand />
        </div>
      ) : null}

      <div className="panel-topbar__end">
        <Link
          to="/panel/invitaciones"
          className="icon-action panel-topbar__invites"
          aria-label="Invitaciones"
          title="Invitaciones"
          aria-current={section === 'invites' ? 'page' : undefined}
        >
          <Inbox aria-hidden className="icon" size={18} />
        </Link>
        <SessionEntry scope="panel" />
      </div>
    </header>
  )
}
