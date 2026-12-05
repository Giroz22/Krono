import { describe, expect, it } from 'vitest'
import { render } from '@testing-library/react'
import { BannerHeader } from '@/components/BannerHeader'
import { MEDIA_BUCKETS } from '@/lib/media'

/**
 * La cabecera nunca queda vacía: sin banner propio dibuja el de su identidad. La ruta se resuelve
 * con la base del build, así el mismo archivo sirve en local y bajo `/<repo>/` en Pages.
 */
describe('BannerHeader', () => {
  it.each([
    [MEDIA_BUCKETS.tournamentBanner, 'banners/tournament.svg'],
    [MEDIA_BUCKETS.teamBanner, 'banners/team.svg'],
    [MEDIA_BUCKETS.playerBanner, 'banners/player.svg'],
    [MEDIA_BUCKETS.profileBanner, 'banners/profile.svg'],
  ])('sin banner propio usa el de %s', (bucket, asset) => {
    const { container } = render(
      <BannerHeader bucket={bucket} path={null}>
        <h1>Contenido</h1>
      </BannerHeader>,
    )

    expect(container.querySelector('img')?.getAttribute('src')).toContain(asset)
  })
})
