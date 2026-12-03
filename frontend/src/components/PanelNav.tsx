import { Link, useRouterState } from '@tanstack/react-router'
import { Inbox, ShieldCheck, Trophy, Users } from 'lucide-react'
import { panelSection } from '@/lib/panelNav'

/**
 * Destinos del riel del área privada (`/panel`, `/panel/ajustes` y `/admin`).
 *
 * Son dos o tres destinos, no un menú: una lista real de enlaces, sin hamburguesa ni
 * desplegables y sin rótulo visible: la columna ya se lee como navegación por su forma y por la
 * marca que la encabeza. El `aria-label` del `nav` es lo que la nombra para lectores de pantalla.
 *
 * `Administración` solo existe para una sesión administradora: la ruta responde 404 a quien no lo
 * es y el riel tampoco anuncia la puerta. RLS decide de verdad; esto decide qué se muestra.
 *
 * Hay dos mitades del mismo panel: los torneos que alguien organiza o donde trabaja como staff
 * (*Mis torneos*) y los equipos donde participa (*Mis equipos*), más la bandeja de invitaciones,
 * que es la puerta por la que se entra a un equipo. Son destinos de trabajo, no un menú de cuenta.
 *
 * Acá solo hay destinos de trabajo. *Ajustes* no está: es configuración de la persona y vive en su
 * menú, junto a la apariencia y la salida (`AccountMenu scope="panel"`). El regreso a la portada
 * tampoco ocupa un renglón: lo hace la marca del riel.
 *
 * Las etiquetas no se borran al minimizar: se ocultan visualmente (`.sr-only`), así el nombre
 * accesible de cada enlace sigue siendo el texto completo en cualquier estado del riel. El
 * `title` es la ayuda para quien usa el mouse, donde el icono queda solo.
 *
 * El `id` es el que el botón del riel apunta con `aria-controls`; el `nav` sigue en el DOM
 * aunque el riel se achique o se cierre en pantalla angosta, para que esa referencia no se rompa.
 *
 * El apartado actual se calcula con `panelSection` sobre la ruta: *Mis torneos* también es el
 * apartado del alta y del detalle de un torneo (`/panel/torneos/*`). Por eso no se usa el prefijo
 * de `activeOptions` de `Link`, que marcaría de más.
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
    <nav id={navId} aria-label="Secciones de tu cuenta" className="panel-nav">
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
          <li>
            <Link
              to="/panel/equipos"
              className="panel-nav__link"
              title={compact ? 'Mis equipos' : undefined}
              aria-current={section === 'teams' ? 'page' : undefined}
            >
              <Users aria-hidden className="icon" size={16} />
              {text('Mis equipos')}
            </Link>
          </li>
          <li>
            <Link
              to="/panel/invitaciones"
              className="panel-nav__link"
              title={compact ? 'Invitaciones' : undefined}
              aria-current={section === 'invites' ? 'page' : undefined}
            >
              <Inbox aria-hidden className="icon" size={16} />
              {text('Invitaciones')}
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

    </nav>
  )
}
