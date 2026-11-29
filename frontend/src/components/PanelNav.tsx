import { Link } from '@tanstack/react-router'
import { Settings, ShieldCheck, Trophy } from 'lucide-react'

/**
 * Destinos del riel del área privada (`/panel`, `/panel/ajustes` y `/admin`).
 *
 * Son dos o tres destinos, no un menú: una lista real de enlaces, sin hamburguesa ni
 * desplegables. `Administración` solo existe para una sesión administradora: la ruta responde 404
 * a quien no lo es y el riel tampoco anuncia la puerta. RLS decide de verdad; esto decide qué se
 * muestra.
 *
 * La salida a la portada vive al pie del riel, anclada abajo (`margin-block-start: auto`): el
 * riel tiene el alto de la ventana y no deja el enlace colgando a media altura.
 *
 * El `id` es el que el botón del encabezado apunta con `aria-controls`; el `nav` sigue en el DOM
 * aunque el riel esté oculto, para que esa referencia no se rompa.
 */
export function PanelNav({ isAdmin, navId }: { isAdmin: boolean; navId: string }) {
  return (
    <nav id={navId} aria-label="Secciones de tu cuenta" className="panel-nav">
      <ul className="panel-nav__list">
        <li>
          <Link
            to="/panel"
            className="panel-nav__link"
            activeOptions={{ exact: true }}
            activeProps={{ 'aria-current': 'page' }}
          >
            <Trophy aria-hidden className="icon" size={16} />
            Mis torneos
          </Link>
        </li>
        <li>
          <Link
            to="/panel/ajustes"
            className="panel-nav__link"
            activeProps={{ 'aria-current': 'page' }}
          >
            <Settings aria-hidden className="icon" size={16} />
            Ajustes
          </Link>
        </li>
        {isAdmin ? (
          <li>
            <Link to="/admin" className="panel-nav__link" activeProps={{ 'aria-current': 'page' }}>
              <ShieldCheck aria-hidden className="icon" size={16} />
              Administración
            </Link>
          </li>
        ) : null}
      </ul>

      <div className="panel-nav__foot">
        <hr className="rule" />
        <Link to="/" className="link-quiet panel-nav__home">
          Volver a la portada
        </Link>
      </div>
    </nav>
  )
}
