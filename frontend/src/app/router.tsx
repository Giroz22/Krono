import { createRootRoute, createRoute, createRouter, Outlet, notFound } from '@tanstack/react-router'
import { ScrollToTop } from '@/components/ScrollToTop'
import { parseRedirectSearch } from '@/features/auth/validation'
import { resolvePlatformAdmin } from '@/features/platformAdmin/access'
import { AdminPage } from '@/routes/admin'
import { HomePage } from '@/routes/home'
import { InvitePage } from '@/routes/invite'
import { LoginPage } from '@/routes/login'
import { NotFoundPage } from '@/routes/not-found'
import { PanelLayout } from '@/routes/panel'
import { PanelIndexPage } from '@/routes/panel-index'
import { PanelInvitationsPage } from '@/routes/panel-invitations'
import { PanelSettingsPage } from '@/routes/panel-settings'
import {
  PanelTournamentPage,
  parseTournamentDetailSearch,
} from '@/routes/panel-tournament'
import { PanelTournamentNewPage } from '@/routes/panel-tournament-new'
import { PanelMatchPage } from '@/routes/panel-match'
import { PanelTeamPage } from '@/routes/panel-team'
import { PanelTeamsPage } from '@/routes/panel-teams'
import { PanelPlayerPage } from '@/routes/panel-player'
import { PublicMatchPage } from '@/routes/public-match'
import { PublicTeamPage } from '@/routes/public-team'
import { PublicTournamentPage } from '@/routes/public-tournament'
import { RegisterPage } from '@/routes/register'

const rootRoute = createRootRoute({
  component: RootLayout,
  notFoundComponent: NotFoundPage,
})

/**
 * Raíz de la aplicación.
 *
 * No dibuja nada visible: monta el arranque arriba de cada pantalla nueva (el scroll no se
 * recuerda entre navegaciones) y deja pasar el router.
 */
function RootLayout() {
  return (
    <>
      <ScrollToTop />
      <Outlet />
    </>
  )
}

/**
 * `?redirect=` es una ruta interna a la que volver después de entrar. Se guarda cruda y
 * se normaliza al leerla, así una URL manipulada nunca se convierte en un destino externo.
 */
const homeRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  component: HomePage,
})

const loginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/login',
  validateSearch: parseRedirectSearch,
  component: LoginPage,
})

const registerRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/register',
  validateSearch: parseRedirectSearch,
  component: RegisterPage,
})

/**
 * Área privada: una ruta de layout con la barra lateral y el guard de sesión, y sus hijas
 * (`/panel`, `/panel/ajustes`, el alta y el detalle de un torneo) que lo heredan. Pasar de una a
 * otra no desmonta el marco, así que la barra no cambia de ancho ni de lugar.
 */
const panelLayoutRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/panel',
  component: PanelLayout,
})

const panelIndexRoute = createRoute({
  getParentRoute: () => panelLayoutRoute,
  path: '/',
  component: PanelIndexPage,
})

/**
 * Alta y detalle son pantallas del apartado *Torneos*, no apartados nuevos: el riel siguen
 * siendo el mismo y marca *Torneos* como actual en las dos (ver `panelSection`).
 *
 * `/torneos/nuevo` es un segmento fijo y gana sobre `$slug` en el ranking del router; un torneo
 * que se llame *Nuevo* recibe el slug `nuevo` en la base y su detalle queda en la ruta del alta.
 * Se acepta por ahora: renombrar el torneo lo resuelve.
 */
const panelTournamentNewRoute = createRoute({
  getParentRoute: () => panelLayoutRoute,
  path: '/torneos/nuevo',
  component: PanelTournamentNewPage,
})

const panelTournamentRoute = createRoute({
  getParentRoute: () => panelLayoutRoute,
  path: '/torneos/$slug',
  validateSearch: parseTournamentDetailSearch,
  component: PanelTournamentPage,
})

/**
 * Página del partido: la mesa lo opera acá. La programación y los datos se editan en una ventana
 * que se abre desde esta página o desde la lista.
 */
const panelMatchRoute = createRoute({
  getParentRoute: () => panelLayoutRoute,
  path: '/torneos/$slug/partidos/$matchId',
  component: PanelMatchPage,
})

