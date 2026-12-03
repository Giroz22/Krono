import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Dialog } from '@/components/Dialog'

/**
 * La ventana se cierra sólo con sus salidas: la X y `Escape`.
 *
 * El caso que se protege es real y silencioso: llenando un formulario, seleccionar texto con el
 * puntero y soltar el botón afuera del recuadro. El navegador emite el `click` en el ancestro común
 * —el fondo— así que un overlay que cierra se llevaba los datos a medio escribir.
 */

function renderDialog(onClose = vi.fn()) {
  render(
    <Dialog title="Editar torneo" onClose={onClose}>
      <label className="field">
        <span className="label">Nombre</span>
        <input className="field-input" defaultValue="Copa Primavera" />
      </label>
    </Dialog>,
  )
  return onClose
}

/** El overlay es el contenedor que la ventana trae puesto: lo que en la pantalla es el fondo. */
function backdrop() {
  const panel = screen.getByRole('dialog', { name: 'Editar torneo' })
  return panel.parentElement as HTMLElement
}

describe('Dialog', () => {
  afterEach(cleanup)

  it('no se cierra al tocar el fondo', async () => {
    const onClose = renderDialog()

    await userEvent.click(backdrop())

    expect(onClose).not.toHaveBeenCalled()
    expect(screen.getByRole('dialog', { name: 'Editar torneo' })).toBeInTheDocument()
  })

  it('no se cierra cuando el clic nace en un campo y termina en el fondo', () => {
    const onClose = renderDialog()
    // Lo que hace el navegador al soltar el botón afuera: el clic se despacha en el ancestro común.
    backdrop().dispatchEvent(new MouseEvent('click', { bubbles: true }))

    expect(onClose).not.toHaveBeenCalled()
  })

  it('el fondo no se lleva el foco', async () => {
    renderDialog()

    // Sin cerrar, el clic afuera tampoco puede dejar el tabulador apuntando al `<body>`.
    backdrop().dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))

    expect(backdrop().contains(document.activeElement)).toBe(true)
  })

  it('se cierra con la X', async () => {
    const onClose = renderDialog()

    await userEvent.click(screen.getByRole('button', { name: 'Cerrar' }))

    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('se cierra con Escape', async () => {
    const onClose = renderDialog()

    await userEvent.keyboard('{Escape}')

    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('el foco no se escapa de la ventana con Tab', async () => {
    renderDialog()

    const panel = screen.getByRole('dialog', { name: 'Editar torneo' })
    screen.getByRole('button', { name: 'Cerrar' }).focus()
    await userEvent.tab()

    expect(panel.contains(document.activeElement)).toBe(true)
  })
})
