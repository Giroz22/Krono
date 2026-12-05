import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, type LinkProps } from '@tanstack/react-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ImagePlus,
  Pencil,
  Plus,
  Shield,
  Trash2,
  TriangleAlert,
  Trophy,
  Users,
} from 'lucide-react'
import { ActionFeedback, useFeedback } from '@/components/ActionFeedback'
import { Avatar } from '@/components/Avatar'
import { BackButton } from '@/components/BackButton'
import { BannerHeader } from '@/components/BannerHeader'
import { TextField } from '@/components/FormField'
import { ImageUpload } from '@/components/ImageUpload'
import { LoadingPanel, StatePanel } from '@/components/StatePanel'
import { StatusChip } from '@/components/StatusChip'
import {
  mediaUrl,
  uploadImage,
  MEDIA_BUCKETS,
  type MediaBucket,
} from '@/lib/media'
import { imageFormatError } from '@/lib/image'
import { teamRoleLabel } from '@/lib/labels'
import { deleteTeam, teamsQuery } from '@/features/tournaments/teams'
import {
  mediaErrorMessage,
  setPlayerPhoto,
  setTeamBanner,
  setTeamPhoto,
} from '@/features/tournaments/media'
import {
  deletePlayer,
  playerErrorMessage,
  playerPhoto,
  setPlayerCap,
  updateTeam,
  type Player,
} from '@/features/tournaments/players'
import { PlayerDialog, PlayerForm, playerName } from '@/features/tournaments/PlayerEditor'
import {
  canManageTeam,
  myTeamsQuery,
  teamPlayersQuery,
  teamQuery,
  tournamentHeaderQuery,
} from './data'

/**
 * Página del equipo: la misma pantalla en el panel y en la consulta pública.
 *
 * Qué cambia entre las dos: en el panel, quien participa del equipo ve los controles que la base
 * le permite —nombre, foto y banner del equipo, y el gorro y la foto de cada deportista—; en el
 * público no hay un solo control y la RLS decide qué equipo existe. `scope` es lo único que
 * distingue las dos, igual que los demás componentes del torneo.
 *
 * El plantel completo —alta, corrección y baja de deportistas— es de quien administra el torneo
 * (SCOPE-V1 §10): el capitán y el delegado editan el equipo y el gorro, no dan de alta ni de baja
 * jugadores. Por eso las acciones del plantel aparecen con el rol `organizer` y el torneo abierto.
 *
 * El equipo —nombre, foto y banner— se edita acá y no en una ventana: esas imágenes no entran en
 * un diálogo, y tener el editor en la lista y en la página sería dos piezas para la misma función.
 * El plantel sí abre la ventana del deportista: es exactamente la misma corrección y la misma baja
 * que la pestaña *Deportistas* del torneo, así que comparte la pieza (`PlayerEditor`).
 *
 * La cabecera sigue la ficha del deportista —`routes/panel-player.tsx`—: el lápiz del banner en el
 * borde superior de la foto y la foto del equipo con su broche de edición encima. El plantel se lee
 * como tabla, no como una lista de renglones.
 */

