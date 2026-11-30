import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { GripVertical, ListTree, Maximize2, X } from 'lucide-react'
import { ActionFeedback, useFeedback } from '@/components/ActionFeedback'
import { matchesQuery, swapMatchTeams, type Match, type MatchSide } from './fixture'
import { teamsQuery } from './teams'

type Side = MatchSide

/**
 * Fixture del torneo en una **ventana propia** sobre el detalle.
 *
 * El cuadro es un mapa, no una tabla: vive en una ventana que se puede **arrastrar con el mouse**
 * (o con el dedo) para recorrerlo, porque un torneo completo —grupos y playoff— no entra en el
 * ancho de una columna. Adentro se ve el flujo entero: los grupos a la izquierda y las rondas del
 * playoff hacia la derecha, en el orden en que se juegan.
 *
 * Para quien administra el torneo, un equipo se mueve **tocando dos casillas**: se elige una y
 * después la otra. El arrastre del mouse está reservado para recorrer el mapa; mover equipos con
 * el mouse y a la vez recorrer el mapa con el mouse sería el mismo gesto haciendo dos cosas.
 */
export function TournamentFixture({
  tournamentId,
  canManage,
}: {
  tournamentId: string
  canManage: boolean
}) {
  const queryClient = useQueryClient()
  const query = useQuery(matchesQuery(tournamentId))
  const teams = useQuery(teamsQuery(tournamentId))
  const [open, setOpen] = useState(false)
  const [picked, setPicked] = useState<{ match: string; side: Side } | null>(null)
  const notice = useFeedback()
  const panelRef = useRef<HTMLDivElement>(null)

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

  const matches = query.data ?? []
  const byId = new Map(matches.map((match) => [match.id, match]))
  const names = new Map((teams.data ?? []).map((team) => [team.id, team.name]))

  if (query.isPending || query.isError || matches.length === 0) return null

  const groups = [...new Set(matches.filter((m) => m.phase === 'group').map((m) => m.group_name))]
  const playoff = matches.filter((m) => m.phase === 'playoff')
  const roundRobin = matches.filter((m) => m.phase === 'round_robin')
  const lastRound = playoff.length > 0 ? Math.max(...playoff.map((m) => m.round)) : 0

  function teamName(id: string | null): string | null {
    return id ? (names.get(id) ?? null) : null
  }

  /** Nombre corto de un cruce, para citarlo desde otro ("Ganador Semifinal 1"). */
  function shortName(match: Match): string {
    if (match.phase !== 'playoff') return `Fecha ${match.round}`
    if (match.round === lastRound) return 'Final'
    if (match.round === lastRound - 1) return `Semifinal ${match.slot}`
    if (match.round === lastRound - 2) return `Cuarto ${match.slot}`
    return `Ronda ${match.round} · ${match.slot}`
  }

  function roundName(round: number): string {
    if (round === lastRound) return 'Final'
    if (round === lastRound - 1) return 'Semifinales'
    if (round === lastRound - 2) return 'Cuartos'
    return `Ronda ${round}`
  }

  function sideContent(match: Match, side: Side): string {
    const teamId = side === 'home' ? match.home_team_id : match.away_team_id
    const label = side === 'home' ? match.home_label : match.away_label
    const sourceId = side === 'home' ? match.home_source_match_id : match.away_source_match_id
    if (teamId) return teamName(teamId) ?? 'Equipo'
    if (label) return label
    if (sourceId) {
      const source = byId.get(sourceId)
      return source ? `Ganador ${shortName(source)}` : 'Por definir'
    }
    return 'Por definir'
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

  function renderSlot(match: Match, side: Side) {
    return (
      <Slot
        text={sideContent(match, side)}
        picked={picked?.match === match.id && picked.side === side}
        movable={
          canManage && Boolean(side === 'home' ? match.home_team_id : match.away_team_id)
        }
        onClick={() => pick(match, side)}
      />
    )
  }

  function renderMatchRow(match: Match) {
    return (
      <div key={match.id} className="fixture-row">
        {renderSlot(match, 'home')}
        <span aria-hidden className="text-xs text-frost-dim">
          —
        </span>
        {renderSlot(match, 'away')}
      </div>
    )
  }

  function renderRounds(list: Match[]) {
    const rounds = [...new Set(list.map((m) => m.round))].sort((a, b) => a - b)
    return (
      <div className="flex flex-col gap-4">
        {rounds.map((round) => (
          <div key={round} className="flex flex-col gap-1">
            <p className="label text-frost-dim">Fecha {round}</p>
            {list
              .filter((m) => m.round === round)
              .sort((a, b) => a.slot - b.slot)
              .map(renderMatchRow)}
          </div>
        ))}
      </div>
    )
  }

  const body = (
    <div className="flex items-stretch gap-10">
      {groups.map((group) => (
        <div key={group} className="fixture-group">
          <p className="label">Grupo {group}</p>
          {renderRounds(matches.filter((m) => m.phase === 'group' && m.group_name === group))}
        </div>
      ))}

      {roundRobin.length > 0 ? (
        <div className="fixture-group">
          <p className="label">Todos contra todos</p>
          {renderRounds(roundRobin)}
        </div>
      ) : null}

      {playoff.length > 0 ? (
        <>
          <div aria-hidden className="fixture-arrow">
            →
          </div>
          {[...new Set(playoff.map((m) => m.round))]
            .sort((a, b) => a - b)
            .map((round) => (
              <div key={round} className="bracket__round">
                <p className="label">{roundName(round)}</p>
                <div className="bracket__matches">
                  {playoff
                    .filter((m) => m.round === round)
                    .sort((a, b) => a.slot - b.slot)
                    .map((match) => (
                      <div key={match.id} className="bracket__match">
                        {renderSlot(match, 'home')}
                        {renderSlot(match, 'away')}
                      </div>
                    ))}
                </div>
              </div>
            ))}
        </>
      ) : null}
    </div>
  )

  return (
    <section aria-labelledby="torneo-fixture" className="mt-10">
      <div className="flex items-center justify-between gap-4">
        <h2 id="torneo-fixture" className="label flex items-center gap-2">
          <ListTree aria-hidden className="icon" size={14} />
          Fixture
          <span className="text-gold">{matches.length}</span>
        </h2>
        <button
          type="button"
          className="icon-action"
          aria-label="Abrir el mapa del torneo"
          title="Abrir el mapa del torneo"
          onClick={() => setOpen(true)}
        >
          <Maximize2 aria-hidden className="icon" size={16} />
        </button>
      </div>

      <hr className="rule mt-3" />

      <p className="mt-4 text-sm text-frost-dim">
        {matches.length} partidos · {groups.length > 0 ? `${groups.length} grupos` : 'una fase'}
        {playoff.length > 0 ? ' y playoff' : ''}
      </p>

      <ActionFeedback feedback={notice.feedback} onDismiss={notice.clear} />

      {open
        ? createPortal(
            <FixtureDialog
              onClose={() => {
                setOpen(false)
                setPicked(null)
              }}
              panelRef={panelRef}
            >
              {body}
            </FixtureDialog>,
            document.body,
          )
        : null}
    </section>
  )
}

/** Ventana del mapa: cabecera con la salida, lienzo con arrastre para recorrerlo. */
function FixtureDialog({
  onClose,
  panelRef,
  children,
}: {
  onClose: () => void
  panelRef: React.RefObject<HTMLDivElement | null>
  children: React.ReactNode
}) {
  const canvasRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.stopPropagation()
        onClose()
      }
    }
    document.addEventListener('keydown', onKeyDown)
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      document.body.style.overflow = previous
    }
  }, [onClose])

  // Recorrer el mapa: el arrastre mueve el scroll del lienzo, no los equipos.
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    let dragging = false
    let startX = 0
    let startY = 0
    let scrollLeft = 0
    let scrollTop = 0

    function onPointerDown(event: PointerEvent) {
      // Solo el fondo del lienzo: tocar un equipo sigue siendo elegir un equipo.
      if (event.target instanceof Element && event.target.closest('.slot')) return
      dragging = true
      startX = event.clientX
      startY = event.clientY
      scrollLeft = canvas!.scrollLeft
      scrollTop = canvas!.scrollTop
      // La captura es una comodidad: si el puntero no la admite, el arrastre sigue igual.
      try {
        canvas!.setPointerCapture(event.pointerId)
      } catch {
        /* sin captura, el movimiento se limita al lienzo */
      }
      canvas!.dataset.dragging = 'true'
    }

    function onPointerMove(event: PointerEvent) {
      if (!dragging) return
      event.preventDefault()
      canvas!.scrollLeft = scrollLeft - (event.clientX - startX)
      canvas!.scrollTop = scrollTop - (event.clientY - startY)
    }

    function onPointerUp(event: PointerEvent) {
      if (!dragging) return
      dragging = false
      try {
        canvas!.releasePointerCapture(event.pointerId)
      } catch {
        /* nada que liberar */
      }
      delete canvas!.dataset.dragging
    }

    canvas.addEventListener('pointerdown', onPointerDown)
    canvas.addEventListener('pointermove', onPointerMove)
    canvas.addEventListener('pointerup', onPointerUp)
    canvas.addEventListener('pointercancel', onPointerUp)
    return () => {
      canvas.removeEventListener('pointerdown', onPointerDown)
      canvas.removeEventListener('pointermove', onPointerMove)
      canvas.removeEventListener('pointerup', onPointerUp)
      canvas.removeEventListener('pointercancel', onPointerUp)
    }
  }, [])

  return (
    <div className="fixture-overlay" onClick={onClose}>
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label="Mapa del torneo"
        className="fixture-dialog"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="fixture-dialog__head">
          <p className="label">Mapa del torneo</p>
          <button
            type="button"
            className="icon-action"
            aria-label="Cerrar el mapa"
            onClick={onClose}
          >
            <X aria-hidden className="icon" size={16} />
          </button>
        </div>
        <div className="fixture-canvas" ref={canvasRef}>
          <div className="fixture-canvas__inner">{children}</div>
        </div>
        <p className="fixture-dialog__hint">Arrastrá para recorrer el mapa.</p>
      </div>
    </div>
  )
}

/** Una casilla del cruce: nombre del equipo, siembra o "Ganador …". */
function Slot({
  text,
  picked,
  movable,
  onClick,
}: {
  text: string
  picked: boolean
  /** Solo un equipo explícito, con permiso de administración, se puede mover. */
  movable: boolean
  onClick: () => void
}) {
  if (!movable) {
    return <span className="slot slot--static">{text}</span>
  }

  return (
    <button
      type="button"
      className="slot"
      data-picked={picked ? 'true' : undefined}
      aria-pressed={picked}
      title="Elegí para mover"
      onClick={onClick}
    >
      <GripVertical aria-hidden className="icon slot__grip" size={12} />
      {text}
    </button>
  )
}

function swapErrorMessage(failure: unknown): string {
  const code = (failure as { code?: string })?.code
  if (code === 'KR051') return 'El partido ya tiene resultado: no se puede cambiar el cruce.'
  if (code === 'KR053') return 'Ese movimiento dejaría un equipo enfrentado a sí mismo.'
  if (code === 'KR056') return 'Ese lado se resuelve con resultados, no se mueve a mano.'
  return 'No pudimos mover el equipo.'
}
