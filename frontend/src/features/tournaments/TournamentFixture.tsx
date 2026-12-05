import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Clock3,
  FolderPlus,
  GripVertical,
  MapPin,
  Maximize2,
  Minimize2,
  Pencil,
  Plus,
  UserPlus,
} from 'lucide-react'
import { lockScroll } from '@/lib/scrollLock'
import { useTournamentMatchesRealtime } from './liveRealtime'
import type { Database } from '@/lib/database.types'
import { scheduleClockLabel, scheduleTimeLabel } from '@/lib/labels'
import { ActionFeedback, useFeedback } from '@/components/ActionFeedback'
import { CapColorSwatch, CapColorSwitch, capSwitchLabel, oppositeSide, whiteSideOf } from './capColor'
import { CustomGroupDialog } from './CustomGroupDialog'
import { CustomMatchDialog } from './CustomMatchDialog'
import { TeamQuickDialog } from './TeamQuickDialog'
import {
  customGroupsQuery,
  matchTag,
  matchesQuery,
  resolveBracket,
  saveMatchPositions,
  swapMatchTeams,
  updateCustomGroup,
  type CustomGroup,
  type Match,
  type MatchSide,
} from './fixture'
import { teamsQuery } from './teams'
import { tournamentCourtsQuery } from './schedule'
import { setMatchWhiteSide, whiteSideErrorMessage } from './overview'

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
// El cruce personalizado cierra con el renglón de cancha y hora: sus dos casillas se reparten lo
// que queda, y la flecha que entra apunta al centro de la casilla, no al del nodo.
const NODE_META_H = 26
const CUSTOM_SLOT_H = (NODE_CUSTOM_H - NODE_HEAD_H - NODE_META_H) / 2
// Tarjeta de agrupador: cabecera fija y una fila por cruce. Son los mismos números del CSS
// (`.stage--custom`), porque las líneas salen de la fila del cruce que alimenta al destino.
const GROUP_HEAD_H = 33
const GROUP_ROW_H = 50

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

