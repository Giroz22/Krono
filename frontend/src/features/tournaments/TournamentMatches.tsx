import { useMemo, useState } from 'react'
import { Link } from '@tanstack/react-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Swords } from 'lucide-react'
import { ActionFeedback, useFeedback } from '@/components/ActionFeedback'
import { ListFilters } from '@/components/ListFilters'
import { scheduleTimeLabel } from '@/lib/labels'
import { matchesSearch } from '@/lib/search'
import { useNow } from '@/lib/useNow'
import { CapColorSwatch, CapColorSwitch, capSwitchLabel, oppositeSide, whiteSideOf } from './capColor'
import { clockLabel } from './liveMatch'
import { useTournamentMatchesRealtime } from './liveRealtime'
import { matchStatus, matchStatusLabel, matchStatusTone, startHint } from './matchStatus'
import {
  matchesOverviewQuery,
  setMatchWhiteSide,
  whiteSideErrorMessage,
  type MatchOverview,
} from './overview'
import { teamsQuery } from './teams'

/**
 * Partidos del torneo: la tabla completa. Cada fila lleva a la página del partido, donde la mesa lo
 * opera; el marcador y el reloj se ven ya en la tabla.
 *
 * Es una tabla y no una lista de renglones: cada columna dice qué dato se está mirando —el cruce, la
 * fase, el marcador, el estado y el horario—, que es lo que se compara de un partido a otro. El
 * dato principal de la fila es el enlace a su página, la única salida de la fila.
 *
 * Muestra lo que la base ya sabe: quién juega, en qué ronda, si está programado y —cuando la mesa
 * lo cargue— el resultado. El reloj y el marcador se refrescan por Realtime: la tabla escucha los
 * cambios del torneo en vez de consultar cada segundo (`docs/SCOPE-V1.md` §4.0).
 *
 * Mientras hay un partido corriendo, el reloj de esa fila **interpola** entre muestras igual que el
 * tablero: si no, la tabla y la franja *En vivo* de la ficha pública mostrarían dos tiempos distintos
 * del mismo partido.
 *
 * El estado de cada partido no se guarda: se deduce del reloj (`matchStatus`). Por eso la tabla late
 * aunque no pase nada en la cancha —un partido pasa de «programado» a «próximo a iniciar» porque
 * llegó la hora, no porque alguien lo tocó— y la columna dice también cuánto falta o cuánto atraso
 * lleva.
 *
 * Cada lado lleva el color de su gorro. La mesa, además, puede invertirlo en un partido que todavía
 * no arrancó: la columna de intercambio existe solo en el panel y solo para quien administra.
 */
