import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { PollingNote } from './PollingNote'

/**
 * El aviso de que el tablero va por latido.
 *
 * Lo que tiene que decir es **cada cuánto** se actualiza: «error» asustaría y no informaría, y un
 * tablero quieto sin explicación se lee como un partido detenido.
 */
describe('aviso de latido', () => {
  it('dice el intervalo real del latido', () => {
    render(<PollingNote seconds={15} />)
    expect(screen.getByText(/Sin tiempo real: se actualiza cada 15 s/)).toBeInTheDocument()
  })

  it('cambia el número con el intervalo', () => {
    render(<PollingNote seconds={30} />)
    expect(screen.getByText(/cada 30 s/)).toBeInTheDocument()
  })
})
