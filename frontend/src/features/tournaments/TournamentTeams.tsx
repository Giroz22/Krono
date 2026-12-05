import { useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { Plus, Users } from 'lucide-react'
import { ActionFeedback, useFeedback } from '@/components/ActionFeedback'
import { Avatar } from '@/components/Avatar'
import { TextField } from '@/components/FormField'
import { ListFilters } from '@/components/ListFilters'
import { MEDIA_BUCKETS } from '@/lib/media'
import { matchesSearch } from '@/lib/search'
import { createTeam, teamsQuery, teamErrorMessage, type CreateTeamInput } from './teams'
import { playersQuery } from './players'

/**
 * Equipos del torneo: una tabla con una fila por equipo, y el nombre es la puerta a su página.
 *
 * La tabla dice qué dato se está mirando —foto, equipo, su capitán y el tamaño del plantel—, que es
 * lo que se compara al armar la grilla del torneo. Acá ya no hay ventana: el equipo tiene banner, foto y
 * plantel, y eso no entra en un diálogo. La tabla solo agrega equipos —el alta en el lugar, para no
 * salir de la pestaña— y delega todo lo demás a `/panel/equipos/$teamId` o a su versión pública, que
 * son la misma pantalla.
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
  // Búsqueda: sobre los equipos que ya están en pantalla, por nombre o por capitán.
  const [search, setSearch] = useState('')
  const notice = useFeedback()
  const nameRef = useRef<HTMLInputElement>(null)

  const teams = query.data ?? []
  const squadSize = new Map<string, number>()
  const captains = new Map<string, string>()
  for (const player of players.data ?? []) {
    // La fila sin equipo todavía no suma al plantel de ningún equipo.
    if (!player.team_id) continue
    squadSize.set(player.team_id, (squadSize.get(player.team_id) ?? 0) + 1)
    if (player.is_captain) {
      captains.set(
        player.team_id,
        `${player.first_name}${player.last_name ? ` ${player.last_name}` : ''}`,
      )
    }
  }

  function invalidate() {
    void queryClient.invalidateQueries({ queryKey: teamsQuery(tournamentId).queryKey })
    void queryClient.invalidateQueries({ queryKey: ['panel', 'players', tournamentId] })
  }

  // El capitán entra en la búsqueda: «¿en qué equipo juega Ana?» se contesta escribiendo su
  // nombre, sin abrir los planteles uno por uno.
  const filtered = teams.filter((team) => matchesSearch(search, team.name, captains.get(team.id)))

  return (
    <section aria-labelledby="torneo-equipos" className="mt-6">
      <div className="flex items-center justify-between gap-4">
        <h2 id="torneo-equipos" className="label flex items-center gap-2">
          <Users aria-hidden className="icon" size={14} />
          Equipos
          {query.data ? (
            <span className="text-gold" aria-label={`${filtered.length} de ${teams.length}`}>
              {filtered.length}
            </span>
          ) : null}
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
            <>
              <ListFilters
                search={search}
                onSearch={setSearch}
                label="Buscar equipo"
                results={filtered.length}
                total={teams.length}
              />

              {filtered.length === 0 ? (
                <p className="mt-4 text-sm text-frost-dim">
                  Ningún equipo coincide con la búsqueda.{' '}
                  <button
                    type="button"
                    className="link-quiet text-action text-sm"
                    onClick={() => setSearch('')}
                  >
                    Limpiar la búsqueda
                  </button>
                </p>
              ) : (
                <div className="panel mt-3 overflow-hidden">
                  <table className="data-table data-table--stack data-table--center">
                    <caption className="sr-only">
                      Equipos del torneo con su foto, su capitán y el tamaño del plantel
                    </caption>
                    <thead>
                      <tr>
                        <th scope="col" className="w-14">
                          Foto
                        </th>
                        <th scope="col" className="cell-lead">
                          Equipo
                        </th>
                        <th scope="col">Capitán</th>
                        <th scope="col" className="cell-num cell-end">
                          Plantel
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {filtered.map((team) => (
                        <tr key={team.id}>
                          {/* La foto del equipo es cuadrada como en su ficha, y cae a las iniciales. */}
                          <td data-label="Foto">
                            <Avatar
                              name={team.name}
                              path={team.photo_path}
                              bucket={MEDIA_BUCKETS.teamPhoto}
                              alt=""
                              className="rounded-lg"
                            />
                          </td>
                          {/* El nombre es la puerta: el equipo tiene banner, foto y plantel. */}
                          <th scope="row" className="cell-lead">
                            {scope === 'panel' ? (
                              <Link
                                to="/panel/equipos/$teamId"
                                params={{ teamId: team.id }}
                                className="table-lead-link row-link"
                              >
                                {team.name}
                              </Link>
                            ) : (
                              <Link
                                to="/torneos/$slug/equipos/$teamId"
                                params={{ slug, teamId: team.id }}
                                className="table-lead-link row-link"
                              >
                                {team.name}
                              </Link>
                            )}
                          </th>
                          <td data-label="Capitán">
                            {captains.get(team.id) ?? <span className="text-frost-dim">—</span>}
                          </td>
                          <td data-label="Plantel" className="cell-num cell-end">
                            {squadSize.get(team.id) ?? 0}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </>
      )}

      <ActionFeedback feedback={notice.feedback} onDismiss={notice.clear} />
    </section>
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
