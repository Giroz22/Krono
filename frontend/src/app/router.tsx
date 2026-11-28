import { createRootRoute, createRoute, createRouter, Outlet } from '@tanstack/react-router'
import { HomePage } from '@/routes/home'

const rootRoute = createRootRoute({
  component: Outlet,
  notFoundComponent: () => (
    <main className="mx-auto max-w-2xl px-5 py-16">
      <h1 className="text-2xl font-semibold">Página no encontrada</h1>
      <p className="mt-3 text-muted">
        <a className="underline" href="./">
          Volver al inicio
        </a>
      </p>
    </main>
  ),
})

const homeRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  component: HomePage,
})

const routeTree = rootRoute.addChildren([homeRoute])

// En GitHub Pages el sitio vive bajo /<repo>/. Vite lo expone como BASE_URL y el router
// necesita el mismo prefijo para resolver rutas; en local es '/' y queda vacío.
const basepath = import.meta.env.BASE_URL.replace(/\/$/, '')

export const router = createRouter({
  routeTree,
  basepath: basepath === '' ? '/' : basepath,
  defaultPreload: 'intent',
})

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}
