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
import { NotFoundPage } from '@/routes/not-found'

/**
 * Monta las pantallas sobre un router en memoria con la **misma forma de árbol** que la app:
 * `/panel` es una ruta de layout con sus dos hijas, `/panel` y `/panel/ajustes`, y `/admin` es
 * hermana. Sin eso, los `Link` a rutas anidadas no resolverían y el guard del layout no se
 * podría probar tal como corre en el navegador.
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
  admin?: ReactNode
  login?: ReactNode
  register?: ReactNode
  home?: ReactNode
}

export function renderRoute(screens: RouteScreens, initialPath = '/panel') {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0, staleTime: 0 },
      mutations: { retry: false },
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
  const panelSettingsRoute = createRoute({
    getParentRoute: () => panelLayoutRoute,
    path: '/ajustes',
    component: screen(screens.panelSettings),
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
    panelLayoutRoute.addChildren([panelIndexRoute, panelSettingsRoute]),
    createRoute({ getParentRoute: () => rootRoute, path: '/admin', component: screen(screens.admin) }),
  ])

  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [initialPath] }),
  })

  return render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
}
