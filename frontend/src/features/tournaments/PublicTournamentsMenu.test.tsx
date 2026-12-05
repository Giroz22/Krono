import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { PublicTournamentsMenu } from '@/features/tournaments/PublicTournamentsMenu'
import { createFakeSupabase, type TableResponse } from '@/test/fakeSupabase'
import { renderRoute } from '@/test/renderRoute'

/**
 * La navegación del sitio público: la lista de torneos publicados entre la marca y la cuenta.
 *
 * Lo que se afirma es lo que la pantalla promete: muestra los publicados, esconde los borradores,
 * marca el torneo que se está mirando y no dibuja una caja vacía cuando no hay nada.
 */

const mocks = vi.hoisted(() => ({ client: null as unknown }))

vi.mock('@/lib/supabase', () => ({
  isSupabaseConfigured: true,
  getSupabase: () => mocks.client,
}))

const published = {
  id: 't1',
  slug: 'copa-primavera',
  name: 'Copa Primavera',
  category: 'mixed',
  status: 'published',
  starts_on: '2027-03-14',
  ends_on: '2027-03-15',
  venue: 'Pileta del Club',
  is_public: true,
}

const draft = {
  id: 't2',
  slug: 'copa-de-otono',
  name: 'Copa de Otoño',
  category: 'women',
  status: 'draft',
  starts_on: '2027-04-10',
  ends_on: '2027-04-11',
  venue: null,
  is_public: false,
}

function renderMenu(tournaments: TableResponse, path = '/') {
  mocks.client = createFakeSupabase({ tables: { tournaments } })
  // La navegación vive en el encabezado de la portada y de la ficha del torneo: en las dos rutas
  // hay un disparador con la misma lista.
  return renderRoute(
    { home: <PublicTournamentsMenu />, publicTournament: <PublicTournamentsMenu /> },
    path,
  )
}

async function openMenu() {
  const user = userEvent.setup()
  await user.click(await screen.findByRole('button', { name: /Torneos/i }))
  return user
}

describe('navegación de torneos públicos', () => {
  afterEach(() => {
    cleanup()
    mocks.client = null
  })

  it('abre la lista de publicados y deja afuera los borradores', async () => {
    renderMenu([published, draft])

    await openMenu()

    expect(await screen.findByRole('link', { name: /Copa Primavera/ })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Copa de Otoño/ })).not.toBeInTheDocument()
    expect(screen.getByText('Torneos publicados')).toBeInTheDocument()
  })

  it('marca con aria-current el torneo que se está mirando', async () => {
    renderMenu([published], '/torneos/copa-primavera')

    await openMenu()

    const link = await screen.findByRole('link', { name: /Copa Primavera/ })
    expect(link).toHaveAttribute('aria-current', 'page')
    expect(link).toHaveAttribute('href', '/torneos/copa-primavera')
  })

  it('sin torneos publicados lo dice en vez de mostrar una lista vacía', async () => {
    renderMenu([])

    await openMenu()

    await waitFor(() => {
      expect(screen.getByText('Todavía no hay torneos publicados.')).toBeInTheDocument()
    })
  })

  it('el primer toque en un torneo navega aunque el enlace no reciba el foco', async () => {
    const { router } = renderMenu([published])
    const user = await openMenu()
    const link = await screen.findByRole('link', { name: /Copa Primavera/ })

    // Gesto de iOS: `pointerdown` adentro y el foco se va a ninguna parte, porque Safari no le da
    // el foco al enlace que se toca. Antes eso desmontaba la lista y el toque no navegaba.
    link.dispatchEvent(new Event('pointerdown', { bubbles: true }))
    ;(document.activeElement as HTMLElement | null)?.blur()
    expect(screen.getByRole('link', { name: /Copa Primavera/ })).toBeInTheDocument()

    await user.click(link)

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/torneos/copa-primavera')
    })
  })
})
