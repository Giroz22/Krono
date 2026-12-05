import { useState } from 'react'
import { useParams } from '@tanstack/react-router'
import { useMutation, useQuery } from '@tanstack/react-query'
import { CalendarClock, Pencil } from 'lucide-react'
import { ActionFeedback, useFeedback } from '@/components/ActionFeedback'
import { BackButton } from '@/components/BackButton'
import { Dialog } from '@/components/Dialog'
import { LoadingPanel, StatePanel } from '@/components/StatePanel'
import { CapColorSwatch, CapColorSwitch, capSwitchLabel, oppositeSide, whiteSideOf } from '@/features/tournaments/capColor'
import { MatchLivePanel } from '@/features/tournaments/MatchLivePanel'
import { matchStatus, matchStatusLabel, matchStatusTone, startHint } from '@/features/tournaments/matchStatus'
import {
  matchesOverviewQuery,
  setMatchWhiteSide,
  updateMatchSchedule,
  whiteSideErrorMessage,
} from '@/features/tournaments/overview'
import { tournamentCourtsQuery } from '@/features/tournaments/schedule'
import { teamsQuery } from '@/features/tournaments/teams'
import { tournamentBySlugQuery } from '@/features/tournaments/tournamentDetail'
import { scheduleTimeLabel } from '@/lib/labels'
import { useNow } from '@/lib/useNow'
import { TriangleAlert, CalendarX } from 'lucide-react'

/**
 * Página del partido: la mesa lo opera acá.
 *
 * El reloj y los eventos necesitan lugar y foco; una ventana encima de la lista no alcanza. Por eso
 * el partido tiene su propia página y la **programación** se edita en una ventana desde acá.
 * Quien no es mesa ve el mismo partido, sin controles.
 */
