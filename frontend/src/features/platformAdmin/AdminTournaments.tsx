import { useId, useState } from 'react'
import { Link } from '@tanstack/react-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CalendarRange, TriangleAlert } from 'lucide-react'
import { ActionFeedback, useFeedback } from '@/components/ActionFeedback'
import { LoadingPanel, StatePanel } from '@/components/StatePanel'
import { StatusChip } from '@/components/StatusChip'
import { categoryLabel, dateRangeLabel } from '@/lib/labels'
import { translateAdminError } from './adminErrors'
import {
  adminKeys,
  adminTournamentsQuery,
  deleteTournament,
  unpublishTournament,
  type AdminTournament,
} from './data'

type OpenAction = { kind: 'unpublish' | 'delete'; tournamentId: string } | null

/**
 * Torneos de toda la plataforma, incluidos borradores y privados.
 *
 * Dos acciones por fila, y las dos se confirman **adentro de la fila**, no en una ventana: la
 * persona sigue viendo el torneo que está por cambiar mientras decide.
 *
 * - *Despublicar* lo pasa a borrador y lo saca de la vista pública, sin borrar nada.
 * - *Eliminar* lo borra con todo lo que cuelga de él —equipos, plantel, fixture y resultados— y no
 *   se puede deshacer. Como convive con el botón de al lado, la confirmación **pide escribir el
 *   nombre del torneo**: un clic corrido no puede llevarse un torneo con resultados. Mismo criterio
 *   que el borrado de una cuenta (`DeleteAccountConfirm`).
 *
 * *Eliminar* aparece en **todos** los torneos, borradores incluidos: sobre un borrador no hay nada
 * que despublicar, pero sí algo que borrar. *Despublicar* solo aparece donde hay algo que hacer.
 *
 * El nombre es el link, y va al **detalle del panel** (`/panel/torneos/$slug`): el mismo destino que
 * abre la lista de *Torneos* del panel. Un administrador de plataforma administra cualquier torneo
 * (`app.can_manage_tournament`) y `my_tournaments` se lo muestra con el rol *Administración de
 * plataforma*, así que el link no depende de quién sea el dueño ni del estado: borrador, publicado
 * y privado abren igual. La ficha pública (`/torneos/$slug`) es la vista sin sesión y no es donde
 * se opera el torneo, así que no es el destino de esta tabla.
 */
