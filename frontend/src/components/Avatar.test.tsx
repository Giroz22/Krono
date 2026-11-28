import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { Avatar } from '@/components/Avatar'
import { createFakeSupabase } from '@/test/fakeSupabase'
import { avatarInitials } from '@/lib/avatar'

vi.mock('@/lib/supabase', () => ({
  isSupabaseConfigured: true,
  getSupabase: () => createFakeSupabase(),
}))

describe('Avatar', () => {
  afterEach(() => {
    cleanup()
  })

  it('sin foto muestra las iniciales del nombre visible', () => {
    render(<Avatar name="Ana Gómez" />)

    const avatar = screen.getByText('AG')
    expect(avatar).toBeInTheDocument()
    // Las iniciales son el estado visual del hueco que deja la foto: no se anuncian dos veces.
    expect(avatar.closest('[aria-hidden="true"]')).not.toBeNull()
    expect(screen.queryByRole('img')).not.toBeInTheDocument()
  })

  it('con una palabra usa una sola inicial', () => {
    expect(avatarInitials('Ana')).toBe('A')
    expect(avatarInitials('  ana   gómez ')).toBe('AG')
    expect(avatarInitials(null)).toBe('?')
  })

  it('con foto arma la URL pública desde la ruta guardada', () => {
    render(<Avatar name="Ana Gómez" path="user-ana/foto.png" alt="Foto de perfil de Ana Gómez" />)

    const image = screen.getByRole('img', { name: 'Foto de perfil de Ana Gómez' })
    const img = image.querySelector('img')
    expect(img).toHaveAttribute(
      'src',
      'https://fake.supabase.co/storage/v1/object/public/avatars/user-ana/foto.png',
    )
    expect(img).toHaveAttribute('alt', '')
  })

  it('si la imagen no carga cae a las iniciales', () => {
    render(<Avatar name="Ana Gómez" path="user-ana/rota.png" />)

    const img = document.querySelector('img')!
    fireEvent.error(img)

    expect(screen.getByText('AG')).toBeInTheDocument()
    expect(document.querySelector('img')).toBeNull()
  })

  it('respeta los dos tamaños del sistema', () => {
    const { rerender } = render(<Avatar name="Ana" />)
    expect(document.querySelector('[data-avatar-size="32"]')).not.toBeNull()

    rerender(<Avatar name="Ana" size={96} />)
    expect(document.querySelector('[data-avatar-size="96"]')).not.toBeNull()
  })
})
