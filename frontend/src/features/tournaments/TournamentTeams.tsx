import { useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { ChevronRight, Plus, Users } from 'lucide-react'
import { ActionFeedback, useFeedback } from '@/components/ActionFeedback'
import { TextField } from '@/components/FormField'
import { createTeam, teamsQuery, type CreateTeamInput, type Team } from './teams'
import { playersQuery } from './players'

/**
 * Equipos del torneo: una fila por equipo, y la fila abre la página del equipo.
 *
 * Acá ya no hay ventana: el equipo tiene banner, foto y plantel, y eso no entra en un diálogo. La
 * lista solo agrega equipos —el alta en el lugar, para no salir de la pestaña— y delega todo lo
 * demás a `/panel/equipos/$teamId` o a su versión pública, que son la misma pantalla.
 *
 * `scope` es lo único que distingue las dos: el panel abre la página editable según el rol y el
 * público abre la de solo lectura. La RLS decide qué se puede, no la pantalla.
 */
export function TournamentTeams({
  tournamentId,
  slug,
  scope,
  canManage,
}: {
  tournamentId: string
  slug: string
  scope: 'panel' | 'public'
  canManage: boolean
}) {
  const queryClient = useQueryClient()
  const query = useQuery(teamsQuery(tournamentId))
  const players = useQuery(playersQuery(tournamentId))
  const [adding, setAdding] = useState(false)
  const notice = useFeedback()
  const nameRef = useRef<HTMLInputElement>(null)

  const teams = query.data ?? []
  const squadSize = new Map<string, number>()
  for (const player of players.data ?? []) {
    squadSize.set(player.team_id, (squadSize.get(player.team_id) ?? 0) + 1)
  }

  function invalidate() {
    void queryClient.invalidateQueries({ queryKey: teamsQuery(tournamentId).queryKey })
    void queryClient.invalidateQueries({ queryKey: ['panel', 'players', tournamentId] })
  }

  return (
    <section aria-labelledby="torneo-equipos" className="mt-6">
      <div className="flex items-center justify-between gap-4">
        <h2 id="torneo-equipos" className="label flex items-center gap-2">
          <Users aria-hidden className="icon" size={14} />
          Equipos
          {query.data ? <span className="text-gold">{teams.length}</span> : null}
        </h2>
        {canManage && !adding ? (
          <button
            type="button"
            className="icon-action"
            aria-label="Agregar equipo"
            title="Agregar equipo"
            onClick={() => {
              setAdding(true)
              requestAnimationFrame(() => nameRef.current?.focus())
            }}
          >
            <Plus aria-hidden className="icon" size={16} />
          </button>
        ) : null}
      </div>

      <hr className="rule mt-3" />

      {query.isPending ? (
        <p className="mt-4 text-sm text-frost-dim">Cargando equipos…</p>
      ) : query.isError ? (
        <p className="mt-4 text-sm text-frost-dim">
          No pudimos cargar los equipos.{' '}
          <button type="button" className="link-quiet text-action text-sm" onClick={() => void query.refetch()}>
            Reintentar
          </button>
        </p>
      ) : (
        <>
          {adding ? (
            <TeamForm
              tournamentId={tournamentId}
              nameRef={nameRef}
              onDone={() => {
                setAdding(false)
                invalidate()
              }}
              onCancel={() => setAdding(false)}
            />
          ) : null}

          {teams.length === 0 && !adding ? (
            <p className="mt-4 flex items-center gap-2 text-sm text-frost-dim">
              <Users aria-hidden className="icon" size={16} />
              Todavía no hay equipos.
            </p>
          ) : (
            <ul className="mt-2">
              {teams.map((team) => (
                <li key={team.id} className="border-b border-emerald/10 last:border-b-0">
                  {/* La fila entera es la puerta: el equipo tiene banner, foto y plantel. */}
                  {scope === 'panel' ? (
                    <Link
                      to="/panel/equipos/$teamId"
                      params={{ teamId: team.id }}
                      className="row-button"
                    >
                      <TeamRow team={team} squad={squadSize.get(team.id) ?? 0} />
                    </Link>
                  ) : (
                    <Link
                      to="/torneos/$slug/equipos/$teamId"
                      params={{ slug, teamId: team.id }}
                      className="row-button"
                    >
                      <TeamRow team={team} squad={squadSize.get(team.id) ?? 0} />
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      <ActionFeedback feedback={notice.feedback} onDismiss={notice.clear} />
    </section>
  )
}

function TeamRow({ team, squad }: { team: Team; squad: number }) {
  return (
    <>
      <span className="truncate">{team.name}</span>
      <span className="row-button__meta">
        {squad} {squad === 1 ? 'deportista' : 'deportistas'}
      </span>
      <ChevronRight aria-hidden className="icon row-button__chevron" size={16} />
    </>
  )
}

/** Alta en el lugar: un campo y la acción. Sin diálogo y sin pantalla nueva. */
function TeamForm({
  tournamentId,
  onDone,
  onCancel,
  nameRef,
}: {
  tournamentId: string
  onDone: () => void
  onCancel: () => void
  nameRef: React.RefObject<HTMLInputElement | null>
}) {
  const [draft, setDraft] = useState<CreateTeamInput>({ name: '' })
  const [error, setError] = useState<string | null>(null)

  const mutation = useMutation({
    mutationFn: () => createTeam(tournamentId, draft),
    onSuccess: onDone,
    onError: (failure) => setError(teamErrorMessage(failure)),
  })

  const busy = mutation.isPending

  return (
    <form
      className="mt-4 flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault()
        setError(null)
        if (draft.name.trim().length < 2) {
          setError('El nombre del equipo necesita entre 2 y 60 caracteres.')
          nameRef.current?.focus()
          return
        }
        mutation.mutate()
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          label="Equipo"
          value={draft.name}
          onChange={(value) => setDraft((current) => ({ ...current, name: value }))}
          placeholder="Tiburones"
          error={error}
          disabled={busy}
          inputRef={nameRef}
        />
      </div>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <button type="submit" className="control-primary" disabled={busy} aria-busy={busy}>
          {busy ? 'Agregando…' : 'Agregar equipo'}
        </button>
        <button type="button" className="control-quiet" onClick={onCancel}>
          Cancelar
        </button>
      </div>
    </form>
  )
}

/** Traducción de los códigos de equipo; ningún código crudo llega a la pantalla. */
function teamErrorMessage(failure: unknown): string {
  const code = (failure as { code?: string })?.code
  if (code === 'KR022') return 'Ya hay un equipo con ese nombre en este torneo.'
  if (code === 'KR020') return 'El nombre del equipo necesita entre 2 y 60 caracteres.'
  if (code === 'KR013') return 'Solo quien administra el torneo puede agregar equipos.'
  return 'No pudimos crear el equipo. Probá de nuevo.'
}
