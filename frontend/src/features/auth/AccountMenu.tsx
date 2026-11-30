import { useEffect, useId, useRef, useState, type FocusEvent, type KeyboardEvent } from 'react'
import { Link } from '@tanstack/react-router'
import {
  ChevronDown,
  LayoutDashboard,
  LogOut,
  Settings,
  ShieldHalf,
  UserRound,
} from 'lucide-react'
import { Avatar } from '@/components/Avatar'
import { ThemeToggle } from '@/components/ThemeToggle'
import { usePlatformAdminFlag } from '@/features/platformAdmin/access'
import { signOutCurrentUser, type SessionUser } from './session'

/**
 * Entrada de cuenta: un solo control que abre lo de la persona.
 *
 * Qué muestra el menú depende de **dónde** vive:
 *
 * - En el **encabezado** (portada, acceso) navega: *Mi panel*, *Mi perfil* y *Administración*
 *   para la sesión administradora. Ahí no hay otra navegación de cuenta a la vista.
 * - En el **riel del área privada** (`scope="panel"`) no repite destinos —el riel ya tiene los
 *   suyos— y el menú queda para lo que es de la persona y de nadie más: la apariencia, *Ajustes*
 *   —configuración suya— y la salida.
 *   *Mi panel* y *Mi perfil* serían duplicados de *Mis torneos* y *Ajustes* a pocos px de
 *   distancia, y un destino repetido no es una comodidad: es una decisión que nadie tomó.
 *
 * No es `role="menu"`: es una lista de enlaces y un botón reales dentro de un `ul`, así el
 * teclado y el lector de pantalla usan sus reglas de siempre. Lo que sí se implementa completo
 * es el comportamiento esperado de un desplegable —`aria-expanded`, `aria-haspopup`, foco al
 * primer destino, Escape, clic afuera y vuelta al disparador— porque sin eso el control miente
 * sobre lo que hace.
 *
 * El encabezado no crece: el nombre se trunca y el completo vive acá adentro, con el email, que
 * es la respuesta a "¿con qué cuenta estoy?".
 */
export function AccountMenu({
  user,
  scope = 'site',
}: {
  user: SessionUser
  /** `panel`: el menú es de la persona —apariencia y salir—; el riel ya navega. */
  scope?: 'site' | 'panel'
}) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const menuId = `account-menu-${useId()}`
  const access = usePlatformAdminFlag(user.id)

  const name = user.displayName ?? user.email ?? 'Tu cuenta'

  function itemNodes(): HTMLElement[] {
    return Array.from(list.current?.querySelectorAll<HTMLElement>('a[href], button') ?? [])
  }

  function close(options: { toTrigger?: boolean } = {}) {
    setOpen(false)
    if (options.toTrigger) trigger.current?.focus()
  }

  useEffect(() => {
    if (!open) return

    // El foco entra en el primer destino: quien abrió con el teclado no vuelve a tabular a ciegas.
    const frame = requestAnimationFrame(() => itemNodes()[0]?.focus())

    function onPointerDown(event: PointerEvent) {
      if (root.current && !root.current.contains(event.target as Node)) setOpen(false)
    }

    // Escape cierra desde cualquier lugar: con el foco dentro del menú, o después de tabular hacia
    // el contenido, que es justo el momento en que quedaría abierto sin que nadie lo mire.
    function onKeyDown(event: globalThis.KeyboardEvent) {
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
   * Si el foco sale del componente —Tab hacia el contenido, o un clic en otra parte— el menú se
   * cierra. Un desplegable abierto sobre una pantalla que la persona ya dejó de mirar es ruido.
   */
  function handleBlur(event: FocusEvent<HTMLDivElement>) {
    if (!open) return
    const next = event.relatedTarget as Node | null
    if (next && root.current?.contains(next)) return
    close()
  }

  return (
    <div ref={root} className="account" onKeyDown={handleKeyDown} onBlur={handleBlur}>
      <button
        ref={trigger}
        type="button"
        className="account-trigger"
        aria-haspopup="true"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={`${name}, menú de cuenta`}
        onClick={() => (open ? close() : setOpen(true))}
      >
        <Avatar name={name} path={user.avatarPath} size={32} />
        <span className="account-trigger__name truncate" title={name}>
          {name}
        </span>
        <ChevronDown aria-hidden className="icon account-trigger__chevron" size={16} />
      </button>

      {open ? (
        <div id={menuId} className="account-menu">
          <div className="account-menu__head">
            <p className="account-menu__name">{name}</p>
            {user.email ? <p className="account-menu__email">{user.email}</p> : null}
          </div>

          <ul ref={list} className="account-menu__list">
            {scope === 'panel' ? (
              <>
                <li className="account-menu__row">
                  <span className="account-menu__label">Apariencia</span>
                  <ThemeToggle />
                </li>
                <li>
                  <Link to="/panel/ajustes" className="account-menu__item" onClick={() => close()}>
                    <Settings aria-hidden className="icon" size={16} />
                    Ajustes
                  </Link>
                </li>
              </>
            ) : (
              <>
                <li>
                  <Link to="/panel" className="account-menu__item" onClick={() => close()}>
                    <LayoutDashboard aria-hidden className="icon" size={16} />
                    Mi panel
                  </Link>
                </li>
                <li>
                  <Link to="/panel/ajustes" className="account-menu__item" onClick={() => close()}>
                    <UserRound aria-hidden className="icon" size={16} />
                    Mi perfil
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
            )}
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
          </ul>
        </div>
      ) : null}
    </div>
  )
}
