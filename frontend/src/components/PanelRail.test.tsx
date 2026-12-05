import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { PanelFrame } from '@/components/PanelFrame'
import { renderRoute } from '@/test/renderRoute'

/**
 * El riel del área privada tiene dos formas en escritorio —expandido y minimizado— y un tercer
 * comportamiento en pantalla angosta.
 *
 * En escritorio el riel nunca desaparece: se achica a iconos y el control que lo alterna vive
 * adentro, en su renglón superior. No hay scrim ni trampa de foco —no es modal—; `Escape`
 * minimiza, que es la salida rápida del teclado.
 *
 * Abajo de 1024 px no hay ancho que descontar, así que es un overlay: `role="dialog"`, scrim,
 * scroll del fondo bloqueado, foco atrapado dentro y devuelto al botón de la barra al cerrar
 * —cerrado no hay riel donde poner el control—. Se simula el ancho angosto con `matchMedia`; sin
 * él (jsdom no lo implementa) el hook devuelve escritorio.
 *
 * La persona **no** vive acá: su cuenta está en la barra de arriba (`PanelTopBar`). Al pie del
 * riel queda una sola pieza, el atajo a los ajustes.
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

  it('en escritorio no es modal: el control vive en el riel y Escape lo minimiza', async () => {
    // El defecto es minimizado: quien quiere las etiquetas lo elige, y esa elección es la que se
    // ejerce en este test.
    window.localStorage.setItem('krono-panel-nav', 'expanded')
    renderFrame()

    const toggle = await screen.findByRole('button', { name: 'Minimizar navegación' })
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    // El control está dentro de la superficie que gobierna, no en el encabezado.
    expect(rail()).toContainElement(toggle)
    expect(rail()).toHaveAttribute('data-compact', 'false')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(scrim()).toBeNull()

    // El foco no entra solo: minimizar no interrumpe lo que la persona estaba haciendo.
    expect(screen.getByRole('link', { name: 'Torneos' })).not.toHaveFocus()

    toggle.focus()
    await userEvent.keyboard('{Escape}')

    const expand = await screen.findByRole('button', { name: 'Expandir navegación' })
    expect(expand).toHaveAttribute('aria-expanded', 'false')
    // Minimizado no es oculto: el riel sigue visible y en el árbol accesible.
    expect(rail()).toHaveAttribute('data-state', 'open')
    expect(rail()).toHaveAttribute('data-compact', 'true')
    expect(rail()).not.toHaveAttribute('aria-hidden')
    expect(screen.getByRole('navigation', { name: 'Secciones de tu cuenta' })).toBeInTheDocument()
    expect(window.localStorage.getItem('krono-panel-nav')).toBe('compact')
  })

  it('sin preferencia arranca minimizado y no inventa una elección', async () => {
    renderFrame()

    expect(await screen.findByRole('button', { name: 'Expandir navegación' })).toHaveAttribute(
      'aria-expanded',
      'false',
    )
    expect(rail()).toHaveAttribute('data-compact', 'true')
    // Minimizado no es oculto: sigue en el árbol accesible y no se escribe una preferencia que
    // nadie eligió.
    expect(screen.getByRole('navigation', { name: 'Secciones de tu cuenta' })).toBeInTheDocument()
    expect(window.localStorage.getItem('krono-panel-nav')).toBeNull()
  })

  it('minimizado conserva los nombres accesibles y vuelve a expandirse con el mismo control', async () => {
    window.localStorage.setItem('krono-panel-nav', 'compact')
    renderFrame()

    const expand = await screen.findByRole('button', { name: 'Expandir navegación' })
    expect(rail()).toHaveAttribute('data-compact', 'true')
    // El texto no se borra: se oculta visualmente, así el nombre del enlace no cambia de estado.
    const destination = screen.getByRole('link', { name: 'Torneos' })
    expect(destination).toHaveAttribute('title', 'Torneos')
    // Minimizado el pie sigue entrando: el engranaje es un cuadrado de 44 px con su nombre.
    const settings = screen.getByRole('link', { name: 'Ajustes' })
    expect(settings).toHaveAttribute('href', '/panel/ajustes')
    expect(rail()).toContainElement(settings)

    await userEvent.click(expand)

    expect(rail()).toHaveAttribute('data-compact', 'false')
    expect(screen.getByRole('button', { name: 'Minimizar navegación' })).toHaveAttribute(
      'aria-expanded',
      'true',
    )
    expect(window.localStorage.getItem('krono-panel-nav')).toBe('expanded')
    expect(screen.getByRole('link', { name: 'Torneos' })).not.toHaveAttribute('title')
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
    expect(screen.getByRole('link', { name: 'Torneos' })).toHaveFocus()

    // Tab en el último elemento no escapa: vuelve al primero del diálogo, que ahora es la marca
    // del renglón superior (el foco inicial entra en el primer destino de la navegación). La
    // última parada del pie es el atajo a los ajustes.
    const last = screen.getByRole('link', { name: 'Ajustes' })
    const first = rail().querySelector('.site-brand') as HTMLElement
    expect(screen.getByRole('button', { name: 'Cerrar navegación' })).toBeInTheDocument()
    last.focus()
    fireEvent.keyDown(last, { key: 'Tab' })
    expect(first).toHaveFocus()

    // Shift+Tab en el primero tampoco escapa hacia atrás.
    fireEvent.keyDown(first, { key: 'Tab', shiftKey: true })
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

  it('el riel muestra la marca, los destinos y el atajo a los ajustes al pie', async () => {
    // El estado por defecto es minimizado —ahí la marca no entra—: esta prueba mira la forma
    // expandida, así que la elige.
    window.localStorage.setItem('krono-panel-nav', 'expanded')
    renderFrame()

    await screen.findByRole('button', { name: 'Minimizar navegación' })

    // En escritorio la marca vive en el riel y la barra de arriba no la repite.
    expect(rail()).toContainElement(screen.getByRole('link', { name: 'Krono, ir a la portada' }))
    expect(screen.queryByText('Navegación')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Torneos' })).toHaveAttribute('aria-current', 'page')

    // El pie es una sola pieza sobre la regla: el engranaje. La cuenta no está acá —su menú tiene
    // la apariencia, *Ajustes* y la salida—, y la persona vive en la barra de arriba.
    const foot = document.querySelector('.panel-rail__foot') as HTMLElement
    expect(foot.querySelector('.rule')).not.toBeNull()
    expect(foot.querySelectorAll('a, button')).toHaveLength(1)
    const settings = screen.getByRole('link', { name: 'Ajustes' })
    expect(foot).toContainElement(settings)
    expect(settings).toHaveAttribute('href', '/panel/ajustes')
    expect(settings.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
    expect(document.querySelector('.panel-rail__person')).toBeNull()
    expect(screen.queryByRole('group', { name: 'Apariencia' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Salir' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Administración' })).not.toBeInTheDocument()
    // La cuenta se fue al pie del riel y vive en la barra, que es la única entrada de cuenta.
    expect(rail()).not.toContainElement(
      screen.getByRole('button', { name: /Tu cuenta, menú de acceso/ }),
    )
    expect(document.querySelector('.panel-topbar')).toContainElement(
      screen.getByRole('button', { name: /Tu cuenta, menú de acceso/ }),
    )
  })
})
