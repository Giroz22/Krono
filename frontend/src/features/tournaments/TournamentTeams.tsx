import { Fragment, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Pencil, Plus, Trash2, Users } from 'lucide-react'
import { ActionFeedback, useFeedback } from '@/components/ActionFeedback'
import { TextField } from '@/components/FormField'
import { createTeam, deleteTeam, teamsQuery, type CreateTeamInput, type Team } from './teams'
import { playersQuery, updateTeam } from './players'

/**
 * Equipos del torneo, dentro del detalle.
 *
 * Es una lista corta, no una tabla: nombre y club en un renglón y la baja con un icono. El alta se
 * abre en el lugar (progressive disclosure) porque se carga un equipo por vez y un formulario
 * permanente sería ruido sobre la lista.
 *
 * Solo aparece para quien administra el torneo: el resto ve los equipos como información, sin
 * acciones. La RPC vuelve a decidir el permiso en el servidor.
 */
export function TournamentTeams({
  tournamentId,
  canManage,
}: {
  tournamentId: string
  canManage: boolean
}) {
  const queryClient = useQueryClient()
  const query = useQuery(teamsQuery(tournamentId))
  const players = useQuery(playersQuery(tournamentId))
  const [adding, setAdding] = useState(false)
  const [editingTeam, setEditingTeam] = useState<string | null>(null)
  const [confirming, setConfirming] = useState<string | null>(null)
  const notice = useFeedback()
  const nameRef = useRef<HTMLInputElement>(null)

  const teams = query.data ?? []
  const squadByTeam = new Map<string, string[]>()
  for (const player of players.data ?? []) {
    const current = squadByTeam.get(player.team_id) ?? []
    current.push(`#${player.cap_number} ${player.first_name}`)
    squadByTeam.set(player.team_id, current)
  }

  function invalidate() {
    void queryClient.invalidateQueries({ queryKey: teamsQuery(tournamentId).queryKey })
  }

  const rename = useMutation({
    mutationFn: updateTeam,
    onSuccess: () => {
      setEditingTeam(null)
      invalidate()
    },
    onError: () => notice.announce({ tone: 'error', message: 'No pudimos guardar el equipo.' }),
  })

  const remove = useMutation({
    mutationFn: deleteTeam,
    onSuccess: () => {
      setConfirming(null)
      invalidate()
    },
    onError: () => notice.announce({ tone: 'error', message: 'No pudimos borrar el equipo.' }),
  })

  return (
    <section aria-labelledby="torneo-equipos" className="mt-10">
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
              // El foco entra en el campo: abrir el alta con el teclado no obliga a buscarlo.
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
          <button type="button" className="link-quiet text-sm" onClick={() => void query.refetch()}>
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
                <Fragment key={team.id}>
                <li
                  className="flex min-h-[44px] items-center justify-between gap-4 border-b border-emerald/10 py-1 last:border-b-0"
                >
                  <div className="min-w-0">
                    <p className="text-sm break-words text-frost">
                      <span className="font-semibold">{team.name}</span>
                      {team.club ? <span className="text-frost-dim"> · {team.club}</span> : null}
                    </p>
                    <p className="mt-0.5 text-xs break-words text-frost-dim">
                      {squadByTeam.get(team.id)?.length
                        ? squadByTeam.get(team.id)!.join(' · ')
                        : 'Sin deportistas cargados'}
                    </p>
                  </div>
                  {canManage ? (
                    <span className="flex items-center gap-1">
                      <button
                        type="button"
                        className="icon-action"
                        aria-label={`Editar ${team.name}`}
                        title="Editar equipo"
                        onClick={() => setEditingTeam(editingTeam === team.id ? null : team.id)}
                      >
                        <Pencil aria-hidden className="icon" size={16} />
                      </button>
                      <TeamDeleteAction
                        team={team}
                        confirming={confirming === team.id}
                        onAsk={() => setConfirming(team.id)}
                        onCancel={() => setConfirming(null)}
                        onConfirm={() => remove.mutate(team.id)}
                        busy={remove.isPending}
                      />
                    </span>
                  ) : null}
                </li>
                {editingTeam === team.id && canManage ? (
                  <li>
                    <TeamRename
                      team={team}
                      busy={rename.isPending}
                      onSave={(next) => rename.mutate({ teamId: team.id, ...next })}
                      onCancel={() => setEditingTeam(null)}
                    />
                  </li>
                ) : null}
                </Fragment>
              ))}
            </ul>
          )}
        </>
      )}

      <ActionFeedback feedback={notice.feedback} onDismiss={notice.clear} />
    </section>
  )
}

/** Alta en el lugar: dos campos y la acción. Sin diálogo y sin pantalla nueva. */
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
  const [draft, setDraft] = useState<CreateTeamInput>({ name: '', club: '' })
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
        <TextField
          label="Club"
          value={draft.club}
          onChange={(value) => setDraft((current) => ({ ...current, club: value }))}
          placeholder="Club Náutico"
          disabled={busy}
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

/** Corregir nombre y club en el lugar. */
function TeamRename({
  team,
  busy,
  onSave,
  onCancel,
}: {
  team: Team
  busy: boolean
  onSave: (next: { name: string; club: string }) => void
  onCancel: () => void
}) {
  const [name, setName] = useState(team.name)
  const [club, setClub] = useState(team.club ?? '')

  return (
    <form
      className="mt-2 flex flex-col gap-3 border-l-2 border-emerald/40 pl-3"
      onSubmit={(event) => {
        event.preventDefault()
        if (name.trim().length < 2) return
        onSave({ name, club })
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField label="Equipo" value={name} onChange={setName} disabled={busy} />
        <TextField label="Club" value={club} onChange={setClub} disabled={busy} />
      </div>
      <div className="flex items-center gap-3">
        <button type="submit" className="control" disabled={busy}>
          {busy ? 'Guardando…' : 'Guardar equipo'}
        </button>
        <button type="button" className="control-quiet" onClick={onCancel}>
          Cancelar
        </button>
      </div>
    </form>
  )
}

/** Baja con confirmación en el lugar: un segundo clic, sin diálogo. */
function TeamDeleteAction({
  team,
  confirming,
  onAsk,
  onCancel,
  onConfirm,
  busy,
}: {
  team: Team
  confirming: boolean
  onAsk: () => void
  onCancel: () => void
  onConfirm: () => void
  busy: boolean
}) {
  if (confirming) {
    return (
      <span className="flex items-center gap-3">
        <button type="button" className="link-quiet text-sm" onClick={onConfirm} disabled={busy}>
          {busy ? 'Borrando…' : 'Borrar'}
        </button>
        <button type="button" className="link-quiet text-sm" onClick={onCancel}>
          No
        </button>
      </span>
    )
  }

  return (
    <button
      type="button"
      className="icon-action"
      aria-label={`Borrar ${team.name}`}
      title={`Borrar ${team.name}`}
      onClick={onAsk}
    >
      <Trash2 aria-hidden className="icon" size={16} />
    </button>
  )
}

/** Traducción de los códigos de `create_team`; ningún código crudo llega a la pantalla. */
function teamErrorMessage(failure: unknown): string {
  const code = (failure as { code?: string }).code
  if (code === 'KR022') return 'Ya hay un equipo con ese nombre en este torneo.'
  if (code === 'KR020') return 'El nombre del equipo necesita entre 2 y 60 caracteres.'
  if (code === 'KR021') return 'El club admite hasta 60 caracteres.'
  if (code === 'KR013') return 'Solo quien administra el torneo puede agregar equipos.'
  return 'No pudimos crear el equipo. Probá de nuevo.'
}
