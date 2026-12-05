import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ListFilters } from '@/components/ListFilters'

/**
 * La barra de búsqueda y filtros: es un control, no un filtro.
 *
 * Avisa lo que la persona escribe y lo que elige en cada filtro, y deja limpia la búsqueda con un
 * botón que tiene nombre. El resumen «x de y» se anuncia para quien no ve la tabla achicarse.
 */
describe('barra de búsqueda y filtros', () => {
  afterEach(cleanup)

  function setup(overrides: Partial<Parameters<typeof ListFilters>[0]> = {}) {
    const onSearch = vi.fn()
    const onTeam = vi.fn()
    render(
      <ListFilters
        search=""
        onSearch={onSearch}
        label="Buscar deportista"
        results={3}
        total={24}
        filters={[
          {
            label: 'Equipo',
            value: '',
            emptyLabel: 'Todos los equipos',
            options: [
              { value: 't1', label: 'Focas' },
              { value: 't2', label: 'Orcas' },
            ],
            onChange: onTeam,
          },
        ]}
        {...overrides}
      />,
    )
    return { onSearch, onTeam }
  }

  it('el campo se llama como el marcador y avisa lo que se escribe', async () => {
    const { onSearch } = setup()
    const field = screen.getByRole('searchbox', { name: 'Buscar deportista' })
    expect(field).toHaveAttribute('placeholder', 'Buscar deportista…')

    await userEvent.type(field, 'ana')
    expect(onSearch).toHaveBeenCalled()
    expect(onSearch).toHaveBeenLastCalledWith('a')
  })

  it('el filtro se elige por la opción que no filtra y avisa el valor elegido', async () => {
    const { onTeam } = setup()
    const select = screen.getByRole('combobox', { name: 'Equipo' })
    expect(select).toHaveValue('')

    await userEvent.selectOptions(select, 'Focas')
    expect(onTeam).toHaveBeenCalledWith('t1')
  })

  it('la búsqueda se limpia con un botón con nombre', async () => {
    const { onSearch } = setup({ search: 'ana' })

    const clear = screen.getByRole('button', { name: 'Limpiar la búsqueda' })
    await userEvent.click(clear)
    expect(onSearch).toHaveBeenCalledWith('')
  })

  it('sin búsqueda no hay botón de limpiar', () => {
    setup({ search: '' })
    expect(screen.queryByRole('button', { name: 'Limpiar la búsqueda' })).toBeNull()
  })

  it('anuncia cuántas filas quedan de cuántas', () => {
    setup({ results: 3, total: 24 })
    expect(screen.getByRole('status')).toHaveTextContent('3 de 24')
  })
})
