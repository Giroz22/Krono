import { useEffect, useId, useRef, useState, type FocusEvent, type KeyboardEvent } from 'react'
import { Link } from '@tanstack/react-router'
import {
  ChevronDown,
  LogIn,
  LogOut,
  Settings,
  ShieldHalf,
  Trophy,
  UserPlus,
  UserRound,
} from 'lucide-react'
import { Avatar } from '@/components/Avatar'
import { ThemeToggle } from '@/components/ThemeToggle'
import { usePlatformAdminFlag } from '@/features/platformAdmin/access'
import { signOutCurrentUser, type SessionUser } from './session'

/**
 * La entrada de cuenta: un solo control que abre lo de la persona, con o sin sesión.
 *
 * El contenido depende del **estado** y del **lugar**:
 *
 * - **Con sesión, en el área privada** (`scope="panel"`): la apariencia, *Ajustes* y la salida.
 *   Los destinos de trabajo ya están en el riel, a pocos píxeles: repetirlos no es una comodidad,
 *   es una decisión que nadie tomó.
 * - **Con sesión, en el encabezado** (`scope="site"`): lo mismo más los destinos que ahí no
 *   existen —*Torneos*, *Administración* si la sesión es administradora—, porque la portada no
 *   tiene riel y sin ellos no habría puerta al panel.
 * - **Sin sesión**: la misma pieza, con el bloque de identidad vacío, la apariencia y las dos
 *   puertas —*Entrar* y *Crear cuenta*—. Un visitante ve el mismo control que una persona con
 *   cuenta, y la apariencia deja de ser un control suelto en el encabezado.
 *
 * No es `role="menu"`: es una lista de enlaces y botones reales dentro de un `ul`, así el teclado
 * y el lector de pantalla usan sus reglas de siempre. Lo que sí se implementa completo es el
 * comportamiento esperado de un desplegable —`aria-expanded`, `aria-haspopup`, foco al primer
 * elemento, Escape, clic afuera y vuelta al disparador— porque sin eso el control miente sobre lo
 * que hace.
 *
 * El disparador no crece: el nombre se trunca y el completo vive acá adentro, con el email, que
 * es la respuesta a "¿con qué cuenta estoy?".
 */