export function TournamentMatches({
  tournamentId,
  slug,
  scope = 'panel',
  custom = false,
  canManage = false,
}: {
  tournamentId: string
  /** Slug del torneo: cada fila lleva a la página del partido. */
  slug: string
  /**
   * Desde dónde se mira: la mesa entra a `/panel/...` (opera el partido) y el público a `/torneos/...`
   * (solo lo mira). Es la única diferencia entre las dos superficies, así que comparten componente.
   */
  scope?: 'panel' | 'public'
  /** Torneo de formato personalizado: los cruces se arman a mano, no se generan. */
  custom?: boolean
  /** Quien administra el torneo: puede invertir los gorros antes de que el partido arranque. */
  canManage?: boolean
}) {
  const matches = useQuery(matchesOverviewQuery(tournamentId))
  const teams = useQuery(teamsQuery(tournamentId))
  useTournamentMatchesRealtime(tournamentId)
  const queryClient = useQueryClient()
  const notice = useFeedback()
  // Búsqueda y filtros: se aplican sobre la tabla que ya está cargada, sin volver a consultar.
  const [search, setSearch] = useState('')
  const [teamFilter, setTeamFilter] = useState('')

  /**
   * Invertir los gorros es una corrección del partido y se revalida contra la misma vista que lee la
   * tabla: el círculo cambia en la fila, no en una copia local que después miente. La respuesta —o el
   * rechazo explicado— se anuncia con el aviso de la pantalla.
   */
  const caps = useMutation({
    mutationFn: (input: { id: string; whiteSide: 'home' | 'away' }) =>
      setMatchWhiteSide(input.id, input.whiteSide),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: matchesOverviewQuery(tournamentId).queryKey,
      })
      notice.announce({ tone: 'success', message: 'Gorros cambiados.' })
    },
    onError: (failure) =>
      notice.announce({ tone: 'error', message: whiteSideErrorMessage(failure) }),
  })

  const teamList = teams.data ?? []
  const names = useMemo(() => new Map(teamList.map((team) => [team.id, team.name])), [teamList])
  const list = matches.data ?? []
  const byId = new Map(list.map((match) => [match.id, match]))
  const anyRunning = list.some((match) => match.clock_state === 'running')
  // Con un partido en juego el reloj late al segundo; sin nada corriendo, cinco segundos alcanzan
  // para que el cronograma cambie de tramo cuando corresponde.
  const now = useNow(anyRunning ? 1_000 : 5_000)

  const sampledAt = matches.dataUpdatedAt
  const lastRound = list.some((match) => match.phase === 'playoff')
    ? Math.max(...list.filter((match) => match.phase === 'playoff').map((match) => match.round))
    : 0

  if (matches.isPending || matches.isError) return null

  const ordered = [...list].sort((a, b) => {
    const phase = phaseLabel(a).localeCompare(phaseLabel(b))
    return phase !== 0 ? phase : a.round - b.round || a.slot - b.slot
  })

  function side(match: MatchOverview, which: 'home' | 'away'): string {
    const teamId = which === 'home' ? match.home_team_id : match.away_team_id
    if (teamId) return names.get(teamId) ?? 'Equipo'
    // Un lado sin equipo dice de dónde sale: la posición de un grupo que la base ya resolvió en su
    // título, el ganador de otro cruce, o —sin origen— que todavía no se sabe.
    const groupTitle =
      which === 'home' ? match.home_source_group_title : match.away_source_group_title
    if (groupTitle) {
      const position =
        which === 'home' ? match.home_source_group_position : match.away_source_group_position
      return `${position ?? 1}º ${groupTitle}`
    }
    const label = which === 'home' ? match.home_label : match.away_label
    if (label) return label
    const sourceId = which === 'home' ? match.home_source_match_id : match.away_source_match_id
    const source = sourceId ? byId.get(sourceId) : null
    if (!source) return 'Por definir'
    const outcome = which === 'home' ? match.home_source_outcome : match.away_source_outcome
    return `${outcome === 'loser' ? 'Perdedor' : 'Ganador'} ${roundLabel(source, lastRound)}`
  }

  /**
   * El color se corrige antes de que el partido arranque y solo lo decide quien administra: es el
   * mismo corte que hace la base (`KR051`, `KR013`), para no ofrecer lo que va a fallar.
   */
  function capsEditable(match: MatchOverview): boolean {
    return (
      canManage &&
      match.clock_state === 'idle' &&
      (match.home_score ?? 0) === 0 &&
      (match.away_score ?? 0) === 0
    )
  }
  // La columna de intercambio existe si hay algo que intercambiar: en un torneo jugado no queda una
  // columna de huecos.
  const showCaps = list.some(capsEditable)

  // Un partido entra si el texto aparece en cualquiera de sus lados, en la fase o en el horario,
  // y si alguno de los dos equipos es el filtrado. Los cruces sin equipo se buscan por su origen
  // («1º Grupo A», «Ganador Semifinal 1»), que es el nombre que tienen en la tabla.
  const filtered = ordered.filter(
    (match) =>
      (teamFilter === '' ||
        match.home_team_id === teamFilter ||
        match.away_team_id === teamFilter) &&
      matchesSearch(
        search,
        side(match, 'home'),
        side(match, 'away'),
        stageLabel(match, lastRound),
        scheduleLabel(match),
      ),
  )

  return (
    <section aria-labelledby="torneo-partidos" className="mt-6">
      <div className="flex items-center justify-between gap-4">
        <h2 id="torneo-partidos" className="label flex items-center gap-2">
          <Swords aria-hidden className="icon" size={14} />
          Partidos
          <span className="text-gold" aria-label={`${filtered.length} de ${list.length}`}>
            {filtered.length}
          </span>
        </h2>
      </div>

      <hr className="rule mt-3" />

      {list.length === 0 ? (
        <p className="mt-4 text-sm text-frost-dim">
          {custom
            ? 'Todavía no hay partidos: se agregan desde la pestaña Fixture.'
            : 'Todavía no hay partidos: se generan con el fixture.'}
        </p>
      ) : (
        <>
          <ListFilters
            search={search}
            onSearch={setSearch}
            label="Buscar partido"
            results={filtered.length}
            total={list.length}
            filters={[
              {
                label: 'Equipo',
                value: teamFilter,
                emptyLabel: 'Todos los equipos',
                options: teamList.map((team) => ({ value: team.id, label: team.name })),
                onChange: setTeamFilter,
              },
            ]}
          />

          {filtered.length === 0 ? (
            <p className="mt-4 text-sm text-frost-dim">
              Ningún partido coincide con la búsqueda.{' '}
              <button
                type="button"
                className="link-quiet text-action text-sm"
                onClick={() => {
                  setSearch('')
                  setTeamFilter('')
                }}
              >
                Limpiar filtros
              </button>
            </p>
          ) : (
            <div className="panel mt-3 overflow-hidden">
              <table className="data-table data-table--stack data-table--center">
                <caption className="sr-only">
                  Partidos del torneo con su fase, el color de los gorros, el marcador, el estado y
                  el horario
                </caption>
                <thead>
                  <tr>
                    <th scope="col" className="cell-lead">
                      Partido
                    </th>
                    <th scope="col">Fase</th>
                    <th scope="col" className="cell-num cell-end">
                      Marcador
                    </th>
                    <th scope="col">Estado</th>
                    <th scope="col">Horario</th>
                    {showCaps ? (
                      <th scope="col" className="cell-end">
                        Gorros
                      </th>
                    ) : null}
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((match) => {
                    const live = match.clock_state === 'running' || match.clock_state === 'paused'
                    const status = matchStatus(match, now)
                    const hint = startHint(match, now)
                    const played =
                      (match.home_score ?? 0) + (match.away_score ?? 0) > 0 ||
                      match.clock_state === 'finished'
                    const pair = (
                      <>
                        {/* En el cuadro personalizado el número es la identidad del cruce: la mesa y el
                            mapa hablan de `#47`, no de una fecha con varias cruces adentro. */}
                        {match.phase === 'custom' && match.custom_number ? (
                          <span className="text-frost-dim">{`#${match.custom_number} · `}</span>
                        ) : null}
                        <CapColorSwatch side="home" whiteSide={match.white_side} />
                        {side(match, 'home')} <span className="text-frost-dim">—</span>{' '}
                        <CapColorSwatch side="away" whiteSide={match.white_side} />
                        {side(match, 'away')}
                      </>
                    )
                    const switchable = capsEditable(match)
                    return (
                      <tr key={match.id}>
                        <th scope="row" className="cell-lead">
                          {scope === 'public' ? (
                            <Link
                              to="/torneos/$slug/partidos/$matchId"
                              params={{ slug, matchId: match.id }}
                              className="table-lead-link row-link"
                            >
                              {pair}
                            </Link>
                          ) : (
                            <Link
                              to="/panel/torneos/$slug/partidos/$matchId"
                              params={{ slug, matchId: match.id }}
                              className="table-lead-link row-link"
                            >
                              {pair}
                            </Link>
                          )}
                        </th>
                        <td data-label="Fase">{stageLabel(match, lastRound)}</td>
                        {/* Marcador solo cuando hay algo que contar; si no, la raya del dato vacío. */}
                        <td data-label="Marcador" className="cell-num cell-end">
                          {played ? (
                            <span className="text-frost">
                              {match.home_score} — {match.away_score}
                            </span>
                          ) : (
                            <span className="text-frost-dim">—</span>
                          )}
                        </td>
                        <td data-label="Estado">
                          {live ? (
                            <span className="flex items-baseline gap-2">
                              <span className={matchStatusTone(status)}>
                                {matchStatusLabel(status)}
                              </span>
                              <span className="tabular-nums text-gold">
                                {clockLabel(rowElapsed(match, sampledAt, now))}
                              </span>
                            </span>
                          ) : (
                            <span className={matchStatusTone(status)}>
                              {matchStatusLabel(status)}
                              {hint ? (
                                <span className="text-frost-dim"> · {hint}</span>
                              ) : null}
                            </span>
                          )}
                        </td>
                        <td data-label="Horario">{scheduleLabel(match)}</td>
                        {showCaps ? (
                          // Apilada, una celda de acción sin acción no rotula nada: se marca vacía
                          // para que el rótulo no quede colgado en el teléfono.
                          <td
                            data-label="Gorros"
                            data-empty={switchable ? undefined : 'true'}
                            className="cell-end"
                          >
                            {switchable ? (
                              <CapColorSwitch
                                className="row-link-raise"
                                label={capSwitchLabel(
                                  { home: side(match, 'home'), away: side(match, 'away') },
                                  match.white_side,
                                )}
                                busy={caps.isPending}
                                onSwitch={() =>
                                  caps.mutate({
                                    id: match.id,
                                    whiteSide: oppositeSide(whiteSideOf(match.white_side)),
                                  })
                                }
                              />
                            ) : null}
                          </td>
                        ) : null}
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      <ActionFeedback feedback={notice.feedback} onDismiss={notice.clear} />
    </section>
  )
}

/** Tiempo de juego de la fila: la muestra del servidor más lo corrido desde que llegó. */
function rowElapsed(match: MatchOverview, sampledAt: number, now: number): number {
  const elapsed = match.elapsed_ms ?? 0
  if (match.clock_state !== 'running') return elapsed
  return elapsed + Math.max(0, now - sampledAt)
}

function phaseLabel(match: MatchOverview): string {
  if (match.phase === 'group') return 'Grupos'
  if (match.phase === 'playoff') return 'Playoff'
  if (match.phase === 'custom') return 'Personalizado'
  return 'Todos contra todos'
}

/** Fase y ronda en una celda: `Grupo A · Fecha 2`, `Playoff · Semifinal 1`, `Personalizado · Fecha 1`. */
function stageLabel(match: MatchOverview, lastRound: number): string {
  if (match.phase === 'playoff') {
    if (match.round === lastRound) return 'Playoff · Final'
    if (match.round === lastRound - 1) return `Playoff · Semifinal ${match.slot}`
    if (match.round === lastRound - 2) return `Playoff · Cuarto ${match.slot}`
    return `Playoff · Ronda ${match.round}`
  }
  // Un cruce personalizado no tiene serie: su fecha es todo lo que se puede decir de la etapa, y
  // decir «Todos contra todos» sería mentir sobre cómo se armó el cuadro. Si pertenece a un
  // agrupador, el nombre de la caja es el dato que lo ubica en el mapa.
  if (match.phase === 'custom') {
    const group = match.custom_group_title ? ` · ${match.custom_group_title}` : ''
    return `Personalizado${group} · Fecha ${match.round}`
  }
  const phase =
    match.phase === 'group'
      ? match.group_name
        ? `Grupo ${match.group_name}`
        : 'Grupos'
      : 'Todos contra todos'
  return `${phase} · Fecha ${match.round}`
}

/** Nombre corto del cruce, para citarlo desde el partido siguiente. */
function roundLabel(match: MatchOverview, lastRound: number): string {
  // El número del cruce es su nombre estable; el título lo vuelve legible en una mesa con varias
  // semifinales. `Ganador #4 · Semifinal 2` se lee igual en la tabla y en el mapa.
  if (match.phase === 'custom') {
    const tag = match.custom_number ? `#${match.custom_number}` : `Fecha ${match.round}`
    const title = match.title?.trim()
    return title ? `${tag} · ${title}` : tag
  }
  if (match.phase !== 'playoff') return `fecha ${match.round}`
  if (match.round === lastRound) return 'la final'
  if (match.round === lastRound - 1) return `Semifinal ${match.slot}`
  if (match.round === lastRound - 2) return `Cuarto ${match.slot}`
  return `ronda ${match.round} · ${match.slot}`
}

function scheduleLabel(match: MatchOverview): string {
  const when = scheduleTimeLabel(match.scheduled_at)
  if (!match.scheduled_at) return match.court_name ?? when
  return match.court_name ? `${when} · ${match.court_name}` : when
}
