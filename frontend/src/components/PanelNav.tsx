import { Link } from '@tanstack/react-router'
import { Settings, ShieldCheck, Trophy } from 'lucide-react'

/**
 * Navegación del área privada (`/panel`, `/panel/ajustes` y `/admin`).
 *
 * Son dos o tres destinos, no un menú: en escritorio es una columna fija pegajosa y en pantalla
 * angosta la misma lista en fila bajo el encabezado. No hay drawer ni hamburguesa —esconder dos
 * enlaces detrás de un control agrega un estado que nadie recuerda—.
 *
 * `Administración` solo existe para una sesión administradora: la ruta responde 404 a quien no lo
 * es y la barra tampoco anuncia la puerta. RLS decide de verdad; esto decide qué se muestra.
 *
 * El `id` es el que el botón del encabezado apunta con `aria-controls`; el `nav` queda en el DOM
 * aunque la barra esté oculta, para que esa referencia no se rompa.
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

      <Link to="/" className="link-quiet panel-nav__home">
        Volver a la portada
      </Link>
    </nav>
  )
}
