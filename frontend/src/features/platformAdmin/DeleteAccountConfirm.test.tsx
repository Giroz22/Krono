import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { DeleteAccountConfirm } from '@/features/platformAdmin/AdminAccounts'
import type { PlatformAccount } from '@/features/platformAdmin/data'

/**
 * Borrar una cuenta es la única acción sin vuelta atrás: el botón solo se habilita cuando el email
 * escrito coincide exactamente con el de la cuenta objetivo.
 */

const account: PlatformAccount = {
  id: 'user-carla',
  display_name: 'Carla',
  email: 'carla@krono.test',
  email_confirmed_at: '2026-01-02T10:00:00Z',
  created_at: '2026-01-02T10:00:00Z',
  is_platform_admin: false,
  tournaments_owned: 0,
}

function renderConfirm(onConfirm = vi.fn()) {
  render(
    <DeleteAccountConfirm account={account} pending={false} onConfirm={onConfirm} onCancel={vi.fn()} />,
  )
  return onConfirm
}

describe('DeleteAccountConfirm', () => {
  afterEach(cleanup)

  it('no habilita el borrado sin escribir el email', () => {
    renderConfirm()

    expect(screen.getByRole('button', { name: 'Borrar definitivamente' })).toBeDisabled()
    expect(screen.getByText(/no se puede deshacer/i)).toBeInTheDocument()
  })

  it('sigue deshabilitado con un email que no coincide', async () => {
    renderConfirm()

    const input = screen.getByLabelText('Escribí el email de la cuenta para confirmar')
    await userEvent.type(input, 'carla@krono')

    expect(screen.getByRole('button', { name: 'Borrar definitivamente' })).toBeDisabled()
    expect(screen.getByText(/el email no coincide todavía/i)).toBeInTheDocument()

    await userEvent.type(input, '.test')

    expect(screen.getByRole('button', { name: 'Borrar definitivamente' })).toBeEnabled()
  })

  it('se habilita recién con el email exacto y confirma una sola vez', async () => {
    const onConfirm = renderConfirm()

    const input = screen.getByLabelText('Escribí el email de la cuenta para confirmar')
    await userEvent.type(input, account.email ?? '')
    const button = screen.getByRole('button', { name: 'Borrar definitivamente' })
    expect(button).toBeEnabled()

    await userEvent.click(button)
    expect(onConfirm).toHaveBeenCalledTimes(1)
  })

  it('con el envío en curso queda ocupado y lo anuncia', () => {
    render(
      <DeleteAccountConfirm
        account={account}
        pending
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />,
    )

    const button = screen.getByRole('button', { name: 'Borrando…' })
    expect(button).toBeDisabled()
    expect(button).toHaveAttribute('aria-busy', 'true')
  })
})