export function AccountMenu({
  user,
  scope = 'site',
}: {
  user?: SessionUser | null
  /** `panel`: el riel ya navega, así que el menú no repite destinos de trabajo. */
  scope?: 'site' | 'panel'
}) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const list = useRef<HTMLUListElement>(null)
  /**
   * Con qué se abrió y con qué se está navegando. El teclado pierde el foco al salir del menú, y
   * eso lo cierra; un toque no pierde nada, así que no puede cerrarlo (ver `handleBlur`).
   */
  const openedByKeyboard = useRef(false)
  const lastInput = useRef<'keyboard' | 'pointer'>('pointer')
  const menuId = `account-menu-${useId()}`
  const signedIn = Boolean(user)
  const access = usePlatformAdminFlag(signedIn ? user!.id : null)

  const name = user?.displayName ?? user?.email ?? 'Tu cuenta'

  function itemNodes(): HTMLElement[] {
    return Array.from(list.current?.querySelectorAll<HTMLElement>('a[href], button') ?? [])
  }

  function close(options: { toTrigger?: boolean } = {}) {
    setOpen(false)
    if (options.toTrigger) trigger.current?.focus()
  }

  useEffect(() => {
    if (!open) return

    // El foco entra en el primer elemento **solo si se abrió con el teclado**: quien llegó con Enter
    // no vuelve a tabular a ciegas. Con un toque no se mueve. En iOS, Safari no le da el foco al
    // `<button>` que se toca, así que el foco puesto adentro es justo el que se pierde al tocar un
    // ítem, y perderlo cerraba el menú antes de que se despachara el `click`.
    const frame = openedByKeyboard.current ? requestAnimationFrame(() => itemNodes()[0]?.focus()) : 0

    function onPointerDown(event: PointerEvent) {
      lastInput.current = 'pointer'
      if (root.current && !root.current.contains(event.target as Node)) setOpen(false)
    }

    // Escape cierra desde cualquier lugar: con el foco dentro del menú, o después de tabular hacia
    // el contenido, que es justo el momento en que quedaría abierto sin que nadie lo mire.
    function onKeyDown(event: globalThis.KeyboardEvent) {
      lastInput.current = 'keyboard'
      if (event.key !== 'Escape') return
      event.stopPropagation()
      close({ toTrigger: true })
    }

    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      cancelAnimationFrame(frame)
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
    // `close` solo cambia el estado de apertura: no necesita volver a suscribirse.
  }, [open])

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (!open) return

    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return

    const nodes = itemNodes()
    if (nodes.length === 0) return

    event.preventDefault()
    const index = nodes.indexOf(document.activeElement as HTMLElement)

    let next = 0
    if (event.key === 'End') next = nodes.length - 1
    else if (event.key === 'ArrowUp') next = index <= 0 ? nodes.length - 1 : index - 1
    else next = index === -1 || index === nodes.length - 1 ? 0 : index + 1

    nodes[next]?.focus()
  }

  /**
   * Si el foco sale del componente **con el teclado** —Tab hacia el contenido— el menú se cierra: un
   * desplegable abierto sobre una pantalla que la persona ya dejó de mirar es ruido.
   *
   * Un toque no cierra por acá, y esa es la corrección: Safari en iOS no le da el foco al elemento
   * que se toca, así que al tocar *Salir* el foco se iba a `body`, este handler desmontaba el menú y
   * el `click` nunca encontraba el botón —el primer toque no hacía nada—. Con un toque ahora cierra
   * el `pointerdown` de afuera, el disparador o el propio ítem, que son los que saben qué hacer.
   */
  function handleBlur(event: FocusEvent<HTMLDivElement>) {
    if (!open || lastInput.current !== 'keyboard') return
    const next = event.relatedTarget as Node | null
    if (next && root.current?.contains(next)) return
    close()
  }

  return (
    <div ref={root} className="account" onKeyDown={handleKeyDown} onBlur={handleBlur}>
      <button
        ref={trigger}
        type="button"
        className={signedIn ? 'account-trigger' : 'account-trigger account-trigger--guest'}
        aria-haspopup="true"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={signedIn ? `${name}, menú de cuenta` : 'Tu cuenta, menú de acceso'}
        onClick={(event) => {
          // `detail === 0` es una activación por teclado: Enter o Espacio, sin puntero.
          openedByKeyboard.current = event.detail === 0
          lastInput.current = event.detail === 0 ? 'keyboard' : 'pointer'
          if (open) close()
          else setOpen(true)
        }}
      >
        {signedIn ? (
          <Avatar name={name} path={user!.avatarPath} size={32} />
        ) : (
          <UserRound aria-hidden className="icon account-trigger__guest" size={16} />
        )}
        <span className="account-trigger__name truncate" title={signedIn ? name : undefined}>
          {signedIn ? name : 'Tu cuenta'}
        </span>
        <ChevronDown aria-hidden className="icon account-trigger__chevron" size={16} />
      </button>

      {open ? (
        <div id={menuId} className="account-menu">
          <div className="account-menu__head">
            {signedIn ? (
              <>
                <p className="account-menu__name">{name}</p>
                {user?.email ? <p className="account-menu__email">{user.email}</p> : null}
              </>
            ) : (
              <>
                <p className="account-menu__name">Sin sesión</p>
                <p className="account-menu__email">Entrá o creá una cuenta para organizar torneos.</p>
              </>
            )}
          </div>

          <ul ref={list} className="account-menu__list">
            <li className="account-menu__row">
              <span className="account-menu__label">Apariencia</span>
              <ThemeToggle />
            </li>

            {signedIn ? (
              <>
                {scope === 'site' ? (
                  <>
                    <li>
                      <Link to="/panel" className="account-menu__item" onClick={() => close()}>
                        <Trophy aria-hidden className="icon" size={16} />
                        Torneos
                      </Link>
                    </li>
                    {access.isAdmin ? (
                      <li>
                        <Link to="/admin" className="account-menu__item" onClick={() => close()}>
                          <ShieldHalf aria-hidden className="icon" size={16} />
                          Administración
                        </Link>
                      </li>
                    ) : null}
                  </>
                ) : null}
                {/* *Ajustes* va **al final de los destinos**, no primero: es configuración de la
                    cuenta, y arriba de la lista competía con los destinos de trabajo como si
                    fuera uno más. La salida sigue siendo la última pieza, detrás de su regla. */}
                <li>
                  <Link to="/panel/ajustes" className="account-menu__item" onClick={() => close()}>
                    <Settings aria-hidden className="icon" size={16} />
                    Ajustes
                  </Link>
                </li>
                <li className="account-menu__sep">
                  <button
                    type="button"
                    className="account-menu__item"
                    onClick={() => {
                      close()
                      void signOutCurrentUser()
                    }}
                  >
                    <LogOut aria-hidden className="icon" size={16} />
                    Salir
                  </button>
                </li>
              </>
            ) : (
              <>
                <li className="account-menu__sep">
                  <Link to="/login" className="account-menu__item" onClick={() => close()}>
                    <LogIn aria-hidden className="icon" size={16} />
                    Entrar
                  </Link>
                </li>
                <li>
                  <Link to="/register" className="account-menu__item" onClick={() => close()}>
                    <UserPlus aria-hidden className="icon" size={16} />
                    Crear cuenta
                  </Link>
                </li>
              </>
            )}
          </ul>
        </div>
      ) : null}
    </div>
  )
}