export function PanelMatchPage() {
  const { slug, matchId } = useParams({ from: '/panel/torneos/$slug/partidos/$matchId' })
  const tournament = useQuery(tournamentBySlugQuery(slug))
  // La vista de partidos ya trae el reloj deducido y la hora de la sede convertida a instante: es la
  // misma fila que usa la tabla del torneo, así que las dos pantallas no pueden decir cosas distintas.
  const matches = useQuery(matchesOverviewQuery(tournament.data?.id ?? ''))
  const teams = useQuery(teamsQuery(tournament.data?.id ?? ''))
  const courts = useQuery(tournamentCourtsQuery(tournament.data?.id ?? ''))
  const [scheduling, setScheduling] = useState(false)
  const notice = useFeedback()

  const match = (matches.data ?? []).find((item) => item.id === matchId) ?? null
  const teamList = teams.data ?? []
  const home = teamList.find((team) => team.id === match?.home_team_id) ?? null
  const away = teamList.find((team) => team.id === match?.away_team_id) ?? null
  const courtName =
    (courts.data ?? []).find((court) => court.id === match?.court_id)?.name ?? null
  // El estado del partido late con el reloj: la hora llega aunque nadie toque nada.
  const now = useNow(1_000)
  const status = match ? matchStatus(match, now) : null
  const hint = match ? startHint(match, now) : null
  const canScore =
    tournament.data?.my_role === 'owner' ||
    tournament.data?.my_role === 'admin' ||
    tournament.data?.my_role === 'scorer' ||
    tournament.data?.my_role === 'platform_admin'

  // Cambiar el gorro es administrar el partido, no operarlo: el anotador lleva el reloj y el
  // marcador, pero el color lo decide quien organiza el torneo antes de que ruede la pelota.
  const canManageCaps =
    tournament.data?.my_role === 'owner' ||
    tournament.data?.my_role === 'admin' ||
    tournament.data?.my_role === 'platform_admin'
  // El partido en juego conserva el color que está usando en la cancha; terminado se corrige y
  // antes de arrancar se arma. La base aplica la misma regla (`KR051` fuera de `idle`/`finished`).
  const canSwitchCaps =
    canManageCaps &&
    (match?.clock_state === 'idle' || match?.clock_state === 'finished')

  const save = useMutation({
    mutationFn: (value: string) => updateMatchSchedule(matchId, value),
    onSuccess: () => {
      setScheduling(false)
      void matches.refetch()
      notice.announce({ tone: 'success', message: 'Partido programado.' })
    },
    onError: () => notice.announce({ tone: 'error', message: 'No pudimos programar el partido.' }),
  })

  const swapCaps = useMutation({
    mutationFn: (whiteSide: 'home' | 'away') => setMatchWhiteSide(matchId, whiteSide),
    onSuccess: () => {
      void matches.refetch()
      notice.announce({ tone: 'success', message: 'Gorros cambiados.' })
    },
    onError: (failure) =>
      notice.announce({ tone: 'error', message: whiteSideErrorMessage(failure) }),
  })

  // La mesa vuelve a la lista de partidos, que es de donde se entra al partido.
  const back = (
    <BackButton
      variant="page"
      fallback={{
        to: '/panel/torneos/$slug',
        params: { slug },
        search: { seccion: 'partidos' },
      }}
    />
  )

  if (tournament.isPending || matches.isPending) {
    return (
      <div>
        {back}
        <div className="mt-4">
          <LoadingPanel label="Cargando el partido…" />
        </div>
      </div>
    )
  }

  if (tournament.isError || !tournament.data || matches.isError) {
    return (
      <div>
        {back}
        <div className="mt-4">
          <StatePanel
            icon={TriangleAlert}
            label="Error"
            title="No pudimos cargar el partido."
            action={
              <button type="button" className="control" onClick={() => void matches.refetch()}>
                Reintentar
              </button>
            }
          />
        </div>
      </div>
    )
  }

  if (!match) {
    return (
      <div>
        {back}
        <div className="mt-4">
          <StatePanel
            icon={CalendarX}
            label="Partido"
            title="No encontramos ese partido."
          />
        </div>
      </div>
    )
  }

  return (
    <div>
      {back}

      <div className="mt-3 flex flex-wrap items-start justify-between gap-3">
        <h1 className="screen-title rise">
          <CapColorSwatch side="home" whiteSide={match.white_side} size={12} />
          {home?.name ?? 'Local'} <span className="text-frost-dim">—</span>{' '}
          <CapColorSwatch side="away" whiteSide={match.white_side} size={12} />
          {away?.name ?? 'Visitante'}
        </h1>
        <div className="flex items-center gap-1">
          {canSwitchCaps ? (
            <CapColorSwitch
              variant="action"
              label={capSwitchLabel(
                { home: home?.name, away: away?.name },
                match.white_side,
              )}
              busy={swapCaps.isPending}
              onSwitch={() => swapCaps.mutate(oppositeSide(whiteSideOf(match.white_side)))}
            />
          ) : null}
          {canScore ? (
            <button
              type="button"
              className="icon-action"
              aria-label="Programar partido"
              title="Programar partido"
              onClick={() => setScheduling(true)}
            >
              <Pencil aria-hidden className="icon" size={16} />
            </button>
          ) : null}
        </div>
      </div>

      <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-frost-dim">
        <CalendarClock aria-hidden className="icon" size={14} />
        {scheduleTimeLabel(match.scheduled_at)}
        {courtName ? <span className="text-frost">· {courtName}</span> : null}
        {status ? (
          <span className={matchStatusTone(status)}>
            · {matchStatusLabel(status)}
            {hint ? <span className="text-frost-dim"> · {hint}</span> : null}
          </span>
        ) : null}
      </p>

      <div className="panel mt-6 px-5 py-6 sm:px-7">
        <MatchLivePanel
          match={match}
          home={home}
          away={away}
          canScore={canScore}
          teams={[home, away].filter((team): team is NonNullable<typeof team> => team !== null)}
          timeoutsPerPeriod={tournament.data.timeouts_per_period}
          timeoutSeconds={tournament.data.timeout_seconds}
        />
      </div>

      {scheduling ? (
        <ScheduleDialog
          current={match.scheduled_at}
          busy={save.isPending}
          onSave={(value) => save.mutate(value)}
          onClose={() => setScheduling(false)}
        />
      ) : null}

      <ActionFeedback feedback={notice.feedback} onDismiss={notice.clear} />
    </div>
  )
}

/** Programar fecha y hora del partido, en una ventana. */
function ScheduleDialog({
  current,
  busy,
  onSave,
  onClose,
}: {
  current: string | null
  busy: boolean
  onSave: (value: string) => void
  onClose: () => void
}) {
  // El horario es hora de sede: va y vuelve tal cual, sin pasar por un huso.
  const initial = current ? current.replace(' ', 'T').slice(0, 16) : ''
  const [value, setValue] = useState(initial)

  return (
    <Dialog title="Programar partido" onClose={onClose}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault()
          if (value === '') return
          onSave(value.length === 16 ? `${value}:00` : value)
        }}
      >
        <label className="field">
          <span className="label">Fecha y hora</span>
          <input
            type="datetime-local"
            className="field-input"
            value={value}
            onChange={(event) => setValue(event.target.value)}
            disabled={busy}
          />
        </label>
        <div className="flex items-center gap-3">
          <button type="submit" className="control-primary" disabled={busy || value === ''}>
            {busy ? 'Guardando…' : 'Guardar'}
          </button>
          <button type="button" className="control-quiet" onClick={onClose}>
            Cancelar
          </button>
        </div>
      </form>
    </Dialog>
  )
}
