import { useEffect, useId, useRef, useState, type FocusEvent, type KeyboardEvent } from 'react'
import { Link, useRouterState } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { ChevronDown, Trophy } from 'lucide-react'
import { isSupabaseConfigured } from '@/lib/supabase'
import { categoryLabel, dateRangeLabel } from '@/lib/labels'
import { publicTournamentsQuery } from './publicTournaments'

/**
 * Navegación del sitio público: la lista de torneos publicados, entre la marca y la cuenta.
 *
 * Es la única forma de **elegir torneo** sin volver a la portada: el disparador dice *Torneos* y
 * abre la lista completa, con la ficha de cada uno a un clic. El torneo que se está mirando se
 * marca con el punto neón y `aria-current="page"`; no hay un destino «todos los torneos» aparte,
 * porque la portada ya los muestra y duplicarlo sería dos piezas para la misma función.
 *
 * Sigue el mismo comportamiento que la entrada de cuenta —`aria-haspopup`, `aria-expanded`, foco
 * al primer destino, Escape, clic afuera y vuelta al disparador— y tampoco es `role="menu"`: es
 * una lista de enlaces reales. La RLS decide qué aparece; acá no se filtra nada más.
 */
export function PublicTournamentsMenu() {
  const configured = isSupabaseConfigured
  const query = useQuery({ ...publicTournamentsQuery, enabled: configured })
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
  const menuId = `tournament-menu-${useId()}`
  const currentSlug = useCurrentTournamentSlug()

  const tournaments = query.data ?? []

  function items(): HTMLElement[] {
    return Array.from(list.current?.querySelectorAll<HTMLElement>('a[href]') ?? [])
  }

  function close(options: { toTrigger?: boolean } = {}) {
    setOpen(false)
    if (options.toTrigger) trigger.current?.focus()
  }

  useEffect(() => {
    if (!open) return

    // El foco entra en el primer destino **solo si se abrió con el teclado**. Con un toque no se
    // mueve: en iOS el foco puesto adentro es el que se pierde al tocar un enlace, y perderlo
    // cerraba la lista antes de que se despachara el `click` (ver `handleBlur`).
    const frame = openedByKeyboard.current ? requestAnimationFrame(() => items()[0]?.focus()) : 0

    function onPointerDown(event: PointerEvent) {
      lastInput.current = 'pointer'
      if (root.current && !root.current.contains(event.target as Node)) setOpen(false)
    }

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
    // `close` solo cambia el estado de apertura: no hace falta volver a suscribirse.
  }, [open])

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (!open) return
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return

    const nodes = items()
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
   * El menú se cierra cuando el foco sale **con el teclado**.
   *
   * Un toque no cierra por acá: Safari en iOS no le da el foco al elemento que se toca, así que al
   * tocar un torneo el foco se iba a `body` y este handler desmontaba la lista antes del `click`.
   * Con un toque cierra el `pointerdown` de afuera, el disparador o el propio enlace.
   */
  function handleBlur(event: FocusEvent<HTMLDivElement>) {
    if (!open || lastInput.current !== 'keyboard') return
    const next = event.relatedTarget as Node | null
    if (next && root.current?.contains(next)) return
    close()
  }

  return (
    <div ref={root} className="site-nav" onKeyDown={handleKeyDown} onBlur={handleBlur}>
      <button
        ref={trigger}
        type="button"
        className="site-nav__trigger"
        aria-haspopup="true"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={(event) => {
          // `detail === 0` es una activación por teclado: Enter o Espacio, sin puntero.
          openedByKeyboard.current = event.detail === 0
          lastInput.current = event.detail === 0 ? 'keyboard' : 'pointer'
          if (open) close()
          else setOpen(true)
        }}
      >
        <Trophy aria-hidden className="icon" size={16} />
        <span className="site-nav__label">Torneos</span>
        <ChevronDown aria-hidden className="icon site-nav__chevron" size={16} />
      </button>

      {open ? (
        <div id={menuId} className="site-nav__menu">
          <p className="site-nav__head">
            Torneos publicados
            {configured && query.isSuccess ? <span className="text-gold">{tournaments.length}</span> : null}
          </p>

          {!configured ? (
            <p className="site-nav__empty">Este sitio todavía no está conectado a su base de datos.</p>
          ) : query.isPending ? (
            <p className="site-nav__empty" role="status">
              Cargando torneos…
            </p>
          ) : query.isError ? (
            <p className="site-nav__empty">
              No pudimos cargar los torneos.{' '}
              <button type="button" className="link-quiet text-action" onClick={() => void query.refetch()}>
                Reintentar
              </button>
            </p>
          ) : tournaments.length === 0 ? (
            <p className="site-nav__empty">Todavía no hay torneos publicados.</p>
          ) : (
            <ul ref={list} className="site-nav__list">
              {tournaments.map((tournament) => {
                const current = tournament.slug === currentSlug
                return (
                  <li key={tournament.id}>
                    <Link
                      to="/torneos/$slug"
                      params={{ slug: tournament.slug }}
                      className="site-nav__item"
                      aria-current={current ? 'page' : undefined}
                      onClick={() => close()}
                    >
                      <span className="site-nav__item-main">
                        <span className="site-nav__name truncate">{tournament.name}</span>
                        <span className="site-nav__meta">
                          {categoryLabel(tournament.category)} ·{' '}
                          {dateRangeLabel(tournament.starts_on, tournament.ends_on)}
                        </span>
                      </span>
                      <span aria-hidden className="site-nav__dot" />
                    </Link>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  )
}

/** El slug del torneo que se está mirando, si la ruta es la de un torneo público. */
function useCurrentTournamentSlug(): string | null {
  const pathname = useRouterState({ select: (state) => state.location.pathname })
  const match = /^\/torneos\/([^/]+)/.exec(pathname)
  return match?.[1] ? decodeURIComponent(match[1]) : null
}
