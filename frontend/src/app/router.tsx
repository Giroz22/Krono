import { createRootRoute, createRoute, createRouter, Outlet } from '@tanstack/react-router'
import { parseRedirectSearch } from '@/features/auth/validation'
import { HomePage } from '@/routes/home'
import { LoginPage } from '@/routes/login'
import { RegisterPage } from '@/routes/register'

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

const routeTree = rootRoute.addChildren([homeRoute, loginRoute, registerRoute])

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
