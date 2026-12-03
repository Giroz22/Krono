import { useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ChevronRight, Pencil, Plus, Trash2, Users } from 'lucide-react'
import { ActionFeedback, useFeedback } from '@/components/ActionFeedback'
import { Dialog } from '@/components/Dialog'
import { ImageUpload } from '@/components/ImageUpload'
import { mediaUrl, MEDIA_BUCKETS } from '@/lib/media'
import { setTeamBanner, setTeamPhoto } from './media'
import { TextField } from '@/components/FormField'
import { createTeam, deleteTeam, teamsQuery, type CreateTeamInput, type Team } from './teams'
import { playersQuery, updateTeam } from './players'

/**
 * Equipos del torneo: una fila por equipo con su nombre y nada más.
 *
 * Todo lo del equipo vive en una **ventana centrada** que se abre al tocar la fila: el plantel, el
 * plantel y las acciones de editar o eliminar. La lista queda limpia y el detalle aparece cuando se
 * pide, que es el orden correcto para leer un torneo con dieciséis equipos.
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
  const [openTeamId, setOpenTeamId] = useState<string | null>(null)
  const notice = useFeedback()
  const nameRef = useRef<HTMLInputElement>(null)

  const teams = query.data ?? []
  const squadByTeam = new Map<string, { name: string; cap: number }[]>()
  for (const player of players.data ?? []) {
    const current = squadByTeam.get(player.team_id) ?? []
    current.push({
      name: `${player.first_name}${player.last_name ? ` ${player.last_name}` : ''}`,
      cap: player.cap_number,
    })
    squadByTeam.set(player.team_id, current)
  }

  const openTeam = teams.find((team) => team.id === openTeamId) ?? null

  function invalidate() {
    void queryClient.invalidateQueries({ queryKey: teamsQuery(tournamentId).queryKey })
    void queryClient.invalidateQueries({ queryKey: ['panel', 'players', tournamentId] })
  }

  const remove = useMutation({
    mutationFn: deleteTeam,
    onSuccess: () => {
      setOpenTeamId(null)
      invalidate()
      notice.announce({ tone: 'success', message: 'Equipo eliminado.' })
    },
    onError: () => notice.announce({ tone: 'error', message: 'No pudimos borrar el equipo.' }),
  })

  const rename = useMutation({
    mutationFn: updateTeam,
    onSuccess: () => {
      invalidate()
      notice.announce({ tone: 'success', message: 'Equipo guardado.' })
    },
    onError: () => notice.announce({ tone: 'error', message: 'No pudimos guardar el equipo.' }),
  })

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
                  {/* La fila entera es la puerta: el detalle se abre en una ventana. */}
                  <button
                    type="button"
                    className="row-button"
                    onClick={() => setOpenTeamId(team.id)}
                  >
                    <span className="truncate">{team.name}</span>
                    <ChevronRight aria-hidden className="icon row-button__chevron" size={16} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {openTeam ? (
        <TeamDialog
          team={openTeam}
          squad={squadByTeam.get(openTeam.id) ?? []}
          canManage={canManage}
          busy={rename.isPending || remove.isPending}
          onSave={(next) => rename.mutate({ teamId: openTeam.id, ...next })}
          onDelete={() => remove.mutate(openTeam.id)}
          onClose={() => setOpenTeamId(null)}
          onImagesChanged={invalidate}
          onImagesFailed={(message) => notice.announce({ tone: 'error', message })}
        />
      ) : null}

      <ActionFeedback feedback={notice.feedback} onDismiss={notice.clear} />
    </section>
  )
}

