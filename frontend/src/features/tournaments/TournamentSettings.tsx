import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, Copy, EyeOff, Globe, Link2, ListTree, Trash2 } from 'lucide-react'
import { ActionFeedback, useFeedback } from '@/components/ActionFeedback'
import { fixtureErrorMessage, generateFixture, matchesQuery } from './fixture'
import type { TournamentDetail } from './tournamentDetail'
import {
  createInvite,
  invitesQuery,
  inviteUrl,
  publishTournament,
  revokeInvite,
  updateTournamentSettings,
  withdrawTournament,
  type InviteKind,
  type TeamMode,
} from './invites'

/**
 * Configuración del torneo: publicación, ventana de inscripción, modo de equipos y links.
 *
 * Vive en la pantalla de edición y no en el detalle: son las reglas del torneo, no su lectura. El
 * estado se dice con forma —chip, ojo, interruptor de dos opciones— y el texto queda para lo que
 * el icono no puede decir: la fecha de cierre y la URL del link.
 */
export function TournamentSettings({ tournament }: { tournament: TournamentDetail }) {
  const queryClient = useQueryClient()
  const notice = useFeedback()
  const [copied, setCopied] = useState<string | null>(null)

  const invites = useQuery(invitesQuery(tournament.id))
  const matches = useQuery(matchesQuery(tournament.id))

  function invalidateAll() {
    void queryClient.invalidateQueries({ queryKey: ['panel', 'tournament'] })
    void queryClient.invalidateQueries({ queryKey: ['panel', 'my-tournaments'] })
    void queryClient.invalidateQueries({ queryKey: ['panel', 'invites', tournament.id] })
  }

  const publish = useMutation({
    mutationFn: () =>
      tournament.status === 'draft'
        ? publishTournament(tournament.id)
        : withdrawTournament(tournament.id),
    onSuccess: () => {
      invalidateAll()
      notice.announce({
        tone: 'success',
        message: tournament.status === 'draft' ? 'El torneo ya es público.' : 'El torneo volvió a borrador.',
      })
    },
    onError: () => notice.announce({ tone: 'error', message: 'No pudimos cambiar la publicación.' }),
  })

  const settings = useMutation({
    mutationFn: (next: {
      teamMode: TeamMode
      registrationOpen: boolean
      registrationClosesOn: string
    }) => updateTournamentSettings({ id: tournament.id, ...next }),
    onSuccess: () => {
      invalidateAll()
      notice.announce({ tone: 'success', message: 'Guardamos la inscripción.' })
    },
    onError: () => notice.announce({ tone: 'error', message: 'No pudimos guardar la inscripción.' }),
  })

  const invite = useMutation({
    mutationFn: (kind: InviteKind) => createInvite({ tournamentId: tournament.id, kind }),
    onSuccess: () => {
      invalidateAll()
      notice.announce({ tone: 'success', message: 'Link creado.' })
    },
    onError: () => notice.announce({ tone: 'error', message: 'No pudimos crear el link.' }),
  })

  const fixture = useMutation({
    mutationFn: (replace: boolean) => generateFixture(tournament.id, replace),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['panel', 'matches', tournament.id] })
      notice.announce({ tone: 'success', message: 'Fixture generado.' })
    },
    onError: (failure) =>
      notice.announce({ tone: 'error', message: fixtureErrorMessage(failure) }),
  })

  const revoke = useMutation({
    mutationFn: revokeInvite,
    onSuccess: () => {
      invalidateAll()
      notice.announce({ tone: 'success', message: 'Link revocado.' })
    },
    onError: () => notice.announce({ tone: 'error', message: 'No pudimos revocar el link.' }),
  })

  const registrationOpen = tournament.registration_open
  const closesOn = tournament.registration_closes_on ?? ''

  function saveRegistration(next: { open?: boolean; closesOn?: string; mode?: TeamMode }) {
    settings.mutate({
      teamMode: next.mode ?? tournament.team_mode,
      registrationOpen: next.open ?? registrationOpen,
      registrationClosesOn: next.closesOn ?? closesOn,
    })
  }

  async function copy(token: string) {
    try {
      await navigator.clipboard.writeText(inviteUrl(token))
      setCopied(token)
      window.setTimeout(() => setCopied(null), 1600)
    } catch {
      notice.announce({ tone: 'error', message: 'No pudimos copiar el link.' })
    }
  }

  const staffInvite = invites.data?.find((row) => row.kind === 'staff')
  const registrationInvite = invites.data?.find((row) => row.kind === 'registration')

  return (
    <section aria-labelledby="torneo-ajustes" className="mt-10">
      <h2 id="torneo-ajustes" className="label">
        Publicación e inscripción
      </h2>
      <hr className="rule mt-3" />

      <div className="mt-5 flex flex-col gap-6">
        {/* Publicación: el ojo dice el estado; la acción es la transición. */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="flex items-center gap-2 text-sm text-frost">
            {tournament.status === 'draft' ? (
              <EyeOff aria-hidden className="icon text-frost-dim" size={16} />
            ) : (
              <Globe aria-hidden className="icon text-emerald" size={16} />
            )}
            {tournament.status === 'draft' ? 'No visible al público' : 'Visible al público'}
          </p>
          <button
            type="button"
            className="control"
            onClick={() => publish.mutate()}
            disabled={publish.isPending}
          >
            {tournament.status === 'draft' ? 'Publicar' : 'Volver a borrador'}
          </button>
        </div>

        <hr className="rule" />

        {/* Ventana de inscripción: dos opciones y una fecha. */}
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex flex-col gap-2">
            <span className="label">Inscripción</span>
            <div className="segmented" role="group" aria-label="Inscripción">
              <button
                type="button"
                className="segmented-item px-3 text-sm normal-case tracking-normal"
                aria-pressed={registrationOpen}
                onClick={() => saveRegistration({ open: true })}
                disabled={settings.isPending}
              >
                Abierta
              </button>
              <button
                type="button"
                className="segmented-item px-3 text-sm normal-case tracking-normal"
                aria-pressed={!registrationOpen}
                onClick={() => saveRegistration({ open: false })}
                disabled={settings.isPending}
              >
                Cerrada
              </button>
            </div>
          </div>

          <label className="field w-full max-w-[16rem]">
            <span className="label">Cierra el</span>
            <input
              type="date"
              className="field-input"
              value={closesOn}
              onChange={(event) => saveRegistration({ closesOn: event.target.value })}
              disabled={settings.isPending}
            />
          </label>
        </div>

        <hr className="rule" />

        {/* Quién arma los equipos. */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <span className="label">Equipos</span>
          <div className="segmented" role="group" aria-label="Quién crea los equipos">
            <button
              type="button"
              className="segmented-item px-3 text-sm normal-case tracking-normal"
              aria-pressed={tournament.team_mode === 'organizer'}
              onClick={() => saveRegistration({ mode: 'organizer' })}
              disabled={settings.isPending}
            >
              Los armo yo
            </button>
            <button
              type="button"
              className="segmented-item px-3 text-sm normal-case tracking-normal"
              aria-pressed={tournament.team_mode === 'delegate'}
              onClick={() => saveRegistration({ mode: 'delegate' })}
              disabled={settings.isPending}
            >
              Se anotan solos
            </button>
          </div>
        </div>

        <hr className="rule" />

        {/* Fixture: se genera con los equipos cargados y se puede rehacer mientras no haya
            resultados. El dibujo del cuadro es la pantalla siguiente. */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="flex items-center gap-2 text-sm text-frost">
            <ListTree aria-hidden className="icon text-frost-dim" size={16} />
            Fixture
            <span className="text-frost-dim">
              {matches.data ? `${matches.data.length} partidos` : '—'}
            </span>
          </p>
          <button
            type="button"
            className="control"
            onClick={() => fixture.mutate(Boolean(matches.data?.length))}
            disabled={fixture.isPending || matches.isPending}
          >
            {fixture.isPending
              ? 'Generando…'
              : matches.data?.length
                ? 'Regenerar fixture'
                : 'Generar fixture'}
          </button>
        </div>

        <hr className="rule" />

        {/* Los dos links, cada uno con su estado. */}
        <div className="flex flex-col gap-4">
          <InviteRow
            label="Link de staff"
            kind="staff"
            token={staffInvite?.token ?? null}
            copied={copied === staffInvite?.token}
            busy={invite.isPending || revoke.isPending}
            onCreate={() => invite.mutate('staff')}
            onCopy={() => staffInvite && void copy(staffInvite.token)}
            onRevoke={() => staffInvite && revoke.mutate(staffInvite.id)}
          />
          <InviteRow
            label="Link de inscripción"
            kind="registration"
            token={registrationInvite?.token ?? null}
            copied={copied === registrationInvite?.token}
            busy={invite.isPending || revoke.isPending}
            onCreate={() => invite.mutate('registration')}
            onCopy={() => registrationInvite && void copy(registrationInvite.token)}
            onRevoke={() => registrationInvite && revoke.mutate(registrationInvite.id)}
          />
        </div>
      </div>

      <ActionFeedback feedback={notice.feedback} onDismiss={notice.clear} />
    </section>
  )
}

function InviteRow({
  label,
  kind,
  token,
  copied,
  busy,
  onCreate,
  onCopy,
  onRevoke,
}: {
  label: string
  kind: InviteKind
  token: string | null
  copied: boolean
  busy: boolean
  onCreate: () => void
  onCopy: () => void
  onRevoke: () => void
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="flex items-center gap-2 text-sm text-frost">
        <Link2 aria-hidden className="icon text-frost-dim" size={16} />
        {label}
        {token ? <span className="text-frost-dim">activo</span> : null}
      </p>
      <div className="flex items-center gap-2">
        {token ? (
          <>
            <button
              type="button"
              className="icon-action"
              aria-label={`Copiar ${label}`}
              title="Copiar link"
              onClick={onCopy}
            >
              {copied ? (
                <Check aria-hidden className="icon text-emerald" size={16} />
              ) : (
                <Copy aria-hidden className="icon" size={16} />
              )}
            </button>
            <button
              type="button"
              className="icon-action"
              aria-label={`Revocar ${label}`}
              title="Revocar link"
              onClick={onRevoke}
              disabled={busy}
            >
              <Trash2 aria-hidden className="icon" size={16} />
            </button>
          </>
        ) : (
          <button type="button" className="control" onClick={onCreate} disabled={busy}>
            {busy ? 'Creando…' : `Crear ${kind === 'staff' ? 'link de staff' : 'link de inscripción'}`}
          </button>
        )}
      </div>
    </div>
  )
}
