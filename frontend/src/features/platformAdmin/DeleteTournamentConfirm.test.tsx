import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { DeleteTournamentConfirm } from '@/features/platformAdmin/AdminTournaments'
import type { AdminTournament } from '@/features/platformAdmin/data'

/**
 * Eliminar un torneo se lleva equipos, plantel, fixture y resultados sin vuelta atrás: el botón solo
 * se habilita cuando el nombre escrito coincide con el del torneo objetivo, con el mismo criterio
 * que el email en el borrado de una cuenta (sin espacios de más, sin distinguir mayúsculas).
 */

const tournament: AdminTournament = {
  id: 'tournament-1',
  slug: 'copa-primavera-2027',
  name: 'Copa Primavera 2027',
  category: 'mixed',
  status: 'published',
  is_public: true,
  starts_on: '2027-03-14',
  ends_on: '2027-03-15',
  venue: 'Pileta del Club Náutico',
}

function renderConfirm(onConfirm = vi.fn()) {
  render(
    <DeleteTournamentConfirm
      tournament={tournament}
      pending={false}
      onConfirm={onConfirm}
      onCancel={vi.fn()}
    />,
  )
  return onConfirm
}

describe('DeleteTournamentConfirm', () => {
  afterEach(cleanup)

  it('no habilita el borrado sin escribir el nombre y dice qué se lleva', () => {
    renderConfirm()

    expect(screen.getByRole('button', { name: 'Eliminar definitivamente' })).toBeDisabled()
    expect(screen.getByText(/no se puede deshacer/i)).toBeInTheDocument()
    // Lo que se lleva, en una frase: no un párrafo de advertencia.
    expect(screen.getByText(/equipos, plantel, fixture y resultados/i)).toBeInTheDocument()
    expect(screen.getByLabelText('Escribí el nombre del torneo para confirmar')).toHaveValue('')
  })

  it('sigue deshabilitado con un nombre que no coincide', async () => {
    renderConfirm()

    const input = screen.getByLabelText('Escribí el nombre del torneo para confirmar')
    await userEvent.type(input, 'Copa Primavera')

    expect(screen.getByRole('button', { name: 'Eliminar definitivamente' })).toBeDisabled()
    expect(screen.getByText(/el nombre no coincide todavía/i)).toBeInTheDocument()

    await userEvent.type(input, ' 2027')

    expect(screen.getByRole('button', { name: 'Eliminar definitivamente' })).toBeEnabled()
  })

  it('se habilita con el nombre exacto, sin distinguir mayúsculas ni espacios de más', async () => {
    renderConfirm()

    await userEvent.type(
      screen.getByLabelText('Escribí el nombre del torneo para confirmar'),
      `  ${tournament.name.toLowerCase()}  `,
    )

    expect(screen.getByRole('button', { name: 'Eliminar definitivamente' })).toBeEnabled()
  })

  it('confirma una sola vez y nombra el torneo en el grupo accesible', async () => {
    const onConfirm = renderConfirm()

    expect(
      screen.getByRole('group', { name: 'Confirmar el borrado del torneo Copa Primavera 2027' }),
    ).toBeInTheDocument()

    await userEvent.type(
      screen.getByLabelText('Escribí el nombre del torneo para confirmar'),
      tournament.name,
    )
    await userEvent.click(screen.getByRole('button', { name: 'Eliminar definitivamente' }))

    expect(onConfirm).toHaveBeenCalledTimes(1)
  })

  it('con el envío en curso queda ocupado, bloquea el campo y lo anuncia', () => {
    render(
      <DeleteTournamentConfirm
        tournament={tournament}
        pending
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />,
    )

    const button = screen.getByRole('button', { name: 'Eliminando…' })
    expect(button).toBeDisabled()
    expect(button).toHaveAttribute('aria-busy', 'true')
    expect(screen.getByLabelText('Escribí el nombre del torneo para confirmar')).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Cancelar' })).toBeDisabled()
  })
})
