import type { ReactNode } from 'react'
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render } from '@testing-library/react'
import { parseRedirectSearch } from '@/features/auth/validation'
import { redirectAdminIndex } from '@/routes/admin'
import { NotFoundPage } from '@/routes/not-found'
import { parseTournamentDetailSearch } from '@/routes/panel-tournament'

/**
 * Monta las pantallas sobre un router en memoria con la **misma forma de árbol** que la app:
 * `/panel` y `/admin` son rutas de layout con sus hijas, y las públicas cuelgan de la raíz. Sin
 * eso, los `Link` a rutas anidadas no resolverían y el guard del layout no se podría probar tal
 * como corre en el navegador.
 *
 * Cada render estrena su caché de consultas: un test no puede ver datos de otro.
 */
export type RouteScreens = {
  /** Componente de la ruta de layout: normalmente `<PanelLayout />`, que dibuja el `Outlet`. */
  panelLayout?: ReactNode
  /** Hija índice `/panel`. */
  panel?: ReactNode
  /** Hija `/panel/ajustes`. */
  panelSettings?: ReactNode
  /** Hija `/panel/cambiar-contrasena`. */
  panelChangePassword?: ReactNode
  /** Hija `/panel/torneos/nuevo`. Sin componente, una sonda: los tests que solo navegan no la montan. */
  panelTournamentNew?: ReactNode
  /** Hija `/panel/torneos/$slug`. */
  panelTournament?: ReactNode
  /** Hija `/panel/torneos/$slug/partidos/$matchId`. */
  panelMatch?: ReactNode
  /** Apartado *Equipos* (`/panel/equipos`). */
  panelTeams?: ReactNode
  /** Página del equipo en el panel (`/panel/equipos/$teamId`). */
  panelTeam?: ReactNode
  /** Bandeja de invitaciones (`/panel/invitaciones`). */
  panelInvitations?: ReactNode
  /** Página de la persona (`/panel/personas/$profileId`): la cuenta detrás de una fila del plantel. */
  panelPerson?: ReactNode
  /** Layout del panel de plataforma (`/admin`): guard, marco y barra de apartados. */
  admin?: ReactNode
  /** Apartado `/admin/torneos`. */
  adminTournaments?: ReactNode
  /** Apartado `/admin/cuentas`. */
  adminAccounts?: ReactNode
  /** Apartado `/admin/auditoria`. */
  adminAudit?: ReactNode
  /** Página pública de invitación (`/invitacion/$token`). */
  invite?: ReactNode
  /** Ficha pública del torneo (`/torneos/$slug`). */
  publicTournament?: ReactNode
  /** Página pública del partido (`/torneos/$slug/partidos/$matchId`). */
  publicMatch?: ReactNode
  /** Página pública del equipo (`/torneos/$slug/equipos/$teamId`). */
  publicTeam?: ReactNode
  login?: ReactNode
  register?: ReactNode
  home?: ReactNode
}

