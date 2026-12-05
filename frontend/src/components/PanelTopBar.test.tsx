import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { PanelFrame } from '@/components/PanelFrame'
import { createFakeSupabase } from '@/test/fakeSupabase'
import { renderRoute } from '@/test/renderRoute'

/**
 * La barra del área privada: **una sola fila** arriba del contenido, con la persona a la derecha.
 *
 * En escritorio la izquierda queda vacía mientras el riel muestra la marca —expandido— y la trae
 * cuando el riel está minimizado, que es solo el control: la marca nunca se dibuja dos veces. Abajo
 * de 1024 px trae además el control del riel y la marca: es la fusión de dos barras en una, así
 * que en ningún ancho hay dos encabezados apilados.
 *
 * Lo que la barra no hace: repetir la navegación. El menú de cuenta sigue siendo el mismo del
 * riel —apariencia, *Ajustes* y salir—, sin sumar destinos de trabajo. Se simula el ancho con
 * `matchMedia`, igual que en `PanelRail.test`.
 */

const mocks = vi.hoisted(() => ({
  client: null as unknown,
  session: null as unknown,
}))

vi.mock('@/lib/supabase', () => ({
  isSupabaseConfigured: true,
  getSupabase: () => mocks.client,
}))

vi.mock('@/features/auth/session', () => ({
  useSession: () => mocks.session,
  refreshProfile: async () => {},
  signOutCurrentUser: async () => {},
}))

const user = { id: 'user-ana', email: 'ana@krono.test', displayName: 'Ana Gómez', avatarPath: null }

