import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { Check, Inbox, TriangleAlert, X } from 'lucide-react'
import { ActionFeedback, useFeedback } from '@/components/ActionFeedback'
import { LoadingPanel, StatePanel } from '@/components/StatePanel'
import {
  inviteErrorMessage,
  myPlayerInvitesQuery,
  respondPlayerInvite,
  type PlayerInvite,
} from './invitations'

/**
 * Bandeja de invitaciones: filas del plantel que esperan la decisión de esta persona.
 *
 * La invitación existe porque nadie queda vinculado por decisión de otro (`SCOPE-V1` §10). La
 * pantalla muestra lo justo para decidir —qué torneo, qué equipo si ya lo tiene y con qué gorro si
 * ya lo tiene— y dos acciones: aceptar o rechazar. Al aceptar, la cuenta pasa a ser la dueña de esa
 * fila del plantel (y su categoría se completa si estaba vacía).
 */
export function MyInvitations({ profileId }: { profileId: string }) {
  const queryClient = useQueryClient()
  const query = useQuery(myPlayerInvitesQuery(profileId))
  const notice = useFeedback()

  const respond = useMutation({
    mutationFn: (input: { inviteId: string; accept: boolean }) =>
      respondPlayerInvite(input.inviteId, input.accept),
    onSuccess: (_data, input) => {
      void queryClient.invalidateQueries({ queryKey: myPlayerInvitesQuery(profileId).queryKey })
      void queryClient.invalidateQueries({ queryKey: ['panel', 'my-teams'] })
      void queryClient.invalidateQueries({ queryKey: ['panel', 'players'] })
      notice.announce({
        tone: 'success',
        message: input.accept ? 'Entraste al equipo.' : 'Rechazaste la invitación.',
      })
    },
    onError: (failure) =>
      notice.announce({ tone: 'error', message: inviteErrorMessage(failure) }),
  })

  if (query.isPending) return <LoadingPanel label="Cargando tus invitaciones…" />

  if (query.isError) {
    return (
      <StatePanel
        icon={TriangleAlert}
        label="Error"
        title="No pudimos cargar tus invitaciones."
        action={
          <button type="button" className="control" onClick={() => void query.refetch()}>
            Reintentar
          </button>
        }
      />
    )
  }

  const invites = query.data

  return (
    <section aria-labelledby="invitaciones-pendientes">
      <h2 id="invitaciones-pendientes" className="label flex items-center gap-2">
        <Inbox aria-hidden className="icon" size={14} />
        Pendientes
        <span className="text-gold">{invites.length}</span>
      </h2>
      <hr className="rule mt-3" />

      {invites.length === 0 ? (
        <div className="panel mt-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-4 px-5 py-5 sm:px-6">
          <p className="font-display text-lg font-semibold text-frost">
            No tenés invitaciones pendientes.
          </p>
          <Link to="/panel/equipos" className="link-quiet text-sm">
            Ver mis equipos
          </Link>
        </div>
      ) : (
        <ul className="mt-2">
          {invites.map((invite) => (
            <InviteRow
              key={invite.id}
              invite={invite}
              busy={respond.isPending}
              onRespond={(accept) => respond.mutate({ inviteId: invite.id, accept })}
            />
          ))}
        </ul>
      )}

      <ActionFeedback feedback={notice.feedback} onDismiss={notice.clear} />
    </section>
  )
}

function InviteRow({
  invite,
  busy,
  onRespond,
}: {
  invite: PlayerInvite
  busy: boolean
  onRespond: (accept: boolean) => void
}) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-emerald/10 py-3 last:border-b-0">
      <div className="min-w-0">
        <p className="text-sm text-frost">
          {invite.team_name ?? 'Sin equipo'} <span className="text-frost-dim">·</span>{' '}
          {invite.first_name}
          {invite.cap_number !== null ? (
            <>
              {' '}
              <span className="text-frost-dim">#{invite.cap_number}</span>
            </>
          ) : null}
        </p>
        <p className="note mt-0.5">{invite.tournament_name}</p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          className="control"
          onClick={() => onRespond(true)}
          disabled={busy}
        >
          <Check aria-hidden className="icon" size={16} />
          Aceptar
        </button>
        <button
          type="button"
          className="control-quiet"
          onClick={() => onRespond(false)}
          disabled={busy}
        >
          <X aria-hidden className="icon" size={16} />
          Rechazar
        </button>
      </div>
    </li>
  )
}