export function TeamScreen({
  teamId,
  scope,
  profileId,
}: {
  teamId: string
  scope: 'panel' | 'public'
  profileId: string | null
}) {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const team = useQuery(teamQuery(teamId))
  const players = useQuery(teamPlayersQuery(teamId))
  const tournament = useQuery({
    ...tournamentHeaderQuery(team.data?.tournament_id ?? ''),
    enabled: Boolean(team.data?.tournament_id),
  })
  const mine = useQuery({
    ...myTeamsQuery(profileId ?? ''),
    enabled: scope === 'panel' && profileId !== null,
  })
  const notice = useFeedback()
  const [renaming, setRenaming] = useState(false)
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const [addingPlayer, setAddingPlayer] = useState(false)
  const [openPlayerId, setOpenPlayerId] = useState<string | null>(null)
  const photoInput = useRef<HTMLInputElement>(null)

  const role = mine.data?.find((row) => row.id === teamId)?.my_role ?? null
  const manages = scope === 'panel' && canManageTeam(role)
  // El techo: un torneo terminado ya no se edita (SCOPE-V1 §10). La base lo vuelve a decidir, y
  // mientras el estado no llegó no se ofrece nada: un control que aparece y se va es peor que uno
  // que tarda un instante.
  const tournamentOpen = tournament.data ? tournament.data.status !== 'finished' : false
  const editable = manages && tournamentOpen
  const canDelete = role === 'organizer' && tournamentOpen
  // El plantel no es autoservicio: lo carga quien administra el torneo. `organizer` es el rol de
  // `my_teams` para el dueño, el staff `admin` y la administración de plataforma.
  const managesRoster = scope === 'panel' && role === 'organizer' && tournamentOpen

  // Los equipos del torneo son el destino del selector al corregir un deportista: se piden solo
  // para quien puede moverlo de equipo.
  const teams = useQuery({
    ...teamsQuery(team.data?.tournament_id ?? ''),
    enabled: managesRoster && Boolean(team.data?.tournament_id),
  })

  const slug = tournament.data?.slug

  // La vuelta del equipo: al torneo del que salió —en su pestaña *Equipos*— o, si todavía no se
  // sabe de qué torneo es, al listado / portada que corresponde a cada superficie.
  const backFallback: LinkProps = slug
    ? scope === 'panel'
      ? { to: '/panel/torneos/$slug', params: { slug }, search: { seccion: 'equipos' } }
      : { to: '/torneos/$slug', params: { slug }, search: { seccion: 'equipos' } }
    : scope === 'panel'
      ? { to: '/panel/equipos' }
      : { to: '/' }
  const back = <BackButton fallback={backFallback} />

  function invalidate() {
    void queryClient.invalidateQueries({ queryKey: teamQuery(teamId).queryKey })
    void queryClient.invalidateQueries({ queryKey: teamPlayersQuery(teamId).queryKey })
    void queryClient.invalidateQueries({ queryKey: ['panel', 'my-teams'] })
    void queryClient.invalidateQueries({ queryKey: ['panel', 'teams'] })
    // La tabla del torneo y la ficha del deportista muestran la misma fila: un cambio acá tiene
    // que verse allá sin recargar la página.
    void queryClient.invalidateQueries({ queryKey: ['panel', 'players'] })
  }

  const saveName = useMutation({
    mutationFn: (name: string) => updateTeam({ teamId, name }),
    onSuccess: () => {
      setRenaming(false)
      invalidate()
      notice.announce({ tone: 'success', message: 'Guardamos el nombre del equipo.' })
    },
    onError: () => notice.announce({ tone: 'error', message: 'No pudimos guardar el nombre.' }),
  })

  const saveCap = useMutation({
    mutationFn: (input: { playerId: string; capNumber: number | null }) =>
      setPlayerCap(input.playerId, input.capNumber),
    onSuccess: () => {
      invalidate()
      notice.announce({ tone: 'success', message: 'Guardamos el gorro.' })
    },
    onError: (failure) =>
      notice.announce({
        tone: 'error',
        message:
          (failure as { code?: string })?.code === 'KR062'
            ? 'Ese gorro ya lo usa otro jugador del equipo.'
            : (failure as { code?: string })?.code === 'KR061'
              ? 'El número de gorro va del 1 al 99.'
              : 'No pudimos guardar el gorro.',
      }),
  })

  // Imágenes que ya tienen su archivo arriba: el banner del equipo y la foto de cada deportista.
  const saveImage = useMutation({
    mutationFn: async (input: { bucket: MediaBucket; ownerId: string; path: string }) => {
      if (input.bucket === MEDIA_BUCKETS.teamBanner) return setTeamBanner(input.ownerId, input.path)
      return setPlayerPhoto(input.ownerId, input.path)
    },
    onSuccess: () => {
      invalidate()
      notice.announce({ tone: 'success', message: 'Guardamos la imagen.' })
    },
    onError: (failure) => notice.announce({ tone: 'error', message: mediaErrorMessage(failure) }),
  })

  /**
   * La foto del equipo: el broche sobre la foto entrega el archivo, no una ruta. Subirlo y guardar
   * la ruta es la misma operación, así que el estado de subida y el error son uno solo.
   */
  const saveTeamPhoto = useMutation({
    mutationFn: async (file: File) => {
      await setTeamPhoto(teamId, await uploadImage(MEDIA_BUCKETS.teamPhoto, teamId, file))
    },
    onSuccess: () => {
      invalidate()
      notice.announce({ tone: 'success', message: 'Guardamos la foto.' })
    },
    onError: (failure) => notice.announce({ tone: 'error', message: mediaErrorMessage(failure) }),
  })

  /** Quitar la foto no borra el objeto de Storage: la fila deja de apuntar a él y listo. */
  const removeTeamPhoto = useMutation({
    mutationFn: () => setTeamPhoto(teamId, ''),
    onSuccess: () => {
      invalidate()
      notice.announce({ tone: 'success', message: 'Quitamos la foto del equipo.' })
    },
    onError: (failure) => notice.announce({ tone: 'error', message: mediaErrorMessage(failure) }),
  })

  const removePlayer = useMutation({
    mutationFn: (playerId: string) => deletePlayer(playerId),
    onSuccess: () => {
      setOpenPlayerId(null)
      invalidate()
      notice.announce({ tone: 'success', message: 'Deportista dado de baja.' })
    },
    onError: (failure) =>
      notice.announce({ tone: 'error', message: playerErrorMessage(failure) }),
  })

  const remove = useMutation({
    mutationFn: () => deleteTeam(teamId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['panel', 'teams'] })
      if (slug) {
        void navigate({
          to: '/panel/torneos/$slug',
          params: { slug },
          search: { seccion: 'equipos' },
          replace: true,
        })
        return
      }
      void navigate({ to: '/panel/equipos', replace: true })
    },
    onError: () => notice.announce({ tone: 'error', message: 'No pudimos eliminar el equipo.' }),
  })

  if (team.isPending || players.isPending) {
    return (
      <div>
        {back}
        <div className="mt-4">
          <LoadingPanel label="Cargando el equipo…" />
        </div>
      </div>
    )
  }

  if (team.isError || players.isError) {
    return (
      <div>
        {back}
        <div className="mt-4">
          <StatePanel
            icon={TriangleAlert}
            label="Error de conexión"
            title="No pudimos cargar el equipo."
            action={
              <button type="button" className="control" onClick={() => void team.refetch()}>
                Reintentar
              </button>
            }
          >
            La consulta a la base falló. El equipo sigue guardado: esto es un problema de conexión.
          </StatePanel>
        </div>
      </div>
    )
  }

  if (!team.data) {
    return (
      <div>
        {back}
        <div className="mt-4">
          <StatePanel icon={Users} label="Equipo no disponible" title="No encontramos ese equipo.">
            Puede que se haya borrado o que este torneo no sea visible para quien está mirando.
          </StatePanel>
        </div>
      </div>
    )
  }

  const data = team.data
  const squad = players.data ?? []
  const openPlayer = squad.find((player) => player.id === openPlayerId) ?? null
  const photo = mediaUrl(MEDIA_BUCKETS.teamPhoto, data.photo_path)

  return (
    <div>
      {/* La franja del equipo. El lápiz es la imagen del banner y vive en el borde superior, igual
          que en la ficha del deportista; la foto se cambia desde su propio broche. */}
      <BannerHeader
        bucket={MEDIA_BUCKETS.teamBanner}
        path={data.banner_path}
        top={back}
        topEnd={
          editable ? (
            <ImageUpload
              compact
              icon={Pencil}
              bucket={MEDIA_BUCKETS.teamBanner}
              ownerId={teamId}
              label="Cambiar la imagen del equipo"
              actionLabel="Banner"
              onUploaded={(path) =>
                saveImage.mutateAsync({
                  bucket: MEDIA_BUCKETS.teamBanner,
                  ownerId: teamId,
                  path,
                })
              }
              onError={(message) => notice.announce({ tone: 'error', message })}
            />
          ) : null
        }
      >
        <ActionFeedback feedback={notice.feedback} onDismiss={notice.clear} />

        <header className="mt-4 flex flex-wrap items-start gap-x-6 gap-y-4 sm:flex-nowrap">
          {/* La foto aparece cuando existe: un círculo con una inicial no dice nada del equipo. Sin
              foto, el marco es el lugar donde se toca para ponerla —y no se dibuja si nadie puede
              hacerlo—. */}
          {photo || editable ? (
            <div className="relative flex-none">
              {photo ? (
                <img
                  src={photo}
                  alt=""
                  aria-hidden
                  className="h-24 w-24 rounded-2xl object-cover"
                />
              ) : (
                <span
                  aria-hidden
                  className="block h-24 w-24 rounded-2xl border border-emerald/20 bg-emerald/10"
                />
              )}
              {editable ? (
                <>
                  <input
                    ref={photoInput}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="sr-only"
                    aria-label="Cambiar la foto del equipo"
                    onChange={(event) => {
                      const file = event.target.files?.[0]
                      event.target.value = ''
                      if (!file) return
                      const problem = imageFormatError(file)
                      if (problem) {
                        notice.announce({ tone: 'error', message: problem })
                        return
                      }
                      saveTeamPhoto.mutate(file)
                    }}
                  />
                  {/* El broche va **sobre** la foto: suelta al pie del encabezado era un icono
                      huérfano sin nada a lo que pertenecer. */}
                  <button
                    type="button"
                    className="icon-action absolute -bottom-1 -right-1 rounded-full bg-emerald/15"
                    aria-label="Cambiar la foto del equipo"
                    title="Cambiar la foto del equipo"
                    disabled={saveTeamPhoto.isPending}
                    aria-busy={saveTeamPhoto.isPending}
                    onClick={() => photoInput.current?.click()}
                  >
                    <ImagePlus aria-hidden className="icon" size={14} />
                  </button>
                  {/* Quitar es una acción distinta de cambiar: vive en el vértice opuesto. */}
                  {photo ? (
                    <button
                      type="button"
                      className="icon-action absolute -top-1 -right-1 rounded-full bg-emerald/15"
                      aria-label="Quitar la foto del equipo"
                      title="Quitar la foto del equipo"
                      disabled={removeTeamPhoto.isPending}
                      aria-busy={removeTeamPhoto.isPending}
                      onClick={() => removeTeamPhoto.mutate()}
                    >
                      <Trash2 aria-hidden className="icon" size={14} />
                    </button>
                  ) : null}
                </>
              ) : null}
            </div>
          ) : null}

          <div className="min-w-0">
            <h1 className="screen-title rise min-w-0">{data.name}</h1>

            {/* Línea de datos: icono + valor, sin rótulos que repitan lo que el icono ya dice. */}
            <ul className="rise mt-3 flex flex-wrap items-center gap-x-6 gap-y-2">
              <li className="flex items-center gap-2 text-sm text-frost-dim">
                <Users aria-hidden className="icon shrink-0" size={16} />
                {squad.length} {squad.length === 1 ? 'deportista' : 'deportistas'}
              </li>
              {role ? (
                <li className="flex items-center gap-2 text-sm text-frost-dim">
                  <Shield aria-hidden className="icon shrink-0" size={16} />
                  {teamRoleLabel(role)}
                </li>
              ) : null}
              {tournament.data ? (
                <li className="flex items-center gap-2 text-sm text-frost-dim">
                  <Trophy aria-hidden className="icon shrink-0" size={16} />
                  <Link
                    to={scope === 'panel' ? '/panel/torneos/$slug' : '/torneos/$slug'}
                    params={{ slug: tournament.data.slug }}
                    search={{ seccion: 'equipos' }}
                    className="link-quiet"
                  >
                    {tournament.data.name}
                  </Link>
                  <StatusChip status={tournament.data.status} />
                </li>
              ) : null}
              {/* El nombre se corrige desde la línea de datos, como los ajustes del torneo: el
                  borde superior de la foto ya es del banner y dos lápices juntos no se distinguen.
                  Dice qué renombra: lejos del nombre, «Renombrar» solo no alcanza. */}
              {editable && !renaming ? (
                <li>
                  <button
                    type="button"
                    className="inline-flex items-center gap-2 text-sm text-frost-dim transition-colors hover:text-frost"
                    onClick={() => setRenaming(true)}
                  >
                    <Pencil aria-hidden className="icon shrink-0" size={16} />
                    Renombrar el equipo
                  </button>
                </li>
              ) : null}
            </ul>
          </div>
        </header>
      </BannerHeader>

      {renaming && editable ? (
        <RenameForm
          name={data.name}
          busy={saveName.isPending}
          onSave={(name) => saveName.mutate(name)}
          onCancel={() => setRenaming(false)}
        />
      ) : null}

      <section aria-labelledby="equipo-plantel" className="mt-10">
        <div className="flex items-center justify-between gap-4">
          <h2 id="equipo-plantel" className="label flex items-center gap-2">
            <Users aria-hidden className="icon" size={14} />
            Plantel
            <span className="text-gold">{squad.length}</span>
          </h2>
          {managesRoster && !addingPlayer ? (
            <button
              type="button"
              className="icon-action"
              aria-label="Agregar deportista"
              title="Agregar deportista"
              onClick={() => {
                setAddingPlayer(true)
                setOpenPlayerId(null)
              }}
            >
              <Plus aria-hidden className="icon" size={16} />
            </button>
          ) : null}
        </div>
        <hr className="rule mt-3" />

        {addingPlayer && managesRoster ? (
          <PlayerForm
            tournamentId={data.tournament_id}
            teams={teams.data ?? []}
            presetTeamId={teamId}
            onDone={() => {
              setAddingPlayer(false)
              invalidate()
              notice.announce({ tone: 'success', message: 'Deportista agregado.' })
            }}
            onCancel={() => setAddingPlayer(false)}
          />
        ) : null}

        {squad.length === 0 ? (
          <p className="mt-4 text-sm text-frost-dim">
            Todavía no hay deportistas en este equipo.
          </p>
        ) : (
          <div className="panel mt-3 overflow-hidden">
            <table className="data-table data-table--stack">
              <caption className="sr-only">
                Plantel del equipo con el gorro y la capitanía de cada deportista
              </caption>
              <thead>
                <tr>
                  <th scope="col" className="cell-lead">
                    Deportista
                  </th>
                  <th scope="col" className="w-20 cell-num cell-end">
                    Gorro
                  </th>
                  {editable ? (
                    <th scope="col" className="w-16 cell-end">
                      Foto
                    </th>
                  ) : null}
                  {editable ? (
                    <th scope="col" className="w-16 cell-end">
                      Editar
                    </th>
                  ) : null}
                </tr>
              </thead>
              <tbody>
                {squad.map((player) => {
                  const name = playerName(player)
                  return (
                    <tr key={player.id}>
                      <th scope="row" className="cell-lead">
                        <span className="flex items-center gap-3">
                          <Avatar
                            name={name}
                            path={playerPhoto(player)?.path}
                            bucket={playerPhoto(player)?.bucket}
                            size={32}
                            alt=""
                          />
                          {/* La fila lleva a la ficha en el panel. En el público no hay ficha a la
                              que ir —esa ruta vive en el panel— y el nombre se lee como un dato,
                              sin invitar a tocar. */}
                          {scope === 'panel' && slug ? (
                            <Link
                              to="/panel/torneos/$slug/jugadores/$playerId"
                              params={{ slug, playerId: player.id }}
                              className="table-lead-link row-link"
                            >
                              {name}
                            </Link>
                          ) : (
                            <span className="table-lead-link table-lead-link--static">
                              {name}
                            </span>
                          )}
                          {player.nickname ? (
                            <span className="text-xs text-frost-dim">«{player.nickname}»</span>
                          ) : null}
                          {player.is_captain || player.is_vice_captain ? (
                            <span className="player-badge">
                              {player.is_captain ? 'C' : 'V'}
                              <span className="sr-only">
                                {player.is_captain ? 'Capitán' : 'Vicecapitán'}
                              </span>
                            </span>
                          ) : null}
                        </span>
                      </th>
                      <td data-label="Gorro" className="cell-num cell-end">
                        {editable ? (
                          <span className="row-link-raise inline-flex">
                            <CapField
                              player={player}
                              name={name}
                              onSave={(capNumber) =>
                                saveCap.mutate({ playerId: player.id, capNumber })
                              }
                            />
                          </span>
                        ) : (
                          <span className="player-row__cap">{player.cap_number ?? '—'}</span>
                        )}
                      </td>
                      {editable ? (
                        <td data-label="Foto" className="cell-end">
                          <span className="row-link-raise inline-flex">
                            <ImageUpload
                              bucket={MEDIA_BUCKETS.playerPhoto}
                              ownerId={player.id}
                              label={`Foto de ${name}`}
                              actionLabel="Foto"
                              compact
                              onUploaded={(path) =>
                                saveImage.mutateAsync({
                                  bucket: MEDIA_BUCKETS.playerPhoto,
                                  ownerId: player.id,
                                  path,
                                })
                              }
                              onError={(message) =>
                                notice.announce({ tone: 'error', message })
                              }
                            />
                          </span>
                        </td>
                      ) : null}
                      {editable ? (
                        <td data-label="Editar" className="cell-end">
                          <button
                            type="button"
                            className="icon-action row-link-raise"
                            aria-label={`Editar ${player.first_name}`}
                            title="Editar"
                            onClick={() => {
                              setAddingPlayer(false)
                              setOpenPlayerId(player.id)
                            }}
                          >
                            <Pencil aria-hidden className="icon" size={14} />
                          </button>
                        </td>
                      ) : null}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {openPlayer && editable ? (
        <PlayerDialog
          tournamentId={data.tournament_id}
          player={openPlayer}
          teams={teams.data ?? (team.data ? [team.data] : [])}
          canManage
          mode={managesRoster ? 'tournament' : 'team'}
          allowDelete={managesRoster}
          busy={removePlayer.isPending}
          onDelete={() => removePlayer.mutate(openPlayer.id)}
          onSaved={() => {
            setOpenPlayerId(null)
            invalidate()
            notice.announce({ tone: 'success', message: 'Guardamos el deportista.' })
          }}
          onClose={() => setOpenPlayerId(null)}
        />
      ) : null}

      {canDelete ? (
        <>
          <hr className="rule mt-10" />
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
            <p className="note">Eliminar el equipo borra su plantel y sus partidos del fixture.</p>
            {confirmingDelete ? (
              <span className="flex items-center gap-3">
                <button
                  type="button"
                  className="link-quiet text-action text-sm"
                  onClick={() => remove.mutate()}
                  disabled={remove.isPending}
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
                style={{ color: 'var(--danger)' }}
                onClick={() => setConfirmingDelete(true)}
              >
                <Trash2 aria-hidden className="icon" size={16} />
                Eliminar equipo
              </button>
            )}
          </div>
        </>
      ) : null}
    </div>
  )
}

/** Corrección del nombre, en el lugar: el equipo se edita acá y no en una ventana. */
function RenameForm({
  name,
  busy,
  onSave,
  onCancel,
}: {
  name: string
  busy: boolean
  onSave: (name: string) => void
  onCancel: () => void
}) {
  const [value, setValue] = useState(name)

  return (
    <form
      className="panel mt-6 flex flex-col gap-4 px-5 py-5 sm:px-6"
      onSubmit={(event) => {
        event.preventDefault()
        if (value.trim().length >= 2) onSave(value.trim())
      }}
    >
      <TextField label="Nombre del equipo" value={value} onChange={setValue} disabled={busy} />
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" className="control-primary" disabled={busy} aria-busy={busy}>
          {busy ? 'Guardando…' : 'Guardar nombre'}
        </button>
        <button type="button" className="control-quiet" onClick={onCancel}>
          Cancelar
        </button>
      </div>
    </form>
  )
}

/**
 * Gorro editable: escribe al salir del campo o con Enter, y sólo si el número cambió. Vacío deja
 * el número pendiente —el equipo se arma antes de saber los gorros—. Escape devuelve el valor
 * guardado: la fila no queda mintiendo sobre lo que hay en la base.
 */
function CapField({
  player,
  name,
  onSave,
}: {
  player: Player
  name: string
  onSave: (capNumber: number | null) => void
}) {
  const [value, setValue] = useState(player.cap_number === null ? '' : String(player.cap_number))

  useEffect(() => {
    setValue(player.cap_number === null ? '' : String(player.cap_number))
  }, [player.cap_number])

  function commit() {
    const digits = value.replace(/\D/g, '')
    const next = digits === '' ? null : Number(digits)
    if (next === player.cap_number) return
    onSave(next)
  }

  return (
    <input
      className="cap-input"
      type="text"
      inputMode="numeric"
      value={value}
      placeholder="—"
      aria-label={`Gorro de ${name}`}
      onChange={(event) => setValue(event.target.value.replace(/\D/g, '').slice(0, 2))}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault()
          event.currentTarget.blur()
        }
        if (event.key === 'Escape') {
          setValue(player.cap_number === null ? '' : String(player.cap_number))
        }
      }}
    />
  )
}
