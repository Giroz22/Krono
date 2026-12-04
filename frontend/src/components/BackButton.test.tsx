import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router'
import { BackButton } from '@/components/BackButton'

/**
 * La vuelta es una flecha sola: nombre accesible, sin texto, y dos caminos posibles.
 *
 * Con historial retrocede de verdad —vuelve a donde estaba la persona, no al destino que la
 * pantalla supone— y sin historial (link compartido, pestaña nueva) navega al respaldo declarado.
 * El historial lo decide `history.canGoBack()`, así que una pestaña abierta en la ficha no saca a
 * nadie del sitio.
 */
function renderBack(initialEntries: string[]) {
  const rootRoute = createRootRoute({ component: Outlet })
  const routeTree = rootRoute.addChildren([
    createRoute({
      getParentRoute: () => rootRoute,
      path: '/',
      component: () => <p>portada</p>,
    }),
    createRoute({
      getParentRoute: () => rootRoute,
      path: '/origen',
      component: () => <p>origen</p>,
    }),
    createRoute({
      getParentRoute: () => rootRoute,
      path: '/destino',
      component: () => <BackButton fallback={{ to: '/' }} />,
    }),
  ])

  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries }),
  })

  render(<RouterProvider router={router} />)
  return router
}

describe('BackButton', () => {
  it('es un icono sin texto, con nombre accesible y nombre al mouse', async () => {
    renderBack(['/destino'])

    const back = await screen.findByRole('link', { name: 'Volver' })
    expect(back).toHaveTextContent('')
    expect(back).toHaveAttribute('title', 'Volver')
    // 44 px de objetivo táctil: el estándar del sistema, también en la vuelta.
    expect(back.className).toContain('size-11')
  })

  it('vuelve a la página anterior cuando hay historial', async () => {
    const router = renderBack(['/origen', '/destino'])
    expect(router.state.location.pathname).toBe('/destino')

    await userEvent.click(await screen.findByRole('link', { name: 'Volver' }))

    // Retrocede al origen, no al respaldo: la flecha promete «volver», no «ir al panel».
    expect(router.state.location.pathname).toBe('/origen')
  })

  it('sin historial va al destino de respaldo', async () => {
    const router = renderBack(['/destino'])

    await userEvent.click(await screen.findByRole('link', { name: 'Volver' }))

    expect(router.state.location.pathname).toBe('/')
  })
})