/** Ventana del equipo: datos, plantel y las dos acciones destructivas/edición. */
function TeamDialog({
  team,
  squad,
  canManage,
  busy,
  onSave,
  onDelete,
  onClose,
  onImagesChanged,
  onImagesFailed,
}: {
  team: Team
  squad: { name: string; cap: number }[]
  canManage: boolean
  busy: boolean
  onSave: (next: { name: string }) => void
  onDelete: () => void
  onClose: () => void
  onImagesChanged: () => void
  onImagesFailed: (message: string) => void
}) {
  const [editing, setEditing] = useState(false)
  const [confirmingDelete, setConfirmingDelete] = useState(false)

  return (
    <Dialog title={team.name} onClose={onClose}>
      {canManage ? (
        <div className="mb-4 flex flex-col gap-3">
          {team.photo_path ? (
            <img
              src={mediaUrl(MEDIA_BUCKETS.teamPhoto, team.photo_path) ?? undefined}
              alt=""
              aria-hidden
              className="h-20 w-20 rounded-2xl object-cover"
            />
          ) : null}
          <div className="flex flex-wrap items-center gap-2">
            <ImageUpload
              bucket={MEDIA_BUCKETS.teamPhoto}
              ownerId={team.id}
              label="Foto del equipo"
              actionLabel={team.photo_path ? 'Cambiar foto' : 'Agregar foto'}
              maxBytes={2 * 1024 * 1024}
              onUploaded={async (path) => {
                await setTeamPhoto(team.id, path)
                onImagesChanged()
              }}
              onError={onImagesFailed}
            />
            <ImageUpload
              bucket={MEDIA_BUCKETS.teamBanner}
              ownerId={team.id}
              label="Banner del equipo"
              actionLabel={team.banner_path ? 'Cambiar banner' : 'Agregar banner'}
              onUploaded={async (path) => {
                await setTeamBanner(team.id, path)
                onImagesChanged()
              }}
              onError={onImagesFailed}
            />
          </div>
        </div>
      ) : null}

      <dl className="flex flex-col gap-2 text-sm">
        <div className="flex justify-between gap-4">
          <dt className="text-frost-dim">Deportistas</dt>
          <dd className="text-frost">{squad.length}</dd>
        </div>
      </dl>

      <hr className="rule my-4" />

      <p className="label">Plantel</p>
      {squad.length === 0 ? (
        <p className="mt-2 text-sm text-frost-dim">Todavía no hay deportistas en este equipo.</p>
      ) : (
        <ul className="mt-2">
          {squad.map((player) => (
            <li key={`${player.cap}-${player.name}`} className="player-row">
              <span className="player-row__cap">{player.cap}</span>
              <span className="player-row__name">{player.name}</span>
            </li>
          ))}
        </ul>
      )}

      {canManage ? (
        <>
          <hr className="rule my-4" />
          {editing ? (
            <TeamRename
              team={team}
              busy={busy}
              onSave={(next) => {
                onSave(next)
                setEditing(false)
              }}
              onCancel={() => setEditing(false)}
            />
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                className="control"
                data-tone="edit"
                onClick={() => setEditing(true)}
              >
                <Pencil aria-hidden className="icon" size={16} />
                Editar equipo
              </button>
              {confirmingDelete ? (
                <span className="flex items-center gap-3">
                  <button
                    type="button"
                    className="link-quiet text-action text-sm"
                    onClick={onDelete}
                    disabled={busy}
                  >
                    <Trash2 aria-hidden className="icon" size={16} />
                    Confirmar baja
                  </button>
                  <button
                    type="button"
                    className="link-quiet text-action text-sm"
                    onClick={() => setConfirmingDelete(false)}
                  >
                    No
                  </button>
                </span>
              ) : (
                <button
                  type="button"
                  className="link-quiet text-action text-sm"
                  data-tone="danger"
                  style={{ color: 'var(--danger)' }}
                  onClick={() => setConfirmingDelete(true)}
                >
                  <Trash2 aria-hidden className="icon" size={16} />
                  Eliminar equipo
                </button>
              )}
            </div>
          )}
        </>
      ) : null}
    </Dialog>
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

/** Corrección del nombre, dentro de la ventana del equipo. */
function TeamRename({
  team,
  busy,
  onSave,
  onCancel,
}: {
  team: Team
  busy: boolean
  onSave: (next: { name: string }) => void
  onCancel: () => void
}) {
  const [name, setName] = useState(team.name)

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault()
        if (name.trim().length < 2) return
        onSave({ name })
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField label="Equipo" value={name} onChange={setName} disabled={busy} />
      </div>
      <div className="flex items-center gap-3">
        <button type="submit" className="control-primary" disabled={busy}>
          {busy ? 'Guardando…' : 'Guardar equipo'}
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
