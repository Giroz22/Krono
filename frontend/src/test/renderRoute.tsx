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
 * Monta una pantalla con router y caché de consultas reales, como en la app.
 *
 * El router es el mismo tipo de árbol que usa el proyecto (rutas reales, `Link` reales), así el
 * encabezado y las redirecciones se comportan igual que en el navegador. Cada render estrena su
 * caché: un test no puede ver datos de otro.
 */
export function renderRoute(ui: ReactNode, initialPath = '/panel') {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0, staleTime: 0 },
      mutations: { retry: false },
    },
  })

  const rootRoute = createRootRoute({ component: Outlet, notFoundComponent: NotFoundPage })
  const component = () => <>{ui}</>

  const routeTree = rootRoute.addChildren([
    createRoute({ getParentRoute: () => rootRoute, path: '/', component: () => null }),
    createRoute({ getParentRoute: () => rootRoute, path: '/panel', component }),
    createRoute({ getParentRoute: () => rootRoute, path: '/admin', component }),
    createRoute({
      getParentRoute: () => rootRoute,
      path: '/login',
      validateSearch: parseRedirectSearch,
      component: () => null,
    }),
    createRoute({
      getParentRoute: () => rootRoute,
      path: '/register',
      validateSearch: parseRedirectSearch,
      component: () => null,
    }),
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