/** Lo mismo para el cruce personalizado, cuya caja reparte el alto entre dos casillas y su pie. */
function customSlotCenter(side: Side): number {
  return NODE_HEAD_H + (side === 'away' ? CUSTOM_SLOT_H : 0) + CUSTOM_SLOT_H / 2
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
 * Un torneo **personalizado** no tiene algoritmo que dibuje el cuadro: el mapa es también el
 * editor. Sus piezas son las mismas: los **agrupadores** que arma el organizador son tarjetas con
 * su lista de cruces, y los cruces sueltos son nodos. Cada lado de un cruce dice a quién espera
 * —un equipo, `1º Grupo A`, `Ganador #4`— y la línea que lo alimenta se dibuja desde la caja que lo
 * emite: la tarjeta del agrupador o el nodo del cruce anterior. Un cruce agrupado no tiene nodo
 * propio: no se dibuja una flecha hacia adentro de una tarjeta, el vínculo se lee en su texto.
 *
 * El lienzo no tiene barras de scroll: se **arrastra con el mouse o el dedo** y la vista se mueve
 * con una traslación. En la esquina superior derecha se puede **expandir a pantalla completa**
 * para trabajar cómodo.
 *
 * Quien administra el torneo puede mover los nodos y las tarjetas y cambiar equipos de partido. Las
 * tarjetas de los grupos automáticos quedan fijas a la izquierda: son la entrada del cuadro, no una
 * pieza que se acomoda.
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
  // El mapa se tiene que mover solo: cuando un partido termina, la base completa los cruces que su
  // resultado resuelve y acá llega el cambio sin recargar.
  useTournamentMatchesRealtime(tournamentId)
  const matches = useQuery(matchesQuery(tournamentId))
  const teams = useQuery(teamsQuery(tournamentId))
  const customizable = format === 'custom'
  // Las canchas se leen cuando el cuadro se arma a mano: cada nodo dice dónde se juega su cruce y
  // el editor solo ofrece las activas. La RLS decide qué canchas existen para quien mira.
  const courts = useQuery({ ...tournamentCourtsQuery(tournamentId), enabled: customizable })
  // Las cajas del cuadro personalizado. Se leen solo en ese formato: en los demás el mapa lo dibuja
  // el generador y no hay agrupadores que mostrar.
  const groupsQuery = useQuery({ ...customGroupsQuery(tournamentId), enabled: customizable })
  const notice = useFeedback()

  const boardRef = useRef<HTMLDivElement>(null)
  // La puerta de resolución se llama una vez por montaje: abrir el fixture no puede disparar un
  // bucle de escrituras cuando la consulta se invalida.
  const bracketResolved = useRef(false)
  const [offset, setOffset] = useState<Point>({ x: 0, y: 0 })
  // El desplazamiento se lee desde un ref dentro del arrastre: si dependiera del estado, cada
  // movimiento volvería a montar los listeners y el gesto se cortaría en el primer píxel.
  const offsetRef = useRef<Point>({ x: 0, y: 0 })
  const [expanded, setExpanded] = useState(false)
  // Posiciones movidas en esta sesión, por id: nodos y tarjetas comparten el mapa porque los ids
  // son uuid distintos, y así el arrastre de los dos usa el mismo camino.
  const [positions, setPositions] = useState<Record<string, Point>>({})
  const [picked, setPicked] = useState<{ match: string; side: Side } | null>(null)
  const [ghost, setGhost] = useState<{ x: number; y: number; text: string } | null>(null)
  // `null` cerrado; `{ match: null }` es alta y `{ match }` es edición del cruce.
  const [editing, setEditing] = useState<{ match: Match | null; groupId?: string } | null>(null)
  // Alta rápida de un equipo desde el mapa, sin salir a la pestaña Equipos.
  const [teamDialog, setTeamDialog] = useState(false)
  // Lo mismo para el agrupador: `{ group: null }` es alta.
  const [editingGroup, setEditingGroup] = useState<{ group: CustomGroup | null } | null>(null)

  const list = matches.data ?? []
  /**
   * El cuadro se resuelve al terminar un partido, pero un partido que el reloj cerró mientras nadie
   * tocaba la mesa deja la fila en `running`: la ficha ya lo muestra terminado y el cuadro no. Al
   * abrir el fixture con permiso de administración se materializa ese cierre y se vuelve a resolver.
   * Es idempotente y no sobreescribe equipos elegidos a mano; si falla, el mapa sigue siendo de
   * lectura y el próximo resultado resuelve.
   */
  useEffect(() => {
    if (!customizable || !canManage || !matches.isSuccess || list.length === 0) return
    if (bracketResolved.current) return
    bracketResolved.current = true

    void resolveBracket(tournamentId)
      .then(() => {
        void queryClient.invalidateQueries({ queryKey: matchesQuery(tournamentId).queryKey })
        void queryClient.invalidateQueries({ queryKey: ['panel', 'match-overview', tournamentId] })
      })
      .catch(() => {
        /* El cuadro se resuelve en el próximo resultado; abrir el mapa no debe fallar por esto. */
      })
  }, [canManage, customizable, list.length, matches.isSuccess, queryClient, tournamentId])
  const groups = groupsQuery.data ?? []
  const names = useMemo(
    () => new Map((teams.data ?? []).map((team) => [team.id, team.name])),
    [teams.data],
  )
  const byId = useMemo(() => new Map(list.map((match) => [match.id, match])), [list])
  const groupById = useMemo(() => new Map(groups.map((group) => [group.id, group])), [groups])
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

  /**
   * Cambiar el color del gorro es una corrección del partido, no de la cancha: no mueve el horario.
   * La base decide si se puede; acá se muestra el resultado de la decisión.
   */
  const caps = useMutation({
    mutationFn: (input: { id: string; whiteSide: MatchSide }) =>
      setMatchWhiteSide(input.id, input.whiteSide),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: matchesQuery(tournamentId).queryKey })
      notice.announce({ tone: 'success', message: 'Gorros cambiados.' })
    },
    onError: (failure) =>
      notice.announce({ tone: 'error', message: whiteSideErrorMessage(failure) }),
  })

  const savePositions = useMutation({
    mutationFn: (batch: { id: string; x: number; y: number }[]) =>
      saveMatchPositions(tournamentId, batch),
    onError: (failure) =>
      notice.announce({ tone: 'error', message: savePositionsErrorMessage(failure) }),
  })

  // Mover una tarjeta es guardar su posición; el nombre viaja igual porque la RPC lo pide y el
  // servidor conserva la coordenada que no se manda.
  const saveGroupPosition = useMutation({
    mutationFn: (input: { group: CustomGroup; x: number; y: number }) =>
      updateCustomGroup(input.group.id, {
        title: input.group.title,
        positionX: input.x,
        positionY: input.y,
      }),
    onError: () =>
      notice.announce({ tone: 'error', message: 'No pudimos guardar la posición del grupo.' }),
  })

  const position = useCallback(
    (match: Match): Point => positions[match.id] ?? { x: match.position_x, y: match.position_y },
    [positions],
  )

  const groupPosition = useCallback(
    (group: CustomGroup): Point =>
      positions[group.id] ?? { x: group.position_x, y: group.position_y },
    [positions],
  )

  // Ventana ampliada: el mismo lienzo, casi toda la pantalla y el fondo bloqueado. El bloqueo se
  // comparte con la ventana y el riel (`lib/scrollLock`): escribir `body.style.overflow` desde acá
  // dejaba la página sin scroll cuando dos bloqueos se solapaban.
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

  // --- Mover una caja del mapa --------------------------------------------
  /**
   * Arrastrar una cabecera mueve su caja. Sirve para los dos tipos de caja —el nodo del cruce y la
   * tarjeta del agrupador— porque el gesto es el mismo: se toma la posición de origen, se sigue el
   * puntero y al soltar se guarda solo si el punto cambió.
   */
  function startBoxDrag(
    event: ReactPointerEvent<HTMLDivElement>,
    id: string,
    origin: Point,
    save: (x: number, y: number) => void,
  ) {
    if (!canManage) return
    const startX = event.clientX
    const startY = event.clientY

    function onMove(moveEvent: PointerEvent) {
      setPositions((current) => ({
        ...current,
        [id]: {
          x: Math.max(0, Math.round(origin.x + (moveEvent.clientX - startX))),
          y: Math.max(0, Math.round(origin.y + (moveEvent.clientY - startY))),
        },
      }))
    }

    function onUp(upEvent: PointerEvent) {
      const x = Math.max(0, Math.round(origin.x + (upEvent.clientX - startX)))
      const y = Math.max(0, Math.round(origin.y + (upEvent.clientY - startY)))
      if (x !== origin.x || y !== origin.y) save(x, y)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }

    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  function startNodeDrag(event: ReactPointerEvent<HTMLDivElement>, match: Match) {
    startBoxDrag(event, match.id, position(match), (x, y) =>
      savePositions.mutate([{ id: match.id, x, y }]),
    )
  }

  function startGroupDrag(event: ReactPointerEvent<HTMLDivElement>, group: CustomGroup) {
    startBoxDrag(event, group.id, groupPosition(group), (x, y) =>
      saveGroupPosition.mutate({ group, x, y }),
    )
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
        <CapColorSwatch side={side} whiteSide={match.white_side} />
        {sideText(match, side)}
      </button>
    ) : (
      <span
        key={side}
        className="node__slot node__slot--static"
        data-slot-match={match.id}
        data-slot-side={side}
      >
        <CapColorSwatch side={side} whiteSide={match.white_side} />
        {sideText(match, side)}
      </span>
    )
  }

  if (matches.isPending || matches.isError) return null

  const playoff = list.filter((m) => m.phase === 'playoff')
  const custom = list.filter((m) => m.phase === 'custom')
  const lastRound = playoff.length > 0 ? Math.max(...playoff.map((m) => m.round)) : 0
  const nextRound = custom.length > 0 ? Math.max(...custom.map((m) => m.round)) : 1

  /** Cruces de una tarjeta de agrupador, en el orden estable en que se numeraron. */
  function groupMatches(group: CustomGroup): Match[] {
    return custom
      .filter((match) => match.custom_group_id === group.id)
      .sort((a, b) => (a.custom_number ?? 0) - (b.custom_number ?? 0))
  }

  /** Un cruce pertenece a una tarjeta solo si la tarjeta está en el mapa. */
  function isGrouped(match: Match): boolean {
    return Boolean(match.custom_group_id && groupById.has(match.custom_group_id))
  }

  // Los agrupados se leen dentro de su tarjeta; los sueltos, como nodos. Un cruce cuyo agrupador no
  // llegó a leerse se dibuja suelto: preferible un nodo de más que un cruce que no aparece.
  const looseCustom = custom.filter((match) => !isGrouped(match))
  const groupCards = groups.map((group) => ({
    group,
    matches: groupMatches(group),
  }))
  const hasBoxes = list.length > 0 || groups.length > 0
  // Un torneo personalizado sin nada no es un mapa vacío: es el lugar donde se arma el primero.
  if (!hasBoxes && !customizable) return null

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

  /** Cómo se nombra el cruce del que sale un lado: `#4` si está numerado, si no su fecha. */
  /**
   * Cómo se nombra el cruce del que sale un lado: el número estable y, si tiene, su nombre.
   *
   * «Ganador #3» ubica el partido; «Ganador #3 · Semifinal 1» lo nombra. En un cuadro con varias
   * semifinales el número solo no alcanza para saber cuál es sin abrirla.
   */
  function sourceTag(source: Match): string {
    if (source.phase !== 'custom') return shortName(source)
    const tag = matchTag(source)
    const title = source.title?.trim()
    return title && title !== tag ? `${tag} · ${title}` : tag
  }

  /**
   * El texto de un lado, en el orden en que se sabe: el equipo si ya se resolvió, si no de dónde
   * sale —la posición de un grupo, una siembra del playoff, el ganador de otro cruce— y si no
   * «Por definir», que es una respuesta y no un hueco.
   */
  function sideText(match: Match, side: Side): string {
    const teamId = side === 'home' ? match.home_team_id : match.away_team_id
    if (teamId) return names.get(teamId) ?? 'Equipo'
    const groupId = side === 'home' ? match.home_source_group_id : match.away_source_group_id
    const group = groupId ? groupById.get(groupId) : null
    if (group) {
      const position = side === 'home' ? match.home_source_group_position : match.away_source_group_position
      return `${position ?? 1}º ${group.title}`
    }
    const label = side === 'home' ? match.home_label : match.away_label
    if (label) return label
    const sourceId = side === 'home' ? match.home_source_match_id : match.away_source_match_id
    const source = sourceId ? byId.get(sourceId) : null
    if (!source) return 'Por definir'
    const outcome = side === 'home' ? match.home_source_outcome : match.away_source_outcome
    return `${outcome === 'loser' ? 'Perdedor' : 'Ganador'} ${sourceTag(source)}`
  }

  /**
   * El color del gorro se corrige antes de arrancar y también después del cierre. Con el reloj
   * andando o pausado el partido está en juego y la base lo rechaza (`KR051`). El círculo se ve
   * siempre; el control, solo para quien administra en un partido que espera o ya terminó.
   */
  function canSwitchCaps(match: Match): boolean {
    return (
      canManage &&
      (match.clock_state === 'idle' || match.clock_state === 'finished')
    )
  }

  /** El control que invierte los gorros del partido, o nada si todavía no se puede tocar. */
  function capSwitch(match: Match) {
    if (!canSwitchCaps(match)) return null
    return (
      <CapColorSwitch
        label={capSwitchLabel(
          { home: sideText(match, 'home'), away: sideText(match, 'away') },
          match.white_side,
        )}
        busy={caps.isPending}
        onSwitch={() =>
          caps.mutate({ id: match.id, whiteSide: oppositeSide(whiteSideOf(match.white_side)) })
        }
      />
    )
  }

  /**
   * El contenido de una fila de agrupador: el cruce y, debajo, cuándo y dónde se juega.
   *
   * La tarjeta del grupo es la agenda de ese grupo: si el partido ya tiene día y cancha, se leen
   * ahí mismo; si no, dice «Sin programar» en vez de dejar un hueco. La fecha completa entra
   * porque la tarjeta la necesita para ordenar el grupo a simple vista.
   */
  function groupRowBody(match: Match) {
    const court = match.court_id ? courtNames.get(match.court_id) : null
    return (
      <>
        <span className="stage__match-main">
          <span className="stage__round">{matchTag(match)}</span>
          <span className="stage__match-sides">
            <CapColorSwatch side="home" whiteSide={match.white_side} />
            {sideText(match, 'home')}{' '}
            <span className="text-frost-dim">—</span>{' '}
            <CapColorSwatch side="away" whiteSide={match.white_side} />
            {sideText(match, 'away')}
          </span>
        </span>
        <span className="stage__match-when">
          <Clock3 aria-hidden className="icon" size={11} />
          <span className="tabular-nums">{scheduleTimeLabel(match.scheduled_at)}</span>
          {court ? (
            <>
              <span aria-hidden>·</span>
              <MapPin aria-hidden className="icon" size={11} />
              <span className="stage__match-court">{court}</span>
            </>
          ) : null}
        </span>
      </>
    )
  }

  /** Grupo de origen de una siembra automática (`2º Grupo B` → `B`). */
  function labelGroup(text: string | null): string | null {
    if (!text) return null
    const match = /Grupo ([A-D])\s*$/.exec(text)
    return match ? match[1]! : null
  }

  /** Alto de cada tarjeta: cabecera más un renglón por partido. */
  const stageHeight = (matches_: Match[]) => 44 + matches_.length * 34
  const stageTops = new Map<string, number>()
  let stageCursor = 40
  for (const stage of stages) {
    stageTops.set(stage.key, stageCursor)
    stageCursor += stageHeight(stage.matches) + 32
  }

  /** Alto de la tarjeta de agrupador: cabecera más una fila por cruce, como el CSS. */
  const groupCardHeight = (rows: Match[]) =>
    GROUP_HEAD_H + Math.max(rows.length, 1) * GROUP_ROW_H

  // El color se asigna por caja en orden de lectura: primero las tarjetas de grupo automáticas,
  // después las de agrupador, los nodos del playoff y al final los cruces sueltos.
  const boxTone = new Map<string, string>()
  let toneIndex = 0
  for (const stage of stages) {
    boxTone.set(stage.key, TONES[toneIndex % TONES.length]!)
    toneIndex += 1
  }
  for (const card of groupCards) {
    boxTone.set(`group-card-${card.group.id}`, TONES[toneIndex % TONES.length]!)
    toneIndex += 1
  }
  for (const match of [...playoff].sort((a, b) => a.round - b.round || a.slot - b.slot)) {
    boxTone.set(match.id, TONES[toneIndex % TONES.length]!)
    toneIndex += 1
  }
  for (const match of [...looseCustom].sort((a, b) => a.round - b.round || a.slot - b.slot)) {
    boxTone.set(match.id, TONES[toneIndex % TONES.length]!)
    toneIndex += 1
  }

  const width = Math.max(
    900,
    ...playoff.map((match) => position(match).x + NODE_W + 80),
    ...looseCustom.map((match) => position(match).x + NODE_W + 80),
    ...groupCards.map((card) => groupPosition(card.group).x + CARD_W + 80),
    CARD_W + 120,
  )
  const height = Math.max(
    480,
    stageCursor,
    ...playoff.map((match) => position(match).y + NODE_H + 80),
    ...looseCustom.map((match) => position(match).y + NODE_CUSTOM_H + 80),
    ...groupCards.map(
      (card) => groupPosition(card.group).y + groupCardHeight(card.matches) + 80,
    ),
  )

  const edges: { key: string; d: string; tone: string }[] = []

  type Anchor = { x: number; y: number }

  /** Por dónde sale una flecha de una caja: borde derecho, a la altura de lo que la emite. */
  function outAnchor(matchId: string): Anchor | null {
    const match = byId.get(matchId)
    if (!match) return null
    // Un cruce agrupado no tiene nodo: la flecha sale de su fila en la tarjeta del agrupador.
    if (isGrouped(match)) {
      const card = groupCards.find((item) => item.group.id === match.custom_group_id)
      if (!card) return null
      const point = groupPosition(card.group)
      const index = card.matches.findIndex((item) => item.id === match.id)
      return {
        x: point.x + CARD_W,
        y: point.y + GROUP_HEAD_H + Math.max(0, index) * GROUP_ROW_H + GROUP_ROW_H / 2,
      }
    }
    const point = position(match)
    const boxHeight = match.phase === 'custom' ? NODE_CUSTOM_H : NODE_H
    return { x: point.x + NODE_W, y: point.y + boxHeight / 2 }
  }

  /** Por dónde entra una flecha a un nodo: borde izquierdo, a la altura de la casilla. */
  function inAnchor(match: Match, side: Side): Anchor {
    const point = position(match)
    const center = match.phase === 'custom' ? customSlotCenter(side) : slotCenter(side)
    return { x: point.x, y: point.y + center }
  }

  /**
   * Salida de una tarjeta de agrupador hacia un cruce que consume una posición suya. La posición
   * corre la salida hacia arriba o hacia abajo: cuatro flechas del mismo borde se separan desde el
   * primer píxel y se puede leer cuál es el 1º y cuál el 4º.
   */
  function groupOutAnchor(groupId: string, groupPosition_: number | null): Anchor | null {
    const card = groupCards.find((item) => item.group.id === groupId)
    if (!card) return null
    const point = groupPosition(card.group)
    const offset = groupPosition_ ? (groupPosition_ - 1.5) * 8 : 0
    return {
      x: point.x + CARD_W,
      y: point.y + groupCardHeight(card.matches) / 2 + offset,
    }
  }

  function toneOf(match: Match): string {
    const key =
      match.custom_group_id && isGrouped(match)
        ? `group-card-${match.custom_group_id}`
        : match.id
    return boxTone.get(key) ?? TONES[0]
  }

  const curve = (from: Anchor, to: Anchor) =>
    `M ${from.x} ${from.y} C ${from.x + 60} ${from.y}, ${to.x - 60} ${to.y}, ${to.x} ${to.y}`

  // Playoff → playoff.
  for (const match of playoff) {
    for (const side of ['home', 'away'] as Side[]) {
      const sourceId = side === 'home' ? match.home_source_match_id : match.away_source_match_id
      if (!sourceId) continue
      const source = byId.get(sourceId)
      const from = outAnchor(sourceId)
      if (!source || !from) continue
      edges.push({
        key: `${match.id}-${side}`,
        tone: toneOf(source),
        d: curve(from, inAnchor(match, side)),
      })
    }
  }

  // Tarjeta de grupo automática → cruce de playoff que consume su clasificado.
  for (const match of playoff) {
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
      const from = { x: 40 + CARD_W, y: cardCenter + (side === 'home' ? -10 : 10) }
      edges.push({
        key: `${match.id}-${side}-stage`,
        tone: boxTone.get(stage.key) ?? TONES[0],
        d: curve(from, inAnchor(match, side)),
      })
    }
  }

  // Origen de un cruce suelto → el cruce que lo espera. El origen puede ser la posición de un
  // agrupador o el ganador de otro cruce, que a su vez puede estar dentro de una tarjeta.
  for (const match of looseCustom) {
    for (const side of ['home', 'away'] as Side[]) {
      const groupId = side === 'home' ? match.home_source_group_id : match.away_source_group_id
      if (groupId) {
        const position_ =
          side === 'home' ? match.home_source_group_position : match.away_source_group_position
        const from = groupOutAnchor(groupId, position_)
        if (!from) continue
        edges.push({
          key: `${match.id}-${side}-group`,
          tone: boxTone.get(`group-card-${groupId}`) ?? TONES[0],
          d: curve(from, inAnchor(match, side)),
        })
        continue
      }
      const sourceId = side === 'home' ? match.home_source_match_id : match.away_source_match_id
      if (!sourceId) continue
      const source = byId.get(sourceId)
      const from = outAnchor(sourceId)
      if (!source || !from) continue
      edges.push({
        key: `${match.id}-${side}`,
        tone: toneOf(source),
        d: curve(from, inAnchor(match, side)),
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

      {expanded ? <div className="board-scrim" aria-hidden /> : null}

      <div
        className="board"
        ref={boardRef}
        data-expanded={expanded ? 'true' : undefined}
        aria-label="Mapa del torneo"
        role="region"
      >
        <div className="board__toolbar">
          {canManage && customizable ? (
            <>
              <button
                type="button"
                className="icon-action"
                aria-label="Agregar partido"
                title="Agregar partido"
                onClick={() => setEditing({ match: null })}
              >
                <Plus aria-hidden className="icon" size={16} />
              </button>
              <button
                type="button"
                className="icon-action"
                aria-label="Agregar grupo"
                title="Agregar grupo"
                onClick={() => setEditingGroup({ group: null })}
              >
                <FolderPlus aria-hidden className="icon" size={16} />
              </button>
              <button
                type="button"
                className="icon-action"
                aria-label="Agregar equipo"
                title="Agregar equipo"
                onClick={() => setTeamDialog(true)}
              >
                <UserPlus aria-hidden className="icon" size={16} />
              </button>
            </>
          ) : null}
          <button
            type="button"
            className="icon-action"
            aria-label={expanded ? 'Cerrar el mapa ampliado' : 'Ampliar el mapa'}
            title={expanded ? 'Cerrar el mapa ampliado' : 'Ampliar el mapa'}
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
                            <CapColorSwatch side={side} whiteSide={match.white_side} />
                            {sideText(match, side)}
                          </button>
                        ) : (
                          <span
                            key={side}
                            className="stage__team stage__team--static"
                            data-slot-match={match.id}
                            data-slot-side={side}
                          >
                            <CapColorSwatch side={side} whiteSide={match.white_side} />
                            {sideText(match, side)}
                          </span>
                        )
                      })}
                      {/* El color de la casilla se corrige antes de que el cruce arranque. */}
                      {capSwitch(match)}
                    </li>
                  ))}
              </ul>
            </div>
          ))}

          {/* Tarjetas de agrupador: la lista de cruces de una caja con nombre. Su cabecera se
              arrastra y su lápiz la renombra; cada fila abre el cruce que muestra. */}
          {groupCards.map((card) => {
            const point = groupPosition(card.group)
            const height_ = groupCardHeight(card.matches)
            return (
              <div
                key={card.group.id}
                className="stage stage--custom"
                style={
                  {
                    left: point.x,
                    top: point.y,
                    width: CARD_W,
                    height: height_,
                    '--node-tone': boxTone.get(`group-card-${card.group.id}`),
                  } as React.CSSProperties
                }
              >
                <div
                  className="stage__head"
                  data-draggable={canManage ? 'true' : undefined}
                  onPointerDown={(event) => startGroupDrag(event, card.group)}
                >
                  {canManage ? <GripVertical aria-hidden className="icon" size={12} /> : null}
                  <span className="stage__head-title" title={card.group.title}>
                    {card.group.title}
                  </span>
                  {canManage ? (
                    <button
                      type="button"
                      className="node__action"
                      aria-label={`Agregar partido a ${card.group.title}`}
                      title="Agregar partido"
                      onPointerDown={(event) => event.stopPropagation()}
                      onClick={() => setEditing({ match: null, groupId: card.group.id })}
                    >
                      <Plus aria-hidden className="icon" size={12} />
                    </button>
                  ) : null}
                  {canManage ? (
                    <button
                      type="button"
                      className="node__action"
                      aria-label={`Editar grupo ${card.group.title}`}
                      title="Editar grupo"
                      // La cabecera arrastra la tarjeta: el botón no comparte el gesto.
                      onPointerDown={(event) => event.stopPropagation()}
                      onClick={() => setEditingGroup({ group: card.group })}
                    >
                      <Pencil aria-hidden className="icon" size={12} />
                    </button>
                  ) : null}
                </div>
                <ul className="stage__list">
                  {card.matches.length === 0 ? (
                    <li className="stage__empty">Sin partidos todavía</li>
                  ) : null}
                  {card.matches.map((match) => (
                    <li key={match.id} className="stage__row">
                      {canManage ? (
                        <button
                          type="button"
                          className="stage__match"
                          aria-label={`Editar partido ${matchTag(match)}`}
                          onClick={() => setEditing({ match })}
                        >
                          {groupRowBody(match)}
                        </button>
                      ) : (
                        <span className="stage__match stage__match--static">
                          {groupRowBody(match)}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )
          })}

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
                  <span className="node__head-title">{nodeLabel(match)}</span>
                  {capSwitch(match)}
                </div>

                {(['home', 'away'] as Side[]).map((side) => slotNode(match, side))}
              </div>
            )
          })}

          {looseCustom.map((match) => {
            const point = position(match)
            const title = `${matchTag(match)} · ${customTitle(match)}`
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
                  {capSwitch(match)}
                  {canManage ? (
                    <button
                      type="button"
                      className="node__action"
                      aria-label={`Editar partido ${matchTag(match)}`}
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
            lo que se ve, que es lo único que hay en un mapa sin cajas. */}
        {!hasBoxes ? (
          <p className="board__empty">
            {canManage
              ? 'Todavía no hay partidos. Agregá el primero.'
              : 'Todavía no hay partidos.'}
          </p>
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
          matches={list}
          groups={groups}
          defaultRound={nextRound}
          defaultGroupId={editing.groupId}
          onSaved={(message) => {
            setEditing(null)
            notice.announce({ tone: 'success', message })
          }}
          onClose={() => setEditing(null)}
        />
      ) : null}

      {teamDialog ? (
        <TeamQuickDialog
          tournamentId={tournamentId}
          onSaved={() => {
            setTeamDialog(false)
            notice.announce({ tone: 'success', message: 'Equipo agregado.' })
          }}
          onClose={() => setTeamDialog(false)}
        />
      ) : null}

      {editingGroup ? (
        <CustomGroupDialog
          tournamentId={tournamentId}
          group={editingGroup.group}
          // La caja nueva nace debajo de las que ya están: se ve dónde apareció y no tapa nada.
          defaultPosition={{ x: 40, y: 40 + groups.length * 220 }}
          onSaved={(message) => {
            setEditingGroup(null)
            notice.announce({ tone: 'success', message })
          }}
          onClose={() => setEditingGroup(null)}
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
  if (match.phase === 'custom') return `${matchTag(match)} · ${customTitle(match)}`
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

/** El mapa se apoya en el torneo: si la base se reinició, la página quedó huérfana. */
function savePositionsErrorMessage(failure: unknown): string {
  const code = (failure as { code?: string })?.code
  if (code === 'KR007') {
    return 'El torneo ya no existe: puede que la base se haya reiniciado. Recargá la página.'
  }
  return 'No pudimos guardar el recorrido del mapa.'
}
