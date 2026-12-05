import type { CSSProperties } from 'react'
import { ArrowLeftRight } from 'lucide-react'

/**
 * Color de gorro del partido: un lado viste **blanco** y el otro **negro**.
 *
 * El color es del partido, no del equipo (`matches.white_side`): sigue a la casilla cuando un equipo
 * se mueve, y `home`/`away` siguen siendo los lados del marcador y del orden de lectura. Por eso la
 * interfaz lo dibuja junto al lado —un círculo antes del nombre— y nunca reordena nada ni lo escribe
 * con una frase: el círculo dice el color, el nombre accesible lo repite para quien no lo ve.
 *
 * El valor del color es literal, no un rol del tema: un gorro blanco sigue siendo blanco con la
 * apariencia de día. Los tokens `--cap-*` guardan el par relleno/borde de cada uno.
 */

/** Un lado del partido: el del marcador, no el del color. */
export type CapSide = 'home' | 'away'

/** El lado que viste gorros blancos. Sin dato —un cruce viejo— el local es el que los viste. */
export function whiteSideOf(value: CapSide | null | undefined): CapSide {
  return value === 'away' ? 'away' : 'home'
}

/** El otro lado: es lo que manda el control de intercambio. */
export function oppositeSide(side: CapSide): CapSide {
  return side === 'away' ? 'home' : 'away'
}

/** `true` si este lado es el de los gorros blancos; el otro viste negro. */
export function wearsWhiteCaps(side: CapSide, whiteSide: CapSide | null | undefined): boolean {
  return whiteSideOf(whiteSide) === side
}

/** El color del lado en palabras: es el nombre accesible del círculo. */
export function capColorLabel(side: CapSide, whiteSide: CapSide | null | undefined): string {
  return wearsWhiteCaps(side, whiteSide) ? 'Gorros blancos' : 'Gorros negros'
}

/**
 * Un círculo chico con el color del gorro de ese lado.
 *
 * No repite el color en texto visible: con el nombre del equipo al lado alcanza, y una etiqueta
 * «Blanco» por renglón convertiría una tabla de partidos en una lista de colores. `role="img"` con
 * `aria-label` hace que el lector de pantalla lo anuncie igual.
 *
 * Acepta un lado sin equipo («Por definir», una siembra): el color pertenece a la casilla, así que
 * el círculo se dibuja igual.
 */
export function CapColorSwatch({
  side,
  whiteSide,
  size = 10,
  className,
}: {
  side: CapSide
  whiteSide: CapSide | null | undefined
  /** Diámetro en píxeles. El mapa y las tablas usan 10; un título de pantalla, un poco más. */
  size?: number
  className?: string
}) {
  const white = wearsWhiteCaps(side, whiteSide)
  return (
    <span
      role="img"
      aria-label={capColorLabel(side, whiteSide)}
      className={className ? `cap-swatch ${className}` : 'cap-swatch'}
      data-cap={white ? 'white' : 'dark'}
      style={{ '--cap-size': `${size}px` } as CSSProperties}
    />
  )
}

/**
 * La frase que explica qué va a pasar al tocar el intercambio: quién queda de blanco y quién de
 * negro. Es el nombre accesible del control; el `title` corto —«Cambiar gorros»— queda para el
 * mouse, porque un `title` solo no se anuncia.
 */
export function capSwitchLabel(
  names: { home?: string | null; away?: string | null },
  whiteSide: CapSide | null | undefined,
): string {
  const white = whiteSideOf(whiteSide)
  const dark = oppositeSide(white)
  const nameOf = (side: CapSide) =>
    (side === 'home' ? names.home : names.away) || (side === 'home' ? 'Local' : 'Visitante')
  return `Cambiar gorros: ${nameOf(white)} pasa a negros y ${nameOf(dark)} a blancos`
}

/**
 * El control que invierte el color del partido. Solo aparece antes de que arranque o después de que
 * termine, y solo para quien administra el torneo: lo demás lo decide la base
 * (`set_match_white_side`).
 *
 * Es la misma acción compacta que el lápiz del nodo (`variant="compact"`) y la acción de icono de
 * 44 px fuera del mapa (`variant="action"`). `onPointerDown` se corta acá porque la cabecera del
 * cruce arrastra el nodo con ese mismo gesto.
 */
export function CapColorSwitch({
  label,
  onSwitch,
  variant = 'compact',
  className,
  busy = false,
}: {
  label: string
  onSwitch: () => void
  variant?: 'compact' | 'action'
  className?: string
  busy?: boolean
}) {
  const classes = [variant === 'action' ? 'icon-action' : 'cap-switch', className]
    .filter(Boolean)
    .join(' ')

  return (
    <button
      type="button"
      className={classes}
      aria-label={label}
      title="Cambiar gorros"
      disabled={busy}
      onPointerDown={(event) => event.stopPropagation()}
      onClick={onSwitch}
    >
      <ArrowLeftRight aria-hidden className="icon" size={variant === 'action' ? 16 : 12} />
    </button>
  )
}
