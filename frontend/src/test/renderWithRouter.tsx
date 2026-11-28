import type { ReactNode } from 'react'
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { render } from '@testing-library/react'
import { parseRedirectSearch } from '@/features/auth/validation'

/**
 * Los formularios de acceso usan `<Link>` y `useSearch`, así que se montan sobre un router
 * real en memoria en vez de simular el enrutador. Es más fiel y no necesita mocks raros.
 */
export function renderWithRouter(ui: ReactNode, initialPath = '/login') {
  const rootRoute = createRootRoute()
  const component = () => <>{ui}</>

  const homeRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/',
    component: () => null,
  })
  const loginRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/login',
    validateSearch: parseRedirectSearch,
    component,
  })
  const registerRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/register',
    validateSearch: parseRedirectSearch,
    component,
  })

  const router = createRouter({
    routeTree: rootRoute.addChildren([homeRoute, loginRoute, registerRoute]),
    history: createMemoryHistory({ initialEntries: [initialPath] }),
  })

  return render(<RouterProvider router={router} />)
}
