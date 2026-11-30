import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { GitBranch, GripVertical, ListTree } from 'lucide-react'
import { ActionFeedback, useFeedback } from '@/components/ActionFeedback'
import { matchesQuery, swapMatchTeams, type Match, type MatchSide } from './fixture'
import { teamsQuery } from './teams'

type Side = MatchSide

/**
 * Fixture del torneo en el detalle: grupos, round robin y cuadro de playoff.
 *
 * Es de **solo lectura** para jugadores y externos. Quien administra el torneo puede **mover un
 * equipo** a otra casilla del mismo torneo: se arrastra con el mouse o se toca un equipo y después
 * el otro —lo segundo es lo que hace la acción posible con teclado y en el teléfono—. El servidor
 * intercambia los dos equipos de forma atómica, así que un arrastre mal soltado no borra a nadie
 * del cuadro.
 *
 * Los lados que no son equipos (una siembra como `1º Grupo A`, o el ganador de otro partido) no se
 * arrastran: se resuelven con la tabla y los resultados, no con el mouse.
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
  const [picked, setPicked] = useState<{ match: string; side: Side } | null>(null)
  const notice = useFeedback()
  const teams = useQuery(teamsQuery(tournamentId))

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

  function teamName(id: string | null): string | null {
    return id ? (names.get(id) ?? null) : null
  }

  if (query.isPending || query.isError || matches.length === 0) return null

  const groups = [...new Set(matches.filter((m) => m.phase === 'group').map((m) => m.group_name))]
  const playoff = matches.filter((m) => m.phase === 'playoff')
  const roundRobin = matches.filter((m) => m.phase === 'round_robin')

  /** Nombre corto de un cruce, para citarlo desde otro ("Ganador Semifinal 1"). */
  function shortName(match: Match): string {
    if (match.phase !== 'playoff') return `Fecha ${match.round}`
    const last = Math.max(...playoff.map((m) => m.round))
    if (match.round === last) return 'Final'
    if (match.round === last - 1) return `Semifinal ${match.slot}`
    if (match.round === last - 2) return `Cuarto ${match.slot}`
    return `Ronda ${match.round} · ${match.slot}`
  }

  function roundName(round: number): string {
    const last = Math.max(...playoff.map((m) => m.round))
    if (round === last) return 'Final'
    if (round === last - 1) return 'Semifinales'
    if (round === last - 2) return 'Cuartos'
    return `Ronda ${round}`
  }

  function pick(match: Match, side: Side) {
    if (!canManage) return
    if (!teamName(side === 'home' ? match.home_team_id : match.away_team_id)) return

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

  return (
    <section aria-labelledby="torneo-fixture" className="mt-10">
      <h2 id="torneo-fixture" className="label flex items-center gap-2">
        <ListTree aria-hidden className="icon" size={14} />
        Fixture
        <span className="text-gold">{matches.length}</span>
      </h2>

      <hr className="rule mt-3" />

      {groups.length > 0
        ? groups.map((group) => (
            <GroupTable
              key={group}
              title={`Grupo ${group}`}
              matches={matches.filter((m) => m.phase === 'group' && m.group_name === group)}
              renderSide={(match, side) => sideContent(match, side)}
              onPick={canManage ? pick : undefined}
              picked={picked}
            />
          ))
        : null}

      {roundRobin.length > 0 ? (
        <GroupTable
          title="Todos contra todos"
          matches={roundRobin}
          renderSide={(match, side) => sideContent(match, side)}
          onPick={canManage ? pick : undefined}
          picked={picked}
        />
      ) : null}

      {playoff.length > 0 ? (
        <div className="mt-6">
          <p className="label flex items-center gap-2">
            <GitBranch aria-hidden className="icon" size={14} />
            Playoff
          </p>
          <div className="bracket mt-3">
            {[...new Set(playoff.map((m) => m.round))]
              .sort((a, b) => a - b)
              .map((round) => (
                <div key={round} className="bracket__round">
                  <p className="label text-frost-dim">{roundName(round)}</p>
                  <div className="bracket__matches">
                    {playoff
                      .filter((m) => m.round === round)
                      .sort((a, b) => a.slot - b.slot)
                      .map((match) => (
                        <div key={match.id} className="bracket__match">
                          {(['home', 'away'] as Side[]).map((side) => (
                            <Slot
                              key={side}
                              text={sideContent(match, side)}
                              picked={picked?.match === match.id && picked.side === side}
                              movable={
                                canManage &&
                                Boolean(side === 'home' ? match.home_team_id : match.away_team_id)
                              }
                              onClick={() => pick(match, side)}
                              onSwap={(fromSide) =>
                                swap.mutate({
                                  from: byId.get(match.id)!,
                                  fromSide,
                                  to: match,
                                  toSide: side,
                                })
                              }
                              matchId={match.id}
                              side={side}
                            />
                          ))}
                        </div>
                      ))}
                  </div>
                </div>
              ))}
          </div>
        </div>
      ) : null}

      <ActionFeedback feedback={notice.feedback} onDismiss={notice.clear} />
    </section>
  )
}