export function renderRoute(screens: RouteScreens, initialPath = '/panel') {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0, staleTime: 0 },
      mutations: { retry: false, networkMode: 'always' },
    },
  })

  const rootRoute = createRootRoute({ component: Outlet, notFoundComponent: NotFoundPage })
  const screen = (node: ReactNode) => () => <>{node}</>
  // Sin layout propio, la ruta de layout solo deja pasar a su hija: los tests que no prueban la
  // barra no tienen que montarla.
  const layout = screens.panelLayout ? screen(screens.panelLayout) : () => <Outlet />

  const panelLayoutRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/panel',
    component: layout,
  })
  const panelIndexRoute = createRoute({
    getParentRoute: () => panelLayoutRoute,
    path: '/',
    component: screen(screens.panel),
  })
  const panelMatchRoute = createRoute({
    getParentRoute: () => panelLayoutRoute,
    path: '/torneos/$slug/partidos/$matchId',
    component: screen(screens.panelMatch ?? <p>partido</p>),
  })
  const panelSettingsRoute = createRoute({
    getParentRoute: () => panelLayoutRoute,
    path: '/ajustes',
    component: screen(screens.panelSettings),
  })
  const panelChangePasswordRoute = createRoute({
    getParentRoute: () => panelLayoutRoute,
    path: '/cambiar-contrasena',
    component: screen(screens.panelChangePassword ?? <p>cambio de contraseña</p>),
  })
  const panelTournamentNewRoute = createRoute({
    getParentRoute: () => panelLayoutRoute,
    path: '/torneos/nuevo',
    component: screen(screens.panelTournamentNew ?? <p>alta de torneo</p>),
  })
  const panelTeamsRoute = createRoute({
    getParentRoute: () => panelLayoutRoute,
    path: '/equipos',
    component: screen(screens.panelTeams),
  })
  const panelTeamRoute = createRoute({
    getParentRoute: () => panelLayoutRoute,
    path: '/equipos/$teamId',
    component: screen(screens.panelTeam),
  })
  const panelInvitationsRoute = createRoute({
    getParentRoute: () => panelLayoutRoute,
    path: '/invitaciones',
    component: screen(screens.panelInvitations),
  })
  const panelTournamentRoute = createRoute({
    getParentRoute: () => panelLayoutRoute,
    path: '/torneos/$slug',
    validateSearch: parseTournamentDetailSearch,
    component: screen(screens.panelTournament ?? <p>detalle del torneo</p>),
  })
  const panelPersonRoute = createRoute({
    getParentRoute: () => panelLayoutRoute,
    path: '/personas/$profileId',
    component: screen(screens.panelPerson ?? <p>persona</p>),
  })

  /* El panel de plataforma es un layout con sus tres apartados, igual que en la app. El índice usa
     el redirect de producción: una prueba de `/admin` no sirve si el árbol de prueba inventa otro
     destino. */
  const adminRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/admin',
    component: screens.admin ? screen(screens.admin) : () => <Outlet />,
  })
  const adminIndexRoute = createRoute({
    getParentRoute: () => adminRoute,
    path: '/',
    beforeLoad: redirectAdminIndex,
  })
  const adminTournamentsRoute = createRoute({
    getParentRoute: () => adminRoute,
    path: '/torneos',
    component: screen(screens.adminTournaments ?? <p>torneos de la plataforma</p>),
  })
  const adminAccountsRoute = createRoute({
    getParentRoute: () => adminRoute,
    path: '/cuentas',
    component: screen(screens.adminAccounts ?? <p>cuentas de la plataforma</p>),
  })
  const adminAuditRoute = createRoute({
    getParentRoute: () => adminRoute,
    path: '/auditoria',
    component: screen(screens.adminAudit ?? <p>auditoría de la plataforma</p>),
  })

  const routeTree = rootRoute.addChildren([
    createRoute({ getParentRoute: () => rootRoute, path: '/', component: screen(screens.home) }),
    createRoute({
      getParentRoute: () => rootRoute,
      path: '/login',
      validateSearch: parseRedirectSearch,
      component: screen(screens.login),
    }),
    createRoute({
      getParentRoute: () => rootRoute,
      path: '/register',
      validateSearch: parseRedirectSearch,
      component: screen(screens.register),
    }),
    panelLayoutRoute.addChildren([
      panelIndexRoute,
      panelSettingsRoute,
      panelChangePasswordRoute,
      panelTournamentNewRoute,
      panelTournamentRoute,
      panelMatchRoute,
      panelTeamsRoute,
      panelTeamRoute,
      panelPersonRoute,
      panelInvitationsRoute,
    ]),
    createRoute({
      getParentRoute: () => rootRoute,
      path: '/invitacion/$token',
      component: screen(screens.invite ?? <p>invitación</p>),
    }),
    createRoute({
      getParentRoute: () => rootRoute,
      path: '/torneos/$slug',
      validateSearch: parseTournamentDetailSearch,
      component: screen(screens.publicTournament ?? <p>torneo público</p>),
    }),
    createRoute({
      getParentRoute: () => rootRoute,
      path: '/torneos/$slug/partidos/$matchId',
      component: screen(screens.publicMatch ?? <p>partido público</p>),
    }),
    createRoute({
      getParentRoute: () => rootRoute,
      path: '/torneos/$slug/equipos/$teamId',
      component: screen(screens.publicTeam ?? <p>equipo público</p>),
    }),
    adminRoute.addChildren([
      adminIndexRoute,
      adminTournamentsRoute,
      adminAccountsRoute,
      adminAuditRoute,
    ]),
  ])

  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [initialPath] }),
  })

  const result = render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )

  // El cliente viaja con el resultado: un test puede espiar la invalidación de una consulta. El
  // router también, para afirmar dónde quedó la URL después de un clic que navega.
  return { ...result, queryClient, router }
}
