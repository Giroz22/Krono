import { describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { TournamentList } from '@/features/tournaments/TournamentList'
import { renderRoute } from '@/test/renderRoute'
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
  it('muestra el estado vacío cuando no hay torneos publicados', async () => {
    renderRoute({ home: <TournamentList state={{ kind: 'ready', tournaments: [] }} /> }, '/')

    expect(await screen.findByText('Todavía no hay torneos publicados.')).toBeInTheDocument()
  })

  it('lista los torneos con su categoría, fechas y sede', async () => {
    renderRoute({ home: <TournamentList state={{ kind: 'ready', tournaments: [sample] }} /> }, '/')

    expect(await screen.findByRole('heading', { name: 'Copa de Prueba' })).toBeInTheDocument()
    expect(screen.getByText('Mixto')).toBeInTheDocument()
    expect(screen.getByText(/Pileta Municipal/)).toBeInTheDocument()
  })

  it('cada tarjeta lleva a la ficha pública del torneo', async () => {
    renderRoute({ home: <TournamentList state={{ kind: 'ready', tournaments: [sample] }} /> }, '/')

    const link = await screen.findByRole('link', { name: /Copa de Prueba/ })
    expect(link).toHaveAttribute('href', '/torneos/copa-test')
  })

  it('avisa cuando el build no tiene credenciales de Supabase', async () => {
    renderRoute({ home: <TournamentList state={{ kind: 'unconfigured' }} /> }, '/')

    expect(
      await screen.findByText('Este sitio todavía no está conectado a su base de datos.'),
    ).toBeInTheDocument()
  })

  it('permite reintentar cuando falla la consulta', async () => {
    const onRetry = vi.fn()
    renderRoute({ home: <TournamentList state={{ kind: 'error', onRetry }} /> }, '/')

    await userEvent.click(await screen.findByRole('button', { name: 'Reintentar' }))
    expect(onRetry).toHaveBeenCalledOnce()
  })
})