/**
 * Ficha del deportista: foto y estadísticas del torneo en su propia página. La lista de
 * deportistas abre acá; una ventana no tiene lugar para la foto ni para las cifras.
 */
const panelPlayerRoute = createRoute({
  getParentRoute: () => panelLayoutRoute,
  path: '/torneos/$slug/jugadores/$playerId',
  component: PanelPlayerPage,
})

const panelSettingsRoute = createRoute({
  getParentRoute: () => panelLayoutRoute,
  path: '/ajustes',
  component: PanelSettingsPage,
})

/**
 * Equipos y la página de un equipo: el otro lado del panel, donde la persona participa como
 * delegada, capitana, vice o jugadora. El equipo es una pantalla propia y no una ventana porque
 * lleva banner, foto y plantel.
 */
const panelTeamsRoute = createRoute({
  getParentRoute: () => panelLayoutRoute,
  path: '/equipos',
  component: PanelTeamsPage,
})

const panelTeamRoute = createRoute({
  getParentRoute: () => panelLayoutRoute,
  path: '/equipos/$teamId',
  component: PanelTeamPage,
})

/** La bandeja de invitaciones: la decisión de la persona, no del torneo donde la invitaron. */
const panelInvitationsRoute = createRoute({
  getParentRoute: () => panelLayoutRoute,
  path: '/invitaciones',
  component: PanelInvitationsPage,
})

/**
 * `/admin` no existe para quien no es administrador de plataforma: el guard corta en la carga de
 * la ruta, antes de montar nada, y el router responde con su propio 404. `resolvePlatformAdmin`
 * devuelve `null` cuando no puede saberlo (build sin configurar, corte de red) y en ese caso la
 * pantalla muestra su estado en vez de un 404 mentiroso.
 */
/**
 * Consulta pública: sin sesión y sin panel. La portada lleva acá y el link del partido se comparte
 * tal cual. La RLS decide qué existe; estas rutas no agregan permisos.
 */
const publicTournamentRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/torneos/$slug',
  validateSearch: parseTournamentDetailSearch,
  component: PublicTournamentPage,
})

const publicMatchRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/torneos/$slug/partidos/$matchId',
  component: PublicMatchPage,
})

/**
 * Equipo público: solo lectura, abierto desde la pestaña *Equipos*. La RLS decide si el equipo
 * existe para quien mira; esta ruta no agrega permisos.
 */
const publicTeamRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/torneos/$slug/equipos/$teamId',
  component: PublicTeamPage,
})

/**
 * Link de invitación (`/invitacion/<token>`). Público: la pantalla resuelve a qué invita antes de
 * pedir sesión. El token viaja en la ruta, no en la query, para que no se pierda al entrar.
 */
const inviteRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/invitacion/$token',
  component: InvitePage,
})

const adminRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/admin',
  beforeLoad: async () => {
    const allowed = await resolvePlatformAdmin()
    if (allowed === false) throw notFound()
  },
  component: AdminPage,
})

const routeTree = rootRoute.addChildren([
  homeRoute,
  loginRoute,
  registerRoute,
  inviteRoute,
  publicTournamentRoute,
  publicMatchRoute,
  publicTeamRoute,
  panelLayoutRoute.addChildren([
    panelIndexRoute,
    panelSettingsRoute,
    panelMatchRoute,
    panelPlayerRoute,
    panelTeamsRoute,
    panelTeamRoute,
    panelInvitationsRoute,
    panelTournamentNewRoute,
    panelTournamentRoute,
  ]),
  adminRoute,
])

// En GitHub Pages el sitio vive bajo /<repo>/. Vite lo expone como BASE_URL y el router
// necesita el mismo prefijo para resolver rutas; en local es '/' y queda vacío.
const basepath = import.meta.env.BASE_URL.replace(/\/$/, '')

export const router = createRouter({
  routeTree,
  basepath: basepath === '' ? '/' : basepath,
  defaultPreload: 'intent',
  // La restauración del router pelea con la regla del producto: cada pantalla nueva arranca
  // arriba (`ScrollToTop`) y cambiar de sección deja la barra de secciones a la vista
  // (`TournamentSections`). Una sola voz manda el scroll.
  scrollRestoration: false,
})

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}
