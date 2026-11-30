import { useState } from 'react'
import { Link, useParams } from '@tanstack/react-router'
import { useMutation, useQuery } from '@tanstack/react-query'
import { CalendarX, Link2, UserPlus, Users } from 'lucide-react'
import { AuthShell } from '@/features/auth/AuthShell'
import { useSession } from '@/features/auth/session'
import { ActionFeedback, useFeedback } from '@/components/ActionFeedback'
import { TextField } from '@/components/FormField'
import {
  joinStaffWithToken,
  registerTeamWithToken,
  resolveInvite,
} from '@/features/tournaments/invites'
import { StatePanel } from '@/components/StatePanel'

/**
 * Pantalla pública de un link de invitación (`/invitacion/$token`).
 *
 * Resuelve primero **a qué invita**, incluso sin sesión: un link que no dice nada antes de pedir
 * cuenta es un link que nadie abre. Después:
 *
 * - sin sesión, ofrece entrar y volver acá (el `?redirect=` conserva el token);
 * - link de staff, suma a la persona al equipo del torneo con el rol que define el link;
 * - link de inscripción, pide el equipo y lo inscribe con esa persona como delegada.
 *
 * Los errores del servidor —token vencido, revocado, inscripción cerrada— se traducen a frases y se
 * muestran en el lugar; ningún código llega a la pantalla.
 */
export function InvitePage() {
  const { token } = useParams({ from: '/invitacion/$token' })
  const session = useSession()
  const notice = useFeedback()
  const [done, setDone] = useState<'staff' | 'team' | null>(null)
  const [draft, setDraft] = useState({ name: '', club: '' })

  const query = useQuery({
    queryKey: ['invite', token],
    queryFn: () => resolveInvite(token),
    retry: false,
  })

  const join = useMutation({
    mutationFn: () => joinStaffWithToken(token),
    onSuccess: () => setDone('staff'),
    onError: (failure) => notice.announce({ tone: 'error', message: inviteErrorMessage(failure) }),
  })

  const register = useMutation({
    mutationFn: () => registerTeamWithToken(token, draft),
    onSuccess: () => setDone('team'),
    onError: (failure) => notice.announce({ tone: 'error', message: inviteErrorMessage(failure) }),
  })

  const invite = query.data
  const signedIn = session.status === 'authenticated'

  // El torneo es el contenido: el titular dice qué pasa y el nombre del torneo tiene peso propio,
  // no una línea gris debajo de un titular de 68 px.
  const headline = invite ? 'Te invitaron' : 'Invitación'

  return (
    <AuthShell
      title={headline}
      blocks={[{ text: headline }]}
      deck={
        invite ? (
          <p className="font-display text-2xl font-semibold text-frost">{invite.tournament_name}</p>
        ) : (
          <p>Un link para sumarte a un torneo de Krono.</p>
        )
      }
    >
      {query.isPending ? (
        <p className="text-sm text-frost-dim">Abriendo la invitación…</p>
      ) : query.isError || !invite ? (
        <StatePanel
          icon={CalendarX}
          label="Invitación"
          title="Este link no está disponible."
          action={
            <Link to="/" className="control-quiet">
              Ir a la portada
            </Link>
          }
        >
          {inviteErrorMessage(query.error)}
        </StatePanel>
      ) : done ? (
        <Done kind={done} tournamentSlug={invite.tournament_slug} />
      ) : !signedIn ? (
        <div className="panel px-5 py-6 sm:px-7">
          <p className="flex items-center gap-2 text-sm text-frost">
            <UserPlus aria-hidden className="icon text-frost-dim" size={16} />
            Entrá para usar la invitación.
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Link to="/login" search={{ redirect: `/invitacion/${token}` }} className="control-primary">
              Entrar
            </Link>
            <Link
              to="/register"
              search={{ redirect: `/invitacion/${token}` }}
              className="control-quiet"
            >
              Crear cuenta
            </Link>
          </div>
        </div>
      ) : invite.kind === 'staff' ? (
        <div className="panel px-5 py-6 sm:px-7">
          <p className="flex items-center gap-2 text-sm text-frost">
            <Link2 aria-hidden className="icon text-frost-dim" size={16} />
            Sumarte al staff como {invite.staff_role === 'registrar' ? 'registrador' : 'anotador'}
          </p>
          <button
            type="button"
            className="control-primary mt-4"
            onClick={() => join.mutate()}
            disabled={join.isPending || !invite}
          >
            {join.isPending ? 'Sumando…' : 'Sumarme al staff'}
          </button>
          <ActionFeedback feedback={notice.feedback} onDismiss={notice.clear} />
        </div>
      ) : (
        <div className="panel px-5 py-6 sm:px-7">
          <p className="flex items-center gap-2 text-sm text-frost">
            <Users aria-hidden className="icon text-frost-dim" size={16} />
            Inscribí tu equipo
          </p>
          <form
            className="mt-4 flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault()
              notice.clear()
              if (draft.name.trim().length < 2) {
                notice.announce({ tone: 'error', message: 'El nombre del equipo es obligatorio.' })
                return
              }
              register.mutate()
            }}
          >
            <TextField
              label="Equipo"
              value={draft.name}
              onChange={(value) => setDraft((current) => ({ ...current, name: value }))}
              placeholder="Tiburones"
              disabled={register.isPending}
            />
            <TextField
              label="Club"
              value={draft.club}
              onChange={(value) => setDraft((current) => ({ ...current, club: value }))}
              placeholder="Club Náutico"
              disabled={register.isPending}
            />
            <button
              type="submit"
              className="control-primary"
              disabled={register.isPending}
              aria-busy={register.isPending}
            >
              {register.isPending ? 'Inscribiendo…' : 'Inscribir equipo'}
            </button>
          </form>
          {!invite.registration_open ? (
            <p className="mt-3 text-sm text-frost-dim">La inscripción está cerrada.</p>
          ) : null}
          <ActionFeedback feedback={notice.feedback} onDismiss={notice.clear} />
        </div>
      )}
    </AuthShell>
  )
}

function Done({ kind, tournamentSlug }: { kind: 'staff' | 'team'; tournamentSlug: string }) {
  return (
    <div className="panel px-5 py-6 sm:px-7">
      <p className="font-display text-lg font-semibold text-frost">
        {kind === 'staff' ? 'Ya sos parte del staff.' : 'Equipo inscripto.'}
      </p>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Link to="/panel/torneos/$slug" params={{ slug: tournamentSlug }} className="control-primary">
          Ver el torneo
        </Link>
        <Link to="/panel" className="control-quiet">
          Ir a mi panel
        </Link>
      </div>
    </div>
  )
}

/** Traducción de los códigos de invitación; nunca se muestra el código. */
function inviteErrorMessage(failure: unknown): string {
  const code = (failure as { code?: string })?.code
  if (code === 'KR031') return 'El link fue revocado por el organizador.'
  if (code === 'KR032') return 'El link venció.'
  if (code === 'KR030') return 'El link no existe o está incompleto.'
  if (code === 'KR034') return 'La inscripción está cerrada.'
  if (code === 'KR035') return 'Este torneo no acepta inscripciones por link.'
  if (code === 'KR033') return 'El link no sirve para esta acción.'
  if (code === 'KR036') return 'Ya sos parte del staff de este torneo.'
  if (code === 'KR022') return 'Ya hay un equipo con ese nombre.'
  if (code === 'KR020') return 'El nombre del equipo necesita entre 2 y 60 caracteres.'
  return 'No pudimos completar la invitación. Probá de nuevo.'
}
