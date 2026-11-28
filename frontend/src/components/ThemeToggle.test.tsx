import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ThemeToggle } from '@/components/ThemeToggle'
import { THEME_STORAGE_KEY } from '@/lib/theme'

describe('ThemeToggle', () => {
  beforeEach(() => {
    document.documentElement.dataset.theme = 'dark'
    localStorage.clear()
  })

  afterEach(() => {
    cleanup()
    delete document.documentElement.dataset.theme
  })

  it('arranca en noche cuando no hay preferencia guardada', () => {
    render(<ThemeToggle />)

    expect(screen.getByRole('button', { name: 'Noche' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Día' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('cambia la apariencia a día y la recuerda', async () => {
    render(<ThemeToggle />)

    await userEvent.click(screen.getByRole('button', { name: 'Día' }))

    expect(document.documentElement.dataset.theme).toBe('light')
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('light')
    expect(screen.getByRole('button', { name: 'Día' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('vuelve a noche desde el exterior', async () => {
    document.documentElement.dataset.theme = 'light'
    render(<ThemeToggle />)

    expect(screen.getByRole('button', { name: 'Día' })).toHaveAttribute('aria-pressed', 'true')

    await userEvent.click(screen.getByRole('button', { name: 'Noche' }))

    expect(document.documentElement.dataset.theme).toBe('dark')
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark')
  })

  it('es solo iconos: el nombre accesible vive en texto oculto', () => {
    render(<ThemeToggle />)

    for (const name of ['Noche', 'Día']) {
      const option = screen.getByRole('button', { name })
      expect(option.querySelector('span')).toHaveClass('sr-only')
      expect(option.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
    }
  })
})
