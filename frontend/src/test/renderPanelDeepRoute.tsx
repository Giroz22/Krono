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

/**
 * Monta **una** pantalla del panel con parámetros de ruta, sin pasar por el árbol completo.
 *
 * `renderRoute` arma el árbol del producto entero; este helper hace lo mínimo para una página con
 * `$param` —la del deportista y la de la persona— y registra como sondas los destinos a los que
 * esas pantallas enlazan, porque un `Link` a una ruta que el árbol de prueba no conoce revienta
 * antes de poder afirmar nada. El layout del panel no se monta: lo que se prueba es el contenido.
 */
export function renderPanelDeepRoute({
  path,
  url,
  component,
}: {
  /** Ruta hija del panel, con sus parámetros: p. ej. `/personas/$profileId`. */
  path: string
  /** URL concreta del render: p. ej. `/panel/personas/user-1`. */
  url: string
  component: ReactNode
}) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0, staleTime: 0 },
      mutations: { retry: false, networkMode: 'always' },
    },
  })

  const probe = (text: string) => () => <p>{text}</p>
  const rootRoute = createRootRoute({ component: Outlet })
  const layoutRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/panel',
    component: () => <Outlet />,
  })

  const routeTree = rootRoute.addChildren([
    layoutRoute.addChildren([
      // El índice existe para que `/panel` resuelva como destino de vuelta.
      createRoute({ getParentRoute: () => layoutRoute, path: '/', component: probe('panel') }),
      createRoute({
        getParentRoute: () => layoutRoute,
        path: '/torneos/$slug',
        component: probe('torneo'),
      }),
      createRoute({
        getParentRoute: () => layoutRoute,
        path: '/torneos/$slug/partidos/$matchId',
        component: probe('partido'),
      }),
      createRoute({
        getParentRoute: () => layoutRoute,
        path,
        component: () => <>{component}</>,
      }),
    ]),
    createRoute({
      getParentRoute: () => rootRoute,
      path: '/torneos/$slug',
      component: probe('torneo público'),
    }),
  ])

  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [url] }),
  })

  return render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
}
