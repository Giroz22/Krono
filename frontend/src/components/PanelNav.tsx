import { Link } from '@tanstack/react-router'
import { Home, Settings, ShieldCheck, Trophy } from 'lucide-react'

/**
 * Destinos del riel del área privada (`/panel`, `/panel/ajustes` y `/admin`).
 *
 * Son dos o tres destinos, no un menú: una lista real de enlaces, sin hamburguesa ni
 * desplegables. `Administración` solo existe para una sesión administradora: la ruta responde 404
 * a quien no lo es y el riel tampoco anuncia la puerta. RLS decide de verdad; esto decide qué se
 * muestra.
 *
 * Las etiquetas no se borran al minimizar: se ocultan visualmente (`.sr-only`), así el nombre
 * accesible de cada enlace sigue siendo el texto completo en cualquier estado del riel. El
 * `title` es la ayuda para quien usa el mouse, donde el icono queda solo.
 *
 * La salida a la portada vive al pie del riel, anclada abajo (`margin-block-start: auto`): el
 * riel tiene el alto de la ventana y no deja el enlace colgando a media altura.
 *
 * El `id` es el que el botón del riel apunta con `aria-controls`; el `nav` sigue en el DOM
 * aunque el riel se achique o se cierre en pantalla angosta, para que esa referencia no se rompa.
 */
export function PanelNav({
  isAdmin,
  navId,
  compact,
}: {
  isAdmin: boolean
  navId: string
  /** Riel minimizado: solo iconos, con el texto disponible para lectores de pantalla. */
  compact: boolean
}) {
  const text = (label: string) => (
    <span className={compact ? 'sr-only' : 'panel-nav__text'}>{label}</span>
  )

  return (
    <nav id={navId} aria-label="Secciones de tu cuenta" className="panel-nav">
      <ul className="panel-nav__list">
        <li>
          <Link
            to="/panel"
            className="panel-nav__link"
            title={compact ? 'Mis torneos' : undefined}
            activeOptions={{ exact: true }}
            activeProps={{ 'aria-current': 'page' }}
          >
            <Trophy aria-hidden className="icon" size={16} />
            {text('Mis torneos')}
          </Link>
        </li>
        <li>
          <Link
            to="/panel/ajustes"
            className="panel-nav__link"
            title={compact ? 'Ajustes' : undefined}
            activeProps={{ 'aria-current': 'page' }}
          >
            <Settings aria-hidden className="icon" size={16} />
            {text('Ajustes')}
          </Link>
        </li>
        {isAdmin ? (
          <li>
            <Link
              to="/admin"
              className="panel-nav__link"
              title={compact ? 'Administración' : undefined}
              activeProps={{ 'aria-current': 'page' }}
            >
              <ShieldCheck aria-hidden className="icon" size={16} />
              {text('Administración')}
            </Link>
          </li>
        ) : null}
      </ul>

      <div className="panel-nav__foot">
        <hr className="rule" />
        <Link
          to="/"
          className="link-quiet panel-nav__home"
          title={compact ? 'Volver a la portada' : undefined}
        >
          <Home aria-hidden className="icon" size={16} />
          {text('Volver a la portada')}
        </Link>
      </div>
    </nav>
  )
}