export function AdminTournaments() {
  const queryClient = useQueryClient()
  const query = useQuery(adminTournamentsQuery)
  const { feedback, announce, clear } = useFeedback()

  const [open, setOpen] = useState<OpenAction>(null)

  /**
   * Las tres listas que cambian con cualquiera de las dos acciones: la del panel, la auditoría y la
   * portada pública. Se invalidan juntas para que la baja no quede a medias en la pantalla de al
   * lado.
   */
  async function refreshAffected() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: adminKeys.tournaments }),
      queryClient.invalidateQueries({ queryKey: adminKeys.audit }),
      queryClient.invalidateQueries({ queryKey: adminKeys.publicTournaments }),
    ])
  }

  const unpublish = useMutation({
    mutationFn: unpublishTournament,
    onSuccess: async () => {
      await refreshAffected()
      announce({
        tone: 'success',
        message: 'El torneo pasó a borrador y dejó de ser visible al público.',
      })
    },
    onError: (error) => announce({ tone: 'error', message: translateAdminError(error).message }),
    onSettled: () => setOpen(null),
  })

  const remove = useMutation({
    mutationFn: deleteTournament,
    onSuccess: async (_data, tournamentId) => {
      // El nombre se lee de la lista que todavía está en pantalla: cuando vuelva la consulta, la
      // fila ya no existe y el aviso diría «el torneo» sin decir cuál.
      const name = query.data?.find((tournament) => tournament.id === tournamentId)?.name
      await refreshAffected()
      announce({
        tone: 'success',
        message: name
          ? `Eliminamos el torneo ${name}. La acción quedó registrada en la auditoría.`
          : 'Eliminamos el torneo. La acción quedó registrada en la auditoría.',
      })
    },
    onError: (error) => announce({ tone: 'error', message: translateAdminError(error).message }),
    onSettled: () => setOpen(null),
  })

  function ask(next: Exclude<OpenAction, null>) {
    setOpen(next)
    // El foco entra en la confirmación, en su primer control: quien navega con teclado no queda en
    // un botón que ya no corresponde pulsar. En el borrado eso es el campo del nombre.
    requestAnimationFrame(() => {
      document
        .getElementById(`confirm-${next.tournamentId}`)
        ?.querySelector<HTMLElement>('input, button')
        ?.focus()
    })
  }

  function cancel() {
    const current = open
    setOpen(null)
    if (!current) return
    // Se vuelve al botón que abrió la confirmación, no al primero de la fila.
    requestAnimationFrame(() => {
      document.getElementById(`${current.kind}-${current.tournamentId}`)?.focus()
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
                Acciones
              </th>
            </tr>
          </thead>
          <tbody>
            {query.data.map((tournament) => (
              <TournamentRow
                key={tournament.id}
                tournament={tournament}
                open={open?.tournamentId === tournament.id ? open.kind : null}
                busy={unpublish.isPending || remove.isPending}
                pendingKind={
                  (unpublish.isPending && unpublish.variables === tournament.id && 'unpublish') ||
                  (remove.isPending && remove.variables === tournament.id && 'delete') ||
                  null
                }
                onAsk={ask}
                onCancel={cancel}
                onUnpublish={() => unpublish.mutate(tournament.id)}
                onDelete={() => remove.mutate(tournament.id)}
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
  open: 'unpublish' | 'delete' | null
  busy: boolean
  pendingKind: 'unpublish' | 'delete' | null
  onAsk: (next: Exclude<OpenAction, null>) => void
  onCancel: () => void
  onUnpublish: () => void
  onDelete: () => void
}) {
  const { tournament } = props
  const isDraft = tournament.status === 'draft'

  return (
    <>
      <tr>
        <th scope="row" className="cell-lead">
          {/* Un solo texto y un solo destino: el nombre es el link, sin una columna «Abrir» al
              lado. Mismo patrón que `/panel` (MyTournaments). */}
          <Link
            to="/panel/torneos/$slug"
            params={{ slug: tournament.slug }}
            className="row-link inline-flex min-h-[44px] items-center font-display text-base font-semibold leading-tight text-frost underline-offset-4 hover:text-neon hover:underline"
          >
            {tournament.name}
          </Link>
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
        <td data-label="Acciones" className="cell-end">
          <div className="flex flex-wrap items-center justify-start gap-2 sm:justify-end">
            {/* Sobre un borrador no hay nada que despublicar: el chip de la columna «Estado» ya
                lo dice, así que no se agrega una frase para explicar la ausencia. */}
            {isDraft ? null : (
              <button
                type="button"
                id={`unpublish-${tournament.id}`}
                className="row-action row-link-raise"
                onClick={() => props.onAsk({ kind: 'unpublish', tournamentId: tournament.id })}
                disabled={props.busy}
                aria-expanded={props.open === 'unpublish'}
              >
                Despublicar
              </button>
            )}
            <button
              type="button"
              id={`delete-${tournament.id}`}
              className="row-action row-link-raise"
              data-tone="danger"
              onClick={() => props.onAsk({ kind: 'delete', tournamentId: tournament.id })}
              disabled={props.busy}
              aria-expanded={props.open === 'delete'}
            >
              Eliminar
            </button>
          </div>
        </td>
      </tr>

      {props.open ? (
        <tr className="is-confirm">
          <td colSpan={6} className="cell-span">
            <div id={`confirm-${tournament.id}`}>
              {props.open === 'delete' ? (
                <DeleteTournamentConfirm
                  tournament={tournament}
                  pending={props.pendingKind === 'delete'}
                  onConfirm={props.onDelete}
                  onCancel={props.onCancel}
                />
              ) : (
                <div
                  className="confirm-inline"
                  role="group"
                  aria-label={`Confirmar despublicar ${tournament.name}`}
                >
                  <p className="note">
                    <strong className="font-semibold text-frost">{tournament.name}</strong> pasa a
                    borrador y deja de ser visible al público. No se borra: el fixture, los equipos
                    y los resultados se conservan.
                  </p>
                  <div className="flex flex-wrap items-center gap-4">
                    <button
                      type="button"
                      className="control"
                      onClick={props.onUnpublish}
                      disabled={props.pendingKind === 'unpublish'}
                      aria-busy={props.pendingKind === 'unpublish'}
                    >
                      {props.pendingKind === 'unpublish'
                        ? 'Despublicando…'
                        : 'Confirmar despublicar'}
                    </button>
                    <button
                      type="button"
                      className="link-quiet text-sm"
                      onClick={props.onCancel}
                      disabled={props.busy}
                    >
                      Cancelar
                    </button>
                  </div>
                </div>
              )}
            </div>
          </td>
        </tr>
      ) : null}
    </>
  )
}

/**
 * Confirmación del borrado de un torneo.
 *
 * Se escribe el nombre exacto: el botón de eliminar está al lado del de despublicar y un clic
 * corrido se llevaría equipos, plantel, fixture y resultados sin vuelta atrás. Escribir el nombre
 * obliga a mirar qué fila se está tocando. Mismo criterio que el email en `DeleteAccountConfirm`:
 * sin espacios de más y sin distinguir mayúsculas.
 */
export function DeleteTournamentConfirm(props: {
  tournament: AdminTournament
  pending: boolean
  onConfirm: () => void
  onCancel: () => void
}) {
  const [typed, setTyped] = useState('')
  const inputId = `delete-name-${useId()}`
  const hintId = `${inputId}-hint`
  const name = props.tournament.name.trim()
  const matches = name !== '' && typed.trim().toLowerCase() === name.toLowerCase()

  return (
    <div
      className="confirm-inline"
      role="group"
      aria-label={`Confirmar el borrado del torneo ${props.tournament.name}`}
    >
      <p className="note">
        Se borra{' '}
        <strong className="font-semibold text-frost">{props.tournament.name}</strong> con sus
        equipos, plantel, fixture y resultados.{' '}
        <strong className="font-semibold text-frost">Esta acción no se puede deshacer.</strong> La
        fila queda en la auditoría.
      </p>

      <div className="field max-w-md">
        <label htmlFor={inputId} className="label">
          Escribí el nombre del torneo para confirmar
        </label>
        <input
          id={inputId}
          className="field-input"
          type="text"
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
          autoComplete="off"
          spellCheck={false}
          autoCapitalize="none"
          disabled={props.pending}
          aria-describedby={hintId}
        />
        <p className="field-hint" id={hintId}>
          {typed !== '' && !matches ? 'El nombre no coincide todavía. ' : null}
          Nombre del torneo: {name}
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-4">
        <button
          type="button"
          className="control"
          data-tone="danger"
          onClick={props.onConfirm}
          disabled={!matches || props.pending}
          aria-busy={props.pending}
        >
          {props.pending ? 'Eliminando…' : 'Eliminar definitivamente'}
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
  )
}
