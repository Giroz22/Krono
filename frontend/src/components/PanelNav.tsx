import { Link, useRouterState } from '@tanstack/react-router'
import { LogOut, Settings, ShieldCheck, Trophy } from 'lucide-react'
import { signOutCurrentUser } from '@/features/auth/session'
import { panelSection } from '@/lib/panelNav'

/**
 * Destinos del riel del área privada (`/panel`, `/panel/ajustes` y `/admin`).
 *
 * Son dos o tres destinos, no un menú: una lista real de enlaces, sin hamburguesa ni
 * desplegables. `Administración` solo existe para una sesión administradora: la ruta responde 404
 * a quien no lo es y el riel tampoco anuncia la puerta. RLS decide de verdad; esto decide qué se
 * muestra.
 *
 * `Ajustes` no está en la lista de arriba: vive al pie, sobre la regla, porque es configuración de
 * la persona y no un apartado de trabajo. Debajo de la regla, fuera del `nav` porque **cerrar
 * sesión es una acción y no un destino**, la salida de la cuenta. El regreso a la portada ya no
 * ocupa un renglón acá: lo hace la marca del riel.
 *
 * Las etiquetas no se borran al minimizar: se ocultan visualmente (`.sr-only`), así el nombre
 * accesible de cada enlace sigue siendo el texto completo en cualquier estado del riel. El
 * `title` es la ayuda para quien usa el mouse, donde el icono queda solo.
 *
 * El `id` es el que el botón del riel apunta con `aria-controls`; el `nav` sigue en el DOM
 * aunque el riel se achique o se cierre en pantalla angosta, para que esa referencia no se rompa.
 *
 * El apartado actual se calcula con `panelSection` sobre la ruta: *Mis torneos* también es el
 * apartado del alta y del detalle de un torneo (`/panel/torneos/*`), y `Ajustes` no se marca en
 * esas rutas. Por eso no se usa `activeOptions` de `Link`: el prefijo marcaría de más.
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
  const section = useRouterState({ select: (state) => panelSection(state.location.pathname) })

  const text = (label: string) => (
    <span className={compact ? 'sr-only' : 'panel-nav__text'}>{label}</span>
  )

  return (
    <>
      <nav id={navId} aria-label="Secciones de tu cuenta" className="panel-nav">
        <p className={compact ? 'label panel-nav__label sr-only' : 'label panel-nav__label'}>
          Navegación
        </p>

        <ul className="panel-nav__list">
          <li>
            <Link
              to="/panel"
              className="panel-nav__link"
              title={compact ? 'Mis torneos' : undefined}
              /* `exact` frena la marca automática del router: `/panel` por prefijo también
                 marcaría `/panel/ajustes`, que es otro apartado. Las rutas del apartado
                 (`/panel/torneos/*`) las resuelve `panelSection`, que es la única regla. */
              activeOptions={{ exact: true }}
              aria-current={section === 'tournaments' ? 'page' : undefined}
            >
              <Trophy aria-hidden className="icon" size={16} />
              {text('Mis torneos')}
            </Link>
          </li>
          {isAdmin ? (
            <li>
              <Link
                to="/admin"
                className="panel-nav__link"
                title={compact ? 'Administración' : undefined}
                aria-current={section === 'admin' ? 'page' : undefined}
              >
                <ShieldCheck aria-hidden className="icon" size={16} />
                {text('Administración')}
              </Link>
            </li>
          ) : null}
        </ul>

        {/* El pie se ancla abajo (`margin-block-start: auto`): el riel tiene el alto de la ventana
            y la configuración no queda colgando a media altura. */}
        <div className="panel-nav__foot">
          <Link
            to="/panel/ajustes"
            className="panel-nav__link panel-nav__foot-link"
            title={compact ? 'Ajustes' : undefined}
            aria-current={section === 'settings' ? 'page' : undefined}
          >
            <Settings aria-hidden className="icon" size={16} />
            {text('Ajustes')}
          </Link>
          <hr className="rule" />
        </div>
      </nav>

      <button
        type="button"
        className="panel-nav__signout"
        title={compact ? 'Cerrar sesión' : undefined}
        onClick={() => void signOutCurrentUser()}
      >
        <LogOut aria-hidden className="icon" size={16} />
        {text('Cerrar sesión')}
      </button>
    </>
  )
}
