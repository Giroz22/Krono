import { useRef, useState, type RefObject } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CalendarRange, TriangleAlert } from 'lucide-react'
import { ActionFeedback, useFeedback } from '@/components/ActionFeedback'
import { LoadingPanel, StatePanel } from '@/components/StatePanel'
import { StatusChip } from '@/components/StatusChip'
import { categoryLabel, dateRangeLabel } from '@/lib/labels'
import { translateAdminError } from './adminErrors'
import { adminKeys, adminTournamentsQuery, unpublishTournament, type AdminTournament } from './data'

/**
 * Torneos de toda la plataforma, incluidos borradores y privados.
 *
 * La única acción es *Despublicar*: pasa el torneo a borrador y lo saca de la vista pública, sin
 * borrar nada. Sobre un torneo que ya es borrador no hay nada que despublicar, así que el botón
 * queda deshabilitado con el motivo a la vista (no un botón muerto sin explicación).
 */
export function AdminTournaments() {
  const queryClient = useQueryClient()
  const query = useQuery(adminTournamentsQuery)
  const { feedback, announce, clear } = useFeedback()

  const [confirming, setConfirming] = useState<string | null>(null)
  const confirmButton = useRef<HTMLButtonElement | null>(null)

  const unpublish = useMutation({
    mutationFn: unpublishTournament,
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: adminKeys.tournaments }),
        queryClient.invalidateQueries({ queryKey: adminKeys.audit }),
        queryClient.invalidateQueries({ queryKey: adminKeys.publicTournaments }),
      ])
      announce({
        tone: 'success',
        message: 'El torneo pasó a borrador y dejó de ser visible al público.',
      })
    },
    onError: (error) => announce({ tone: 'error', message: translateAdminError(error).message }),
    onSettled: () => setConfirming(null),
  })

  function openConfirmation(tournamentId: string) {
    setConfirming(tournamentId)
    // El foco entra en la confirmación: quien navega con teclado no queda en un botón que ya no
    // corresponde pulsar.
    requestAnimationFrame(() => confirmButton.current?.focus())
  }

  function cancel(tournamentId: string) {
    setConfirming(null)
    requestAnimationFrame(() => {
      document.getElementById(`unpublish-${tournamentId}`)?.focus()
    })
  }

  if (query.isPending) return <LoadingPanel label="Cargando los torneos…" />

  if (query.isError) {
    return (
      <StatePanel
        icon={TriangleAlert}
        label="Error de conexión"
        title="No pudimos cargar los torneos."
        action={
          <button type="button" className="control" onClick={() => void query.refetch()}>
            Reintentar
          </button>
        }
      >
        La consulta a la base falló. Los torneos siguen guardados: esto es un problema de
        conexión.
      </StatePanel>
    )
  }

  if (query.data.length === 0) {
    return (
      <StatePanel
        icon={CalendarRange}
        label="Sin actividad"
        title="Todavía no hay torneos en la plataforma."
      >
        Cuando alguien cree un torneo va a aparecer acá, sea borrador o publicado, público o
        privado.
      </StatePanel>
    )
  }

  return (
    <div className="flex flex-col gap-5">
      <ActionFeedback feedback={feedback} onDismiss={clear} />

      <div className="panel overflow-hidden">
        <table className="data-table data-table--stack">
          <caption className="sr-only">
            Todos los torneos de la plataforma, con su estado y su visibilidad
          </caption>
          <thead>
            <tr>
              <th scope="col">Torneo</th>
              <th scope="col">Categoría</th>
              <th scope="col">Estado</th>
              <th scope="col">Visibilidad</th>
              <th scope="col">Fechas</th>
              <th scope="col" className="cell-end">
                Acción
              </th>
            </tr>
          </thead>
          <tbody>
            {query.data.map((tournament) => (
              <TournamentRow
                key={tournament.id}
                tournament={tournament}
                isConfirming={confirming === tournament.id}
                pending={unpublish.isPending && unpublish.variables === tournament.id}
                disabled={unpublish.isPending}
                confirmButtonRef={confirmButton}
                onAsk={() => openConfirmation(tournament.id)}
                onCancel={() => cancel(tournament.id)}
                onConfirm={() => unpublish.mutate(tournament.id)}
              />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function TournamentRow(props: {
  tournament: AdminTournament
  isConfirming: boolean
  pending: boolean
  disabled: boolean
  confirmButtonRef: RefObject<HTMLButtonElement | null>
  onAsk: () => void
  onCancel: () => void
  onConfirm: () => void
}) {
  const { tournament } = props
  const isDraft = tournament.status === 'draft'

  return (
    <>
      <tr>
        <th scope="row" className="cell-lead">
          <span className="block font-display text-base font-semibold leading-tight text-frost">
            {tournament.name}
          </span>
          {tournament.venue ? (
            <span className="note mt-1 block">{tournament.venue}</span>
          ) : null}
        </th>
        <td data-label="Categoría">{categoryLabel(tournament.category)}</td>
        <td data-label="Estado">
          <StatusChip status={tournament.status} />
        </td>
        <td data-label="Visibilidad">
          {tournament.is_public ? 'Público' : 'Solo staff'}
        </td>
        <td data-label="Fechas" className="cell-num">
          {dateRangeLabel(tournament.starts_on, tournament.ends_on)}
        </td>
        <td data-label="Acción" className="cell-end">
          {isDraft ? (
            <span className="note">Ya es borrador</span>
          ) : (
            <button
              type="button"
              id={`unpublish-${tournament.id}`}
              className="row-action"
              onClick={props.onAsk}
              disabled={props.disabled}
              aria-expanded={props.isConfirming}
            >
              Despublicar
            </button>
          )}
        </td>
      </tr>

      {props.isConfirming ? (
        <tr className="is-confirm">
          <td colSpan={6} className="cell-span">
            <div
              className="confirm-inline"
              role="group"
              aria-label={`Confirmar despublicar ${tournament.name}`}
            >
              <p className="note">
                <strong className="font-semibold text-frost">{tournament.name}</strong> pasa a
                borrador y deja de ser visible al público. No se borra: el fixture, los equipos y
                los resultados se conservan.
              </p>
              <div className="flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  ref={props.confirmButtonRef}
                  className="control"
                  onClick={props.onConfirm}
                  disabled={props.pending}
                  aria-busy={props.pending}
                >
                  {props.pending ? 'Despublicando…' : 'Confirmar despublicar'}
                </button>
                <button
                  type="button"
                  className="link-quiet text-sm"
                  onClick={props.onCancel}
                  disabled={props.pending}
                >
                  Cancelar
                </button>
              </div>
            </div>
          </td>
        </tr>
      ) : null}
    </>
  )
}
