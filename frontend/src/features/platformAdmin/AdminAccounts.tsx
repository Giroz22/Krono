import { useId, useState } from 'react'
import { Link } from '@tanstack/react-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { TriangleAlert, Users } from 'lucide-react'
import { ActionFeedback, useFeedback } from '@/components/ActionFeedback'
import { LoadingPanel, StatePanel } from '@/components/StatePanel'
import { dayLabel } from '@/lib/labels'
import { translateAdminError } from './adminErrors'
import {
  adminKeys,
  deletePlatformAccount,
  grantPlatformAdmin,
  platformAccountsQuery,
  revokePlatformAdmin,
  type PlatformAccount,
} from './data'

type OpenAction = { kind: 'grant' | 'revoke' | 'delete'; accountId: string } | null

/**
 * Cuentas de la plataforma con las tres acciones del rol: otorgar, quitar y borrar.
 *
 * Las acciones que la base va a rechazar (cuenta propia, otra cuenta administradora, cuenta con
 * torneos propios) no se ofrecen: se muestran deshabilitadas con el motivo escrito. Un botón que
 * existe para fallar es peor que su ausencia, y el error `KR00x` se reserva para lo que no se
 * puede saber antes de intentarlo.
 */
export function AdminAccounts({ currentProfileId }: { currentProfileId: string }) {
  const queryClient = useQueryClient()
  const query = useQuery(platformAccountsQuery)
  const { feedback, announce, clear } = useFeedback()
  const [open, setOpen] = useState<OpenAction>(null)

  async function refreshOne(profileId: string) {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: adminKeys.accounts }),
      queryClient.invalidateQueries({ queryKey: adminKeys.audit }),
      queryClient.invalidateQueries({ queryKey: ['platform_admin', profileId] }),
    ])
  }

  function accountName(profileId: string | undefined): string {
    if (!profileId) return 'la cuenta'
    const found = query.data?.find((account) => account.id === profileId)
    return found ? found.display_name : 'la cuenta'
  }

  const grant = useMutation({
    mutationFn: grantPlatformAdmin,
    onSuccess: async (_data, profileId) => {
      await refreshOne(profileId)
      announce({ tone: 'success', message: `Le otorgamos el rol de administrador a ${accountName(profileId)}.` })
    },
    onError: (error) => announce({ tone: 'error', message: translateAdminError(error).message }),
    onSettled: () => setOpen(null),
  })

  const revoke = useMutation({
    mutationFn: revokePlatformAdmin,
    onSuccess: async (_data, profileId) => {
      await refreshOne(profileId)
      announce({ tone: 'success', message: `Le quitamos el rol de administrador a ${accountName(profileId)}.` })
    },
    onError: (error) => announce({ tone: 'error', message: translateAdminError(error).message }),
    onSettled: () => setOpen(null),
  })

  const remove = useMutation({
    mutationFn: deletePlatformAccount,
    onSuccess: async (_data, profileId) => {
      const email = query.data?.find((account) => account.id === profileId)?.email
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: adminKeys.accounts }),
        queryClient.invalidateQueries({ queryKey: adminKeys.audit }),
      ])
      announce({
        tone: 'success',
        message: email
          ? `Borramos la cuenta ${email}. La acción quedó registrada en la auditoría.`
          : 'Borramos la cuenta. La acción quedó registrada en la auditoría.',
      })
    },
    onError: (error) => announce({ tone: 'error', message: translateAdminError(error).message }),
    onSettled: () => setOpen(null),
  })

  function ask(next: Exclude<OpenAction, null>) {
    setOpen(next)
    requestAnimationFrame(() => {
      const container = document.getElementById(`confirm-${next.accountId}`)
      container?.querySelector<HTMLElement>('input, button')?.focus()
    })
  }

  function cancel(accountId: string) {
    setOpen(null)
    requestAnimationFrame(() => {
      document.getElementById(`account-action-${accountId}`)?.focus()
    })
  }

  if (query.isPending) return <LoadingPanel label="Cargando las cuentas…" />

  if (query.isError) {
    return (
      <StatePanel
        icon={TriangleAlert}
        label="Error de conexión"
        title="No pudimos cargar las cuentas."
        action={
          <button type="button" className="control" onClick={() => void query.refetch()}>
            Reintentar
          </button>
        }
      >
        La consulta a la base falló. Ninguna cuenta se modificó.
      </StatePanel>
    )
  }

  if (query.data.length === 0) {
    return (
      <StatePanel icon={Users} label="Sin actividad" title="No hay cuentas para mostrar.">
        Cuando alguien se registre, va a aparecer acá con su nombre visible, su email y la fecha de
        alta.
      </StatePanel>
    )
  }

  const busy = grant.isPending || revoke.isPending || remove.isPending
  const admins = query.data.filter((account) => account.is_platform_admin).length

  return (
    <div className="flex flex-col gap-5">
      <ActionFeedback feedback={feedback} onDismiss={clear} />

      <p className="note">
        {query.data.length} cuentas registradas · {admins}{' '}
        {admins === 1 ? 'administrador de plataforma' : 'administradores de plataforma'}
      </p>

      <div className="panel overflow-hidden">
        <table className="data-table data-table--stack">
          <caption className="sr-only">Cuentas registradas en la plataforma</caption>
          <thead>
            <tr>
              <th scope="col">Cuenta</th>
              <th scope="col">Alta</th>
              <th scope="col">Confirmación</th>
              {/* «Torneos» y no «Torneos propios»: el dato es una cifra y el rótulo largo se partía
                  en dos renglones, dejando la fila de encabezados más alta que el resto. */}
              <th scope="col">Torneos</th>
              <th scope="col">Rol</th>
              <th scope="col" className="cell-end">
                Acciones
              </th>
            </tr>
          </thead>
          <tbody>
            {query.data.map((account) => {
              const isSelf = account.id === currentProfileId
              const canDelete =
                !isSelf && !account.is_platform_admin && Number(account.tournaments_owned) === 0
              const openHere = open?.accountId === account.id ? open.kind : null

              return (
                <AccountRows
                  key={account.id}
                  account={account}
                  isSelf={isSelf}
                  canDelete={canDelete}
                  open={openHere}
                  busy={busy}
                  pendingAction={
                    (grant.isPending && grant.variables === account.id && 'grant') ||
                    (revoke.isPending && revoke.variables === account.id && 'revoke') ||
                    (remove.isPending && remove.variables === account.id && 'delete') ||
                    null
                  }
                  onAsk={ask}
                  onCancel={() => cancel(account.id)}
                  onGrant={() => grant.mutate(account.id)}
                  onRevoke={() => revoke.mutate(account.id)}
                  onDelete={() => remove.mutate(account.id)}
                />
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function AccountRows(props: {
  account: PlatformAccount
  isSelf: boolean
  canDelete: boolean
  open: 'grant' | 'revoke' | 'delete' | null
  busy: boolean
  pendingAction: 'grant' | 'revoke' | 'delete' | null
  onAsk: (next: Exclude<OpenAction, null>) => void
  onCancel: () => void
  onGrant: () => void
  onRevoke: () => void
  onDelete: () => void
}) {
  const { account } = props
  const tournamentCount = Number(account.tournaments_owned)
  const reasons: string[] = []

  if (props.isSelf) reasons.push('Es tu cuenta: no se borra ni se le quita el rol desde acá.')
  if (account.is_platform_admin && !props.isSelf) {
    reasons.push('Es administrador: para borrarla hay que quitarle el rol primero.')
  }
  if (tournamentCount > 0) {
    reasons.push(
      `Organiza ${tournamentCount} ${tournamentCount === 1 ? 'torneo' : 'torneos'}: antes de borrar la cuenta hay que despublicar y reasignar esos torneos.`,
    )
  }

  return (
    <>
      <tr>
        <th scope="row" className="cell-lead">
          {/* La cuenta es una persona: el nombre abre su ficha, donde el administrador puede
              corregir nombre visible, foto y banner como lo haría la propia persona. */}
          <Link
            to="/panel/personas/$profileId"
            params={{ profileId: account.id }}
            className="row-link inline-flex min-h-[44px] items-center font-display text-base font-semibold leading-tight text-frost underline-offset-4 hover:text-neon hover:underline"
          >
            {account.display_name}
          </Link>
          <span className="note mt-1 block">{account.email ?? '—'}</span>
          {props.isSelf ? (
            <span className="note mt-1 block font-semibold">Vos</span>
          ) : null}
        </th>
        <td data-label="Alta" className="cell-num whitespace-nowrap">
          {dayLabel(account.created_at)}
        </td>
        <td data-label="Confirmación">
          {account.email_confirmed_at ? 'Confirmada' : 'Sin confirmar'}
        </td>
        <td data-label="Torneos" className="cell-num">
          {tournamentCount}
        </td>
        <td data-label="Rol">
          {account.is_platform_admin ? 'Administrador de plataforma' : 'Persona'}
        </td>
        <td data-label="Acciones" className="cell-end">
          <div
            id={`account-action-${account.id}`}
            className="flex flex-wrap items-center justify-start gap-2 sm:justify-end"
          >
            {!account.is_platform_admin ? (
              <button
                type="button"
                className="row-action"
                onClick={() => props.onAsk({ kind: 'grant', accountId: account.id })}
                disabled={props.busy}
                aria-expanded={props.open === 'grant'}
              >
                Otorgar admin
              </button>
            ) : null}

            {account.is_platform_admin && !props.isSelf ? (
              <button
                type="button"
                className="row-action"
                onClick={() => props.onAsk({ kind: 'revoke', accountId: account.id })}
                disabled={props.busy}
                aria-expanded={props.open === 'revoke'}
              >
                Quitar admin
              </button>
            ) : null}

            {props.canDelete ? (
              <button
                type="button"
                className="row-action"
                data-tone="danger"
                onClick={() => props.onAsk({ kind: 'delete', accountId: account.id })}
                disabled={props.busy}
                aria-expanded={props.open === 'delete'}
              >
                Borrar cuenta
              </button>
            ) : null}
          </div>

          {reasons.length > 0 ? (
            <ul className="note mt-1 flex flex-col gap-1 leading-snug">
              {reasons.map((reason) => (
                <li key={reason} className="text-left sm:text-right">
                  {reason}
                </li>
              ))}
            </ul>
          ) : null}
        </td>
      </tr>

      {props.open ? (
        <tr className="is-confirm">
          <td colSpan={6} className="cell-span">
            <div id={`confirm-${account.id}`}>
              {props.open === 'delete' ? (
                <DeleteAccountConfirm
                  account={account}
                  pending={props.pendingAction === 'delete'}
                  onConfirm={props.onDelete}
                  onCancel={props.onCancel}
                />
              ) : (
                <div
                  className="confirm-inline"
                  role="group"
                  aria-label={
                    props.open === 'grant'
                      ? `Confirmar otorgar el rol a ${account.display_name}`
                      : `Confirmar quitar el rol a ${account.display_name}`
                  }
                >
                  <p className="note">
                    {props.open === 'grant' ? (
                      <>
                        <strong className="font-semibold text-frost">{account.display_name}</strong>{' '}
                        pasa a ser administrador de plataforma: va a ver todos los torneos
                        —borradores y privados incluidos—, administrar cuentas y leer la auditoría.
                      </>
                    ) : (
                      <>
                        <strong className="font-semibold text-frost">{account.display_name}</strong>{' '}
                        deja de ser administrador de plataforma y pierde el acceso a este panel. La
                        cuenta y sus torneos no se tocan.
                      </>
                    )}
                  </p>
                  <div className="flex flex-wrap items-center gap-4">
                    <button
                      type="button"
                      className="control"
                      onClick={props.open === 'grant' ? props.onGrant : props.onRevoke}
                      disabled={props.busy}
                      aria-busy={props.pendingAction === props.open}
                    >
                      {props.open === 'grant'
                        ? props.pendingAction === 'grant'
                          ? 'Otorgando…'
                          : 'Confirmar y otorgar'
                        : props.pendingAction === 'revoke'
                          ? 'Quitando…'
                          : 'Confirmar y quitar'}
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
 * Confirmación del borrado de una cuenta.
 *
 * Se escribe el email exacto de la cuenta objetivo: borrar una cuenta es la única acción que no
 * se puede deshacer desde ningún lado, y el email obliga a mirar qué fila se está tocando.
 */
export function DeleteAccountConfirm(props: {
  account: PlatformAccount
  pending: boolean
  onConfirm: () => void
  onCancel: () => void
}) {
  const [typed, setTyped] = useState('')
  const inputId = `delete-email-${useId()}`
  const hintId = `${inputId}-hint`
  const email = (props.account.email ?? '').trim()
  const matches = email !== '' && typed.trim().toLowerCase() === email.toLowerCase()

  return (
    <div
      className="confirm-inline"
      role="group"
      aria-label={`Confirmar el borrado de la cuenta ${props.account.display_name}`}
    >
      <p className="note">
        Se borra la cuenta de{' '}
        <strong className="font-semibold text-frost">{props.account.display_name}</strong> y su
        perfil. <strong className="font-semibold text-frost">Esta acción no se puede deshacer.</strong>{' '}
        La fila queda en la auditoría.
      </p>

      <div className="field max-w-md">
        <label htmlFor={inputId} className="label">
          Escribí el email de la cuenta para confirmar
        </label>
        <input
          id={inputId}
          className="field-input"
          type="email"
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
          autoComplete="off"
          spellCheck={false}
          autoCapitalize="none"
          disabled={props.pending}
          aria-describedby={hintId}
        />
        <p className="field-hint" id={hintId}>
          {typed !== '' && !matches ? 'El email no coincide todavía. ' : null}
          Email de la cuenta: {email}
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
          {props.pending ? 'Borrando…' : 'Borrar definitivamente'}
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
