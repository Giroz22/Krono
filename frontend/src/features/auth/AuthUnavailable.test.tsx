import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { AuthUnavailable } from '@/features/auth/AuthUnavailable'

describe('AuthUnavailable', () => {
  it('explica que falta configuración en vez de mostrar un formulario roto', () => {
    render(<AuthUnavailable />)

    expect(
      screen.getByText('Este entorno todavía no está conectado a Supabase.'),
    ).toBeInTheDocument()
    expect(screen.getByText(/Faltan la URL y la clave pública en el build/)).toBeInTheDocument()
    // No hay formulario que prometa algo que no puede cumplir.
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })
})
