import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Clock3, GripVertical, MapPin, Maximize2, Minimize2, Pencil, Plus } from 'lucide-react'
import { lockScroll } from '@/lib/scrollLock'
import type { Database } from '@/lib/database.types'
import { scheduleClockLabel } from '@/lib/labels'
import { ActionFeedback, useFeedback } from '@/components/ActionFeedback'
import { CustomMatchDialog } from './CustomMatchDialog'
import {
  matchesQuery,
  saveMatchPositions,
  swapMatchTeams,
  type Match,
  type MatchSide,
} from './fixture'
import { teamsQuery } from './teams'
import { tournamentCourtsQuery } from './schedule'

const NODE_W = 232
const NODE_H = 96
// El cruce personalizado es la misma caja con una fila más —cancha y hora—, y no tiene flechas que
// entren ni salgan: su alto propio no toca la geometría del playoff.
const NODE_CUSTOM_H = 118
const CARD_W = 300
// Geometría del nodo, igual a la del CSS: cabecera de 26 px y dos casillas que se reparten el
// resto. Las flechas terminan en el centro de la casilla, no en el borde del nodo.
const NODE_HEAD_H = 26
const NODE_SLOT_H = (NODE_H - NODE_HEAD_H) / 2

/* Un tono por pieza del cuadro: la tarjeta o el nodo que emite el flujo, y sus flechas con el
   mismo color. Con cuatro alcanza para leer de dónde viene cada línea sin inventar croma. */
const TONES = [
  'var(--accent-line)',
  'var(--accent-focus)',
  'var(--detail)',
  'var(--detail-alt)',
  'var(--accent-soft)',
] as const

/** Centro vertical de una casilla, relativo al borde superior del nodo. */
function slotCenter(side: Side): number {
  return NODE_HEAD_H + (side === 'away' ? NODE_SLOT_H : 0) + NODE_SLOT_H / 2
}

type Side = MatchSide
type Point = { x: number; y: number }

/**
 * Mapa del torneo: el espacio físico donde se arma y se lee el fixture.
 *
 * Los grupos no son una nube de partidos sueltos: son una **tarjeta por grupo con su lista de
 * cruces**, y de esa tarjeta salen las flechas hacia los cruces del playoff que consumen sus
 * clasificados. Así el cuadro se lee de izquierda a derecha —grupos, después playoff— sin un
 * ovillo de líneas.
 *
 * Un torneo **personalizado** no tiene algoritmo que dibuje el cuadro: los cruces son nodos
 * sueltos —sin flechas— que se agregan, se editan y se borran desde el mismo lienzo. Es el único
 * formato donde el mapa es también el editor del cuadro.
 *
 * El lienzo no tiene barras de scroll: se **arrastra con el mouse o el dedo** y la vista se mueve
 * con una traslación. En la esquina superior derecha se puede **expandir a pantalla completa**
 * para trabajar cómodo.
 *
 * Quien administra el torneo puede mover los nodos del playoff y cambiar equipos de partido. Las
 * tarjetas de grupo quedan fijas a la izquierda: son la entrada del cuadro, no una pieza que se
 * acomoda.
 */