function stubViewport(narrow: boolean): void {
  window.matchMedia = ((query: string) => ({
    matches: !narrow && query.includes('min-width: 1024px'),
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia
}

function renderFrame() {
  return renderRoute(
    {
      panelLayout: (
        <PanelFrame isAdmin={false}>
          <p>contenido del panel</p>
        </PanelFrame>
      ),
    },
    '/panel',
  )
}

function bar(): HTMLElement {
  return document.querySelector('.panel-topbar') as HTMLElement
}

describe('barra del área privada', () => {
  beforeEach(() => {
    stubViewport(false)
    mocks.client = createFakeSupabase()
    mocks.session = { status: 'anonymous' }
  })

  afterEach(() => {
    cleanup()
    delete (window as { matchMedia?: unknown }).matchMedia
    document.body.style.overflow = ''
    document.body.style.paddingInlineEnd = ''
    mocks.client = null
  })

  it('en escritorio es la única franja de arriba y lleva la cuenta a la derecha', async () => {
    // La marca vive en el riel expandido: el defecto es minimizado, así que se elige acá.
    window.localStorage.setItem('krono-panel-nav', 'expanded')
    renderFrame()

    const topBar = await screen.findByRole('banner')
    expect(screen.getAllByRole('banner')).toHaveLength(1)
    expect(topBar).toBe(bar())
    expect(topBar).toContainElement(screen.getByRole('button', { name: /menú de acceso/ }))

    // Nada a la izquierda: el riel expandido ya muestra la marca y el control del riel no se repite
    // arriba.
    expect(within(topBar).queryByRole('link', { name: 'Krono, ir a la portada' })).toBeNull()
    expect(within(topBar).queryByRole('button', { name: /navegación/i })).toBeNull()
    expect(document.querySelector('.panel-rail')).toContainElement(
      screen.getByRole('link', { name: 'Krono, ir a la portada' }),
    )

    // La barra es la primera pieza del cuerpo y la columna de contenido viene después: su
    // superficie y su separador cruzan todo el ancho, así que no hay envoltorio con margen ni una
    // `hr.rule` aparte —el hairline lo dibuja la propia barra, como el riel—.
    expect(topBar.closest('.mx-auto.max-w-6xl')).toBeNull()
    expect(topBar.nextElementSibling).toHaveClass('mx-auto', 'max-w-6xl')
  })

  it('con el riel minimizado la marca vive en la barra y el riel no la repite', async () => {
    // Minimizado es el estado por defecto; se escribe igual para no depender del orden de los tests.
    window.localStorage.setItem('krono-panel-nav', 'compact')
    renderFrame()

    const topBar = await screen.findByRole('banner')
    const rail = document.querySelector('.panel-rail') as HTMLElement

    // La marca existe una sola vez: en la barra, porque el riel de 72 px es solo el control.
    expect(within(topBar).getByRole('link', { name: 'Krono, ir a la portada' })).toBeInTheDocument()
    expect(within(rail).queryByRole('link', { name: 'Krono, ir a la portada' })).toBeNull()
    expect(within(rail).getByRole('button', { name: 'Expandir navegación' })).toBeInTheDocument()

    // Expandir el riel devuelve la marca a la columna y deja la izquierda de la barra vacía.
    await userEvent.click(within(rail).getByRole('button', { name: 'Expandir navegación' }))

    await waitFor(() =>
      expect(within(topBar).queryByRole('link', { name: 'Krono, ir a la portada' })).toBeNull(),
    )
    expect(within(rail).getByRole('link', { name: 'Krono, ir a la portada' })).toBeInTheDocument()
  })

  it('a 390 una sola barra junta el control del riel, la marca y la cuenta', async () => {
    stubViewport(true)
    renderFrame()

    const topBar = await screen.findByRole('banner')
    expect(screen.getAllByRole('banner')).toHaveLength(1)
    expect(topBar).toBe(bar())

    const toggle = within(topBar).getByRole('button', { name: 'Mostrar navegación' })
    expect(within(topBar).getByRole('link', { name: 'Krono, ir a la portada' })).toBeInTheDocument()
    expect(within(topBar).getByRole('button', { name: /menú de acceso/ })).toBeInTheDocument()

    // El control está en la barra porque el riel cerrado no tiene dónde ponerlo, y el foco vuelve
    // acá cuando el overlay se cierra: es su disparador. Cerrado, el `nav` sigue en el DOM pero
    // fuera del árbol accesible, así que se consulta por el documento.
    expect(toggle).toHaveAttribute('aria-controls', document.querySelector('.panel-nav')!.id)

    await userEvent.click(toggle)

    const dialog = await screen.findByRole('dialog', { name: 'Navegación' })
    expect(dialog).toBeInTheDocument()

    await userEvent.keyboard('{Escape}')

    expect(screen.queryByRole('dialog')).toBeNull()
    expect(toggle).toHaveFocus()
  })

  it('el menú de la cuenta no repite los destinos del riel', async () => {
    mocks.session = { status: 'authenticated', user }
    renderFrame()

    const topBar = await screen.findByRole('banner')
    const trigger = within(topBar).getByRole('button', { name: /Ana Gómez, menú de cuenta/ })
    // El nombre completo sigue disponible aunque la fila lo recorte.
    expect(within(topBar).getByTitle('Ana Gómez')).toBeInTheDocument()

    await userEvent.click(trigger)

    expect(within(topBar).getByRole('group', { name: 'Apariencia' })).toBeInTheDocument()
    expect(within(topBar).getByRole('link', { name: 'Ajustes' })).toHaveAttribute(
      'href',
      '/panel/ajustes',
    )
    expect(within(topBar).getByRole('button', { name: 'Salir' })).toBeInTheDocument()
    // La navegación de trabajo es una sola y ya está en el riel: acá solo va la bandeja de
    // invitaciones, que es de la persona y no una sección del panel.
    expect(within(topBar).queryByRole('link', { name: 'Torneos' })).toBeNull()
    expect(within(topBar).queryByRole('link', { name: 'Equipos' })).toBeNull()
    expect(within(topBar).getByRole('link', { name: 'Invitaciones' })).toHaveAttribute(
      'href',
      '/panel/invitaciones',
    )
  })
})