/** Tabla de una fase por fechas: una fila por ronda y los cruces en línea. */
function GroupTable({
  title,
  matches,
  renderSide,
  onPick,
  picked,
}: {
  title: string
  matches: Match[]
  renderSide: (match: Match, side: Side) => string
  onPick?: (match: Match, side: Side) => void
  picked: { match: string; side: Side } | null
}) {
  const rounds = [...new Set(matches.map((m) => m.round))].sort((a, b) => a - b)

  return (
    <div className="mt-6">
      <p className="label text-frost-dim">{title}</p>
      <div className="mt-2 flex flex-col gap-3">
        {rounds.map((round) => (
          <div key={round} className="flex flex-wrap items-start gap-x-8 gap-y-2">
            <p className="w-16 shrink-0 pt-2 text-xs text-frost-dim">Fecha {round}</p>
            <div className="flex flex-1 flex-wrap gap-x-8 gap-y-2">
              {matches
                .filter((m) => m.round === round)
                .sort((a, b) => a.slot - b.slot)
                .map((match) => (
                  // Un cruce es una línea: local a la izquierda, visitante a la derecha. Apilarlos
                  // hacía que dos cruces seguidos se leyeran como una tabla de cuatro equipos.
                  <div key={match.id} className="flex min-w-[16rem] items-center gap-1">
                    <Slot
                      text={renderSide(match, 'home')}
                      picked={picked?.match === match.id && picked.side === 'home'}
                      movable={Boolean(onPick) && Boolean(match.home_team_id)}
                      onClick={() => onPick?.(match, 'home')}
                      onSwap={() => undefined}
                      matchId={match.id}
                      side="home"
                    />
                    <span aria-hidden className="text-xs text-frost-dim">
                      —
                    </span>
                    <Slot
                      text={renderSide(match, 'away')}
                      picked={picked?.match === match.id && picked.side === 'away'}
                      movable={Boolean(onPick) && Boolean(match.away_team_id)}
                      onClick={() => onPick?.(match, 'away')}
                      onSwap={() => undefined}
                      matchId={match.id}
                      side="away"
                    />
                  </div>
                ))}
            </div>
          </div>
        ))}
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
  onSwap,
  matchId,
  side,
}: {
  text: string
  picked: boolean
  /** Solo un equipo explícito y una sesión que administra el torneo se puede mover. */
  movable: boolean
  onClick: () => void
  onSwap: (fromSide: Side) => void
  matchId: string
  side: Side
}) {
  // Sin movimiento, la casilla es texto: un botón que no hace nada miente sobre lo que se puede.
  if (!movable) {
    return <span className="slot slot--static">{text}</span>
  }

  return (
    <button
      type="button"
      className="slot"
      data-picked={picked ? 'true' : undefined}
      data-draggable="true"
      aria-pressed={picked}
      title="Elegí para mover"
      draggable
      onClick={onClick}
      onDragStart={(event) => {
        event.dataTransfer.setData('text/plain', `${matchId}:${side}`)
        event.dataTransfer.effectAllowed = 'move'
      }}
      onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => {
        event.preventDefault()
        const raw = event.dataTransfer.getData('text/plain')
        const [fromMatch, fromSide] = raw.split(':')
        if (fromSide !== 'home' && fromSide !== 'away') return
        if (fromMatch === matchId && fromSide === side) return
        onSwap(fromSide)
      }}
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
