import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { TournamentList } from '@/features/tournaments/TournamentList'
import type { PublicTournament } from '@/lib/labels'

const sample: PublicTournament = {
  id: '11111111-1111-1111-1111-111111111111',
  slug: 'copa-test',
  name: 'Copa de Prueba',
  category: 'mixed',
  status: 'published',
  starts_on: '2026-03-14',
  ends_on: '2026-03-15',
  venue: 'Pileta Municipal',
}

describe('TournamentList', () => {
  it('muestra el estado vacío cuando no hay torneos publicados', () => {
    render(<TournamentList state={{ kind: 'ready', tournaments: [] }} />)

    expect(screen.getByText('Todavía no hay torneos publicados.')).toBeInTheDocument()
  })

  it('lista los torneos con su categoría, fechas y sede', () => {
    render(<TournamentList state={{ kind: 'ready', tournaments: [sample] }} />)

    expect(screen.getByRole('heading', { name: 'Copa de Prueba' })).toBeInTheDocument()
    expect(screen.getByText('Mixto')).toBeInTheDocument()
    expect(screen.getByText(/Pileta Municipal/)).toBeInTheDocument()
  })

  it('avisa cuando el build no tiene credenciales de Supabase', () => {
    render(<TournamentList state={{ kind: 'unconfigured' }} />)

    expect(
      screen.getByText('Este sitio todavía no está conectado a su base de datos.'),
    ).toBeInTheDocument()
  })

  it('permite reintentar cuando falla la consulta', async () => {
    const onRetry = vi.fn()
    render(<TournamentList state={{ kind: 'error', onRetry }} />)

    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(onRetry).toHaveBeenCalledOnce()
  })
})