export function TournamentFixture({
  tournamentId,
  canManage,
  format,
}: {
  tournamentId: string
  canManage: boolean
  /** El formato del torneo: solo el personalizado se arma a mano desde acá. */
  format: Database['public']['Enums']['tournament_format']
}) {
  const queryClient = useQueryClient()
  const matches = useQuery(matchesQuery(tournamentId))
  const teams = useQuery(teamsQuery(tournamentId))
  const customizable = format === 'custom'
  // Las canchas se leen cuando el cuadro se arma a mano: cada nodo dice dónde se juega su cruce y
  // el editor solo ofrece las activas. La RLS decide qué canchas existen para quien mira.
  const courts = useQuery({ ...tournamentCourtsQuery(tournamentId), enabled: customizable })
  const notice = useFeedback()

  const boardRef = useRef<HTMLDivElement>(null)
  const [offset, setOffset] = useState<Point>({ x: 0, y: 0 })
  // El desplazamiento se lee desde un ref dentro del arrastre: si dependiera del estado, cada
  // movimiento volvería a montar los listeners y el gesto se cortaría en el primer píxel.
  const offsetRef = useRef<Point>({ x: 0, y: 0 })
  const [expanded, setExpanded] = useState(false)
  const [positions, setPositions] = useState<Record<string, Point>>({})
  const [picked, setPicked] = useState<{ match: string; side: Side } | null>(null)
  const [ghost, setGhost] = useState<{ x: number; y: number; text: string } | null>(null)
  // `null` cerrado; `{ match: null }` es alta y `{ match }` es edición del cruce.
  const [editing, setEditing] = useState<{ match: Match | null } | null>(null)

  const list = matches.data ?? []
  const names = useMemo(
    () => new Map((teams.data ?? []).map((team) => [team.id, team.name])),
    [teams.data],
  )
  const byId = useMemo(() => new Map(list.map((match) => [match.id, match])), [list])
  const courtNames = useMemo(
    () => new Map((courts.data ?? []).map((court) => [court.id, court.name])),
    [courts.data],
  )

  const swap = useMutation({
    mutationFn: (input: { from: Match; fromSide: Side; to: Match; toSide: Side }) =>
      swapMatchTeams(input.from.id, input.fromSide, input.to.id, input.toSide),
    onSuccess: () => {
      setPicked(null)
      void queryClient.invalidateQueries({ queryKey: matchesQuery(tournamentId).queryKey })
      notice.announce({ tone: 'success', message: 'Cruce actualizado.' })
    },
    onError: (failure) => {
      setPicked(null)
      notice.announce({ tone: 'error', message: swapErrorMessage(failure) })
    },
  })

  const savePositions = useMutation({
    mutationFn: (batch: { id: string; x: number; y: number }[]) =>
      saveMatchPositions(tournamentId, batch),
    onError: () =>
      notice.announce({ tone: 'error', message: 'No pudimos guardar el recorrido del mapa.' }),
  })

  const position = useCallback(
    (match: Match): Point => positions[match.id] ?? { x: match.position_x, y: match.position_y },
    [positions],
  )

  // Pantalla completa: el mismo lienzo, con todo el alto disponible y el fondo bloqueado. El
  // bloqueo se comparte con la ventana y el riel (`lib/scrollLock`): escribir `body.style.overflow`
  // desde acá dejaba la página sin scroll cuando dos bloqueos se solapaban.
  useEffect(() => {
    if (!expanded) return
    const releaseScroll = lockScroll()
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setExpanded(false)
    }
    document.addEventListener('keydown', onKeyDown)
    return () => {
      releaseScroll()
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [expanded])

  // --- Recorrer el lienzo (sin barras de scroll) ---------------------------
  // Los listeners se montan una vez por lienzo: el arrastre no depende del estado de React.
  useEffect(() => {
    const board = boardRef.current
    if (!board) return

    let panning = false
    let startX = 0
    let startY = 0
    let originX = 0
    let originY = 0

    function onPointerDown(event: PointerEvent) {
      // Arrastrar el fondo mueve la vista; empezar sobre una caja, un equipo o un control no.
      const target = event.target instanceof Element ? event.target : null
      if (target?.closest('.node, .stage, button, [data-slot-match]')) return
      panning = true
      startX = event.clientX
      startY = event.clientY
      originX = offsetRef.current.x
      originY = offsetRef.current.y
      board!.dataset.panning = 'true'
      try {
        board!.setPointerCapture(event.pointerId)
      } catch {
        /* sin captura el arrastre sigue dentro del lienzo */
      }
    }

    function onPointerMove(event: PointerEvent) {
      if (!panning) return
      const next = {
        x: originX + (event.clientX - startX),
        y: originY + (event.clientY - startY),
      }
      offsetRef.current = next
      setOffset(next)
    }

    function onPointerUp(event: PointerEvent) {
      if (!panning) return
      panning = false
      delete board!.dataset.panning
      try {
        board!.releasePointerCapture(event.pointerId)
      } catch {
        /* nada que liberar */
      }
    }

    board.addEventListener('pointerdown', onPointerDown)
    board.addEventListener('pointermove', onPointerMove)
    board.addEventListener('pointerup', onPointerUp)
    board.addEventListener('pointercancel', onPointerUp)
    return () => {
      board.removeEventListener('pointerdown', onPointerDown)
      board.removeEventListener('pointermove', onPointerMove)
      board.removeEventListener('pointerup', onPointerUp)
      board.removeEventListener('pointercancel', onPointerUp)
    }
  }, [list.length, expanded])

  // --- Mover un nodo del playoff -----------------------------------------
  function startNodeDrag(event: ReactPointerEvent<HTMLDivElement>, match: Match) {
    if (!canManage) return
    const origin = position(match)
    const startX = event.clientX
    const startY = event.clientY

    function onMove(moveEvent: PointerEvent) {
      setPositions((current) => ({
        ...current,
        [match.id]: {
          x: Math.max(0, Math.round(origin.x + (moveEvent.clientX - startX))),
          y: Math.max(0, Math.round(origin.y + (moveEvent.clientY - startY))),
        },
      }))
    }

    function onUp(upEvent: PointerEvent) {
      const x = Math.max(0, Math.round(origin.x + (upEvent.clientX - startX)))
      const y = Math.max(0, Math.round(origin.y + (upEvent.clientY - startY)))
      if (x !== origin.x || y !== origin.y) {
        savePositions.mutate([{ id: match.id, x, y }])
      }
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }

    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  // --- Mover un equipo ----------------------------------------------------
  function slotDown(event: ReactPointerEvent<HTMLElement>, match: Match, side: Side) {
    if (!canManage) return
    const teamId = side === 'home' ? match.home_team_id : match.away_team_id
    if (!teamId) return

    const text = names.get(teamId) ?? 'Equipo'
    const startX = event.clientX
    const startY = event.clientY
    let dragging = false

    function onMove(moveEvent: PointerEvent) {
      if (!dragging) {
        if (Math.hypot(moveEvent.clientX - startX, moveEvent.clientY - startY) < 6) return
        dragging = true
        setPicked(null)
      }
      setGhost({ x: moveEvent.clientX, y: moveEvent.clientY, text })
    }

    function onUp(upEvent: PointerEvent) {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      setGhost(null)

      if (!dragging) {
        pick(match, side)
        return
      }

      const target = document
        .elementFromPoint(upEvent.clientX, upEvent.clientY)
        ?.closest<HTMLElement>('[data-slot-match]')
      if (!target) return

      const targetMatchId = target.dataset.slotMatch
      const targetSide = target.dataset.slotSide
      if (!targetMatchId || (targetSide !== 'home' && targetSide !== 'away')) return
      if (targetMatchId === match.id && targetSide === side) return

      const targetMatch = byId.get(targetMatchId)
      if (!targetMatch) return
      swap.mutate({ from: match, fromSide: side, to: targetMatch, toSide: targetSide })
    }

    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  function pick(match: Match, side: Side) {
    if (!canManage) return
    if (!(side === 'home' ? match.home_team_id : match.away_team_id)) return

    if (!picked) {
      setPicked({ match: match.id, side })
      return
    }
    if (picked.match === match.id && picked.side === side) {
      setPicked(null)
      return
    }
    const from = byId.get(picked.match)
    if (!from) {
      setPicked(null)
      return
    }
    swap.mutate({ from, fromSide: picked.side, to: match, toSide: side })
  }

  /**
   * Una casilla del nodo: botón si tiene equipo y quien mira administra —se puede arrastrar o
   * tocar para intercambiar—, y texto si no. Es la misma pieza en el playoff y en el cruce
   * personalizado: en los dos, el equipo se cambia de la misma forma.
   */
  function slotNode(match: Match, side: Side) {
    const movable =
      canManage && Boolean(side === 'home' ? match.home_team_id : match.away_team_id)
    const isPicked = picked?.match === match.id && picked.side === side

    return movable ? (
      <button
        key={side}
        type="button"
        className="node__slot"
        data-picked={isPicked ? 'true' : undefined}
        data-slot-match={match.id}
        data-slot-side={side}
        aria-pressed={isPicked}
        onPointerDown={(event) => slotDown(event, match, side)}
      >
        {sideText(match, side)}
      </button>
    ) : (
      <span
        key={side}
        className="node__slot node__slot--static"
        data-slot-match={match.id}
        data-slot-side={side}
      >
        {sideText(match, side)}
      </span>
    )
  }

  if (matches.isPending || matches.isError) return null

  // Un torneo personalizado sin partidos no es un mapa vacío: es el lugar donde se arma el
  // primero, así que quien administra ve el lienzo y la invitación.
  const buildFromZero = customizable && canManage && list.length === 0
  if (list.length === 0 && !buildFromZero) return null

  const playoff = list.filter((m) => m.phase === 'playoff')
  const custom = list.filter((m) => m.phase === 'custom')
  const lastRound = playoff.length > 0 ? Math.max(...playoff.map((m) => m.round)) : 0
  const nextRound = custom.length > 0 ? Math.max(...custom.map((m) => m.round)) : 1

  // Una tarjeta por grupo; el round robin es una sola tarjeta.
  const stages: { key: string; title: string; matches: Match[] }[] = []
  for (const group of new Set(list.filter((m) => m.phase === 'group').map((m) => m.group_name))) {
    stages.push({
      key: `group-${group}`,
      title: `Grupo ${group}`,
      matches: list.filter((m) => m.phase === 'group' && m.group_name === group),
    })
  }
  const roundRobin = list.filter((m) => m.phase === 'round_robin')
  if (roundRobin.length > 0) {
    stages.push({ key: 'round-robin', title: 'Todos contra todos', matches: roundRobin })
  }

  function shortName(match: Match): string {
    if (match.phase !== 'playoff') return `Fecha ${match.round}`
    if (match.round === lastRound) return 'Final'
    if (match.round === lastRound - 1) return `Semifinal ${match.slot}`
    if (match.round === lastRound - 2) return `Cuarto ${match.slot}`
    return `Ronda ${match.round} · ${match.slot}`
  }

  function sideText(match: Match, side: Side): string {
    const teamId = side === 'home' ? match.home_team_id : match.away_team_id
    const label = side === 'home' ? match.home_label : match.away_label
    const sourceId = side === 'home' ? match.home_source_match_id : match.away_source_match_id
    if (teamId) return names.get(teamId) ?? 'Equipo'
    if (label) return label
    const source = sourceId ? byId.get(sourceId) : null
    return source ? `Ganador ${shortName(source)}` : 'Por definir'
  }

  /** Grupo de origen de una siembra (`2º Grupo B` → `B`). */
  function labelGroup(text: string | null): string | null {
    if (!text) return null
    const match = /Grupo ([A-D])\s*$/.exec(text)
    return match ? match[1]! : null
  }

  /** Alto de cada tarjeta de grupo: cabecera más un renglón por partido. */
  const stageHeight = (matches_: Match[]) => 44 + matches_.length * 34
  const stageTops = new Map<string, number>()
  let stageCursor = 40
  for (const stage of stages) {
    stageTops.set(stage.key, stageCursor)
    stageCursor += stageHeight(stage.matches) + 32
  }

  // El color se asigna por caja en orden de lectura: primero las tarjetas de grupo, después los
  // nodos del playoff y al final los cruces personalizados, que no salen de ninguna tarjeta.
  const boxTone = new Map<string, string>()
  let toneIndex = 0
  for (const stage of stages) {
    boxTone.set(stage.key, TONES[toneIndex % TONES.length]!)
    toneIndex += 1
  }
  for (const match of [...playoff].sort((a, b) => a.round - b.round || a.slot - b.slot)) {
    boxTone.set(match.id, TONES[toneIndex % TONES.length]!)
    toneIndex += 1
  }
  for (const match of [...custom].sort((a, b) => a.round - b.round || a.slot - b.slot)) {
    boxTone.set(match.id, TONES[toneIndex % TONES.length]!)
    toneIndex += 1
  }

  const width = Math.max(
    900,
    ...playoff.map((match) => position(match).x + NODE_W + 80),
    ...custom.map((match) => position(match).x + NODE_W + 80),
    CARD_W + 120,
  )
  const height = Math.max(
    480,
    stageCursor,
    ...playoff.map((match) => position(match).y + NODE_H + 80),
    ...custom.map((match) => position(match).y + NODE_CUSTOM_H + 80),
  )

  const edges: { key: string; d: string; tone: string }[] = []

  // Playoff → playoff.
  for (const match of playoff) {
    const target = position(match)
    for (const side of ['home', 'away'] as Side[]) {
      const sourceId = side === 'home' ? match.home_source_match_id : match.away_source_match_id
      const source = sourceId ? byId.get(sourceId) : null
      if (!source) continue
      const from = position(source)
      const y1 = from.y + NODE_H / 2
      const y2 = target.y + slotCenter(side)
      edges.push({
        key: `${match.id}-${side}`,
        tone: boxTone.get(source.id) ?? TONES[0],
        d: `M ${from.x + NODE_W} ${y1} C ${from.x + NODE_W + 60} ${y1}, ${target.x - 60} ${y2}, ${target.x} ${y2}`,
      })
    }
  }

  // Tarjeta de grupo → cruce de playoff que consume su clasificado.
  for (const match of playoff) {
    const target = position(match)
    for (const side of ['home', 'away'] as Side[]) {
      const group = labelGroup(side === 'home' ? match.home_label : match.away_label)
      if (!group) continue
      const stage = stages.find((item) => item.key === `group-${group}`)
      if (!stage) continue
      const top = stageTops.get(stage.key) ?? 0
      // La línea sale del borde de la tarjeta, corrida hacia la mitad que corresponde al sembrado:
      // el 1º sale de arriba y el 2º de abajo, así las dos no se pisan al arrancar y se lee de
      // dónde viene cada clasificado.
      const cardCenter = top + stageHeight(stage.matches) / 2
      const fromY = cardCenter + (side === 'home' ? -10 : 10)
      const toY = target.y + slotCenter(side)
      edges.push({
        key: `${match.id}-${side}-stage`,
        tone: boxTone.get(stage.key) ?? TONES[0],
        d: `M ${40 + CARD_W} ${fromY} C ${40 + CARD_W + 80} ${fromY}, ${target.x - 80} ${toY}, ${target.x} ${toY}`,
      })
    }
  }

  return (
    <section aria-labelledby="torneo-fixture" className="mt-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="torneo-fixture" className="label flex items-center gap-2">
          <ListTreeIcon />
          Fixture
          <span className="text-gold">{list.length}</span>
        </h2>
        <p className="text-xs text-frost-dim">
          {canManage
            ? 'Arrastrá el fondo para moverte · cabecera del cruce para ubicarlo · equipo para cambiarlo de partido.'
            : 'Arrastrá el fondo para recorrer el mapa.'}
        </p>
      </div>

      <div
        className="board"
        ref={boardRef}
        data-expanded={expanded ? 'true' : undefined}
        aria-label="Mapa del torneo"
        role="region"
      >
        <div className="board__toolbar">
          {canManage && customizable ? (
            <button
              type="button"
              className="icon-action"
              aria-label="Agregar partido"
              title="Agregar partido"
              onClick={() => setEditing({ match: null })}
            >
              <Plus aria-hidden className="icon" size={16} />
            </button>
          ) : null}
          <button
            type="button"
            className="icon-action"
            aria-label={expanded ? 'Salir de pantalla completa' : 'Pantalla completa'}
            title={expanded ? 'Salir de pantalla completa' : 'Pantalla completa'}
            aria-pressed={expanded}
            onClick={() => setExpanded((current) => !current)}
          >
            {expanded ? (
              <Minimize2 aria-hidden className="icon" size={16} />
            ) : (
              <Maximize2 aria-hidden className="icon" size={16} />
            )}
          </button>
        </div>

        <div
          className="board__plane"
          style={{
            width,
            height,
            transform: `translate(${offset.x}px, ${offset.y}px)`,
          }}
        >
          <svg className="board__edges" width={width} height={height} aria-hidden>
            {edges.map((edge) => (
              <path key={edge.key} d={edge.d} className="board__edge" style={{ stroke: edge.tone }} />
            ))}
          </svg>

          {stages.map((stage) => (
            <div
              key={stage.key}
              className="stage"
              style={
                {
                  left: 40,
                  top: stageTops.get(stage.key),
                  width: CARD_W,
                  '--node-tone': boxTone.get(stage.key),
                } as React.CSSProperties
              }
            >
              <div className="stage__head">{stage.title}</div>
              <ul className="stage__list">
                {[...stage.matches]
                  .sort((a, b) => a.round - b.round || a.slot - b.slot)
                  .map((match) => (
                    <li key={match.id} className="stage__row">
                      <span className="stage__round">F{match.round}</span>
                      {(['home', 'away'] as Side[]).map((side) => {
                        const movable =
                          canManage &&
                          Boolean(side === 'home' ? match.home_team_id : match.away_team_id)
                        const isPicked =
                          picked?.match === match.id && picked.side === side
                        return movable ? (
                          <button
                            key={side}
                            type="button"
                            className="stage__team"
                            data-picked={isPicked ? 'true' : undefined}
                            data-slot-match={match.id}
                            data-slot-side={side}
                            aria-pressed={isPicked}
                            onPointerDown={(event) => slotDown(event, match, side)}
                          >
                            {sideText(match, side)}
                          </button>
                        ) : (
                          <span
                            key={side}
                            className="stage__team stage__team--static"
                            data-slot-match={match.id}
                            data-slot-side={side}
                          >
                            {sideText(match, side)}
                          </span>
                        )
                      })}
                    </li>
                  ))}
              </ul>
            </div>
          ))}

          {playoff.map((match) => {
            const point = position(match)
            return (
              <div
                key={match.id}
                className="node"
                style={
                  {
                    left: point.x,
                    top: point.y,
                    width: NODE_W,
                    height: NODE_H,
                    '--node-tone': boxTone.get(match.id),
                  } as React.CSSProperties
                }
              >
                <div
                  className="node__head"
                  onPointerDown={(event) => startNodeDrag(event, match)}
                  data-draggable={canManage ? 'true' : undefined}
                >
                  {canManage ? <GripVertical aria-hidden className="icon" size={12} /> : null}
                  <span>{nodeLabel(match)}</span>
                </div>

                {(['home', 'away'] as Side[]).map((side) => slotNode(match, side))}
              </div>
            )
          })}

          {custom.map((match) => {
            const point = position(match)
            const title = customTitle(match)
            const court = match.court_id ? courtNames.get(match.court_id) : null
            return (
              <div
                key={match.id}
                className="node"
                style={
                  {
                    left: point.x,
                    top: point.y,
                    width: NODE_W,
                    height: NODE_CUSTOM_H,
                    '--node-tone': boxTone.get(match.id),
                  } as React.CSSProperties
                }
              >
                <div
                  className="node__head"
                  onPointerDown={(event) => startNodeDrag(event, match)}
                  data-draggable={canManage ? 'true' : undefined}
                >
                  {canManage ? <GripVertical aria-hidden className="icon" size={12} /> : null}
                  <span className="node__title" title={title}>
                    {title}
                  </span>
                  {canManage ? (
                    <button
                      type="button"
                      className="node__action"
                      aria-label={`Editar ${title}`}
                      title="Editar partido"
                      // La cabecera arrastra el nodo: el botón no comparte el gesto.
                      onPointerDown={(event) => event.stopPropagation()}
                      onClick={() => setEditing({ match })}
                    >
                      <Pencil aria-hidden className="icon" size={12} />
                    </button>
                  ) : null}
                </div>

                {(['home', 'away'] as Side[]).map((side) => slotNode(match, side))}

                <p className="node__meta">
                  {/* Hora de la sede y cancha son dos datos, no uno: se leen separados. */}
                  <span className="node__meta-item">
                    <Clock3 aria-hidden className="icon" size={12} />
                    <span className="tabular-nums">
                      {match.scheduled_at
                        ? scheduleClockLabel(match.scheduled_at)
                        : 'Sin programar'}
                    </span>
                  </span>
                  {court ? (
                    <span className="node__meta-item">
                      <MapPin aria-hidden className="icon" size={12} />
                      <span className="node__meta-name">{court}</span>
                    </span>
                  ) : null}
                </p>
              </div>
            )
          })}
        </div>

        {/* La invitación no pertenece al plano: no se arrastra con el lienzo y queda centrada en
            lo que se ve, que es lo único que hay en un mapa sin cruces. */}
        {buildFromZero ? (
          <p className="board__empty">Todavía no hay partidos. Agregá el primero.</p>
        ) : null}
      </div>

      {ghost ? (
        <div className="board__ghost" style={{ left: ghost.x, top: ghost.y }} aria-hidden>
          {ghost.text}
        </div>
      ) : null}

      {editing ? (
        <CustomMatchDialog
          tournamentId={tournamentId}
          match={editing.match}
          teams={teams.data ?? []}
          courts={(courts.data ?? []).filter((court) => court.is_active)}
          defaultRound={nextRound}
          onSaved={(message) => {
            setEditing(null)
            notice.announce({ tone: 'success', message })
          }}
          onClose={() => setEditing(null)}
        />
      ) : null}

      <ActionFeedback feedback={notice.feedback} onDismiss={notice.clear} />
    </section>
  )
}

function ListTreeIcon() {
  return (
    <svg
      aria-hidden
      className="icon"
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" />
    </svg>
  )
}

function nodeLabel(match: Match): string {
  if (match.phase === 'group') return `Grupo ${match.group_name} · Fecha ${match.round}`
  if (match.phase === 'round_robin') return `Fecha ${match.round}`
  if (match.phase === 'custom') return customTitle(match)
  return `Playoff · Ronda ${match.round}`
}

/** El nombre del cruce personalizado; sin nombre, la fecha del torneo lo identifica. */
function customTitle(match: Match): string {
  const title = match.title?.trim()
  return title ? title : `Fecha ${match.round}`
}

function swapErrorMessage(failure: unknown): string {
  const code = (failure as { code?: string })?.code
  if (code === 'KR051') return 'El partido ya tiene resultado: no se puede cambiar el cruce.'
  if (code === 'KR053') return 'Ese movimiento dejaría un equipo enfrentado a sí mismo.'
  if (code === 'KR056') return 'Ese lado se resuelve con resultados, no se mueve a mano.'
  return 'No pudimos mover el equipo.'
}
