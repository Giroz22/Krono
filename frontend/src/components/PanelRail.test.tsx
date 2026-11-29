import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { PanelFrame } from '@/components/PanelFrame'
import { renderRoute } from '@/test/renderRoute'

/**
 * El riel del área privada tiene dos comportamientos para el mismo estado.
 *
 * En escritorio es una columna: se oculta deslizándose y el contenido se corre. No hay scrim ni
 * trampa de foco —no es modal—; `Escape` es solo un atajo.
 *
 * Abajo de 1024 px no hay ancho que descontar, así que es un overlay: `role="dialog"`, scrim,
 * scroll del fondo bloqueado, foco atrapado dentro y devuelto al botón al cerrar. Se simula el
 * ancho angosto con `matchMedia`; sin él (jsdom no lo implementa) el hook devuelve escritorio.
 */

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

function rail(): HTMLElement {
  return document.querySelector('.panel-rail') as HTMLElement
}

function scrim(): HTMLElement | null {
  return document.querySelector('.panel-scrim')
}

describe('riel del área privada', () => {
  beforeEach(() => {
    stubViewport(false)
  })

  afterEach(() => {
    cleanup()
    delete (window as { matchMedia?: unknown }).matchMedia
    document.body.style.overflow = ''
    document.body.style.paddingInlineEnd = ''
  })

  it('en escritorio no es modal: sin diálogo ni scrim, con Escape como atajo', async () => {
    renderFrame()

    const toggle = await screen.findByRole('button', { name: 'Ocultar navegación' })
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(scrim()).toBeNull()

    // El foco no entra solo: abrir no interrumpe lo que la persona estaba haciendo.
    expect(screen.getByRole('link', { name: 'Mis torneos' })).not.toHaveFocus()

    toggle.focus()
    await userEvent.keyboard('{Escape}')

    expect(screen.getByRole('button', { name: 'Mostrar navegación' })).toHaveFocus()
    expect(rail()).toHaveAttribute('data-state', 'closed')
    expect(window.localStorage.getItem('krono-panel-nav')).toBe('closed')
  })

  it('a 390 arranca cerrado y no toca la preferencia de escritorio', async () => {
    stubViewport(true)
    window.localStorage.setItem('krono-panel-nav', 'open')

    renderFrame()

    const toggle = await screen.findByRole('button', { name: 'Mostrar navegación' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(rail()).toHaveAttribute('data-state', 'closed')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(window.localStorage.getItem('krono-panel-nav')).toBe('open')
  })

  it('a 390 el overlay atrapa el foco, bloquea el fondo y cierra con Escape devolviéndolo', async () => {
    stubViewport(true)
    renderFrame()

    const toggle = await screen.findByRole('button', { name: 'Mostrar navegación' })
    toggle.focus()
    await userEvent.keyboard('{Enter}')

    const dialog = await screen.findByRole('dialog', { name: 'Navegación' })
    expect(dialog).toHaveAttribute('aria-modal', 'true')
    expect(screen.getByRole('button', { name: 'Ocultar navegación' })).toHaveAttribute(
      'aria-expanded',
      'true',
    )
    // El fondo no scrollea mientras el overlay está abierto.
    expect(document.body.style.overflow).toBe('hidden')
    // El foco empieza en el primer destino.
    expect(screen.getByRole('link', { name: 'Mis torneos' })).toHaveFocus()

    // Tab en el último elemento no escapa: vuelve al primero del diálogo, que es la salida
    // visible del overlay (el foco inicial entra en el primer destino, no acá).
    const last = screen.getByRole('link', { name: 'Volver a la portada' })
    const closeButton = screen.getByRole('button', { name: 'Cerrar navegación' })
    last.focus()
    fireEvent.keyDown(last, { key: 'Tab' })
    expect(closeButton).toHaveFocus()

    // Shift+Tab en el primero tampoco escapa hacia atrás.
    fireEvent.keyDown(closeButton, { key: 'Tab', shiftKey: true })
    expect(last).toHaveFocus()

    await userEvent.keyboard('{Escape}')

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(rail()).toHaveAttribute('data-state', 'closed')
    expect(toggle).toHaveFocus()
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    // Al cerrar se devuelve el scroll al fondo.
    expect(document.body.style.overflow).toBe('')
  })

  it('a 390 el scrim cierra el overlay y devuelve el foco al botón', async () => {
    stubViewport(true)
    renderFrame()

    const toggle = await screen.findByRole('button', { name: 'Mostrar navegación' })
    await userEvent.click(toggle)

    await waitFor(() => {
      expect(screen.getByRole('dialog', { name: 'Navegación' })).toBeInTheDocument()
    })
    const veil = scrim()
    expect(veil).not.toBeNull()

    await userEvent.click(veil!)

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(rail()).toHaveAttribute('data-state', 'closed')
    expect(toggle).toHaveFocus()
    expect(document.body.style.overflow).toBe('')
  })

  it('el riel muestra el rótulo, los destinos y la salida al pie', async () => {
    renderFrame()

    await screen.findByRole('button', { name: 'Ocultar navegación' })

    expect(screen.getByText('Navegación')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Mis torneos' })).toHaveAttribute('aria-current', 'page')
    expect(rail()).toContainElement(screen.getByRole('link', { name: 'Ajustes' }))
    expect(rail()).toContainElement(screen.getByRole('link', { name: 'Volver a la portada' }))
    expect(screen.queryByRole('link', { name: 'Administración' })).not.toBeInTheDocument()
  })
})
