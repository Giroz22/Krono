import { useEffect, useState } from 'react'
import { Link, useNavigate } from '@tanstack/react-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ChevronLeft,
  Pencil,
  Shield,
  Trash2,
  TriangleAlert,
  Trophy,
  Users,
} from 'lucide-react'
import { ActionFeedback, useFeedback } from '@/components/ActionFeedback'
import { Avatar } from '@/components/Avatar'
import { BannerHeader } from '@/components/BannerHeader'
import { TextField } from '@/components/FormField'
import { ImageUpload } from '@/components/ImageUpload'
import { LoadingPanel, StatePanel } from '@/components/StatePanel'
import { StatusChip } from '@/components/StatusChip'
import { mediaUrl, MEDIA_BUCKETS, type MediaBucket } from '@/lib/media'
import { teamRoleLabel } from '@/lib/labels'
import { deleteTeam } from '@/features/tournaments/teams'
import {
  mediaErrorMessage,
  setPlayerPhoto,
  setTeamBanner,
  setTeamPhoto,
} from '@/features/tournaments/media'
import { setPlayerCap, updateTeam, type Player } from '@/features/tournaments/players'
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
 * El equipo se edita acá y no en una ventana: el banner, la foto y el plantel no entran en un
 * diálogo, y tener el editor en la lista y en la página sería dos piezas para la misma función.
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

  const role = mine.data?.find((row) => row.id === teamId)?.my_role ?? null
  const manages = scope === 'panel' && canManageTeam(role)
  // El techo: un torneo terminado ya no se edita (SCOPE-V1 §10). La base lo vuelve a decidir, y
  // mientras el estado no llegó no se ofrece nada: un control que aparece y se va es peor que uno
  // que tarda un instante.
  const tournamentOpen = tournament.data ? tournament.data.status !== 'finished' : false
  const editable = manages && tournamentOpen
  const canDelete = role === 'organizer' && tournamentOpen

  const slug = tournament.data?.slug

  const back = slug ? (
    scope === 'panel' ? (
      <Link
        to="/panel/torneos/$slug"
        params={{ slug }}
        search={{ seccion: 'equipos' }}
        className="link-quiet inline-flex items-center gap-1.5 text-sm"
      >
        <ChevronLeft aria-hidden className="icon" size={14} />
        Volver al torneo
      </Link>
    ) : (
      <Link
        to="/torneos/$slug"
        params={{ slug }}
        search={{ seccion: 'equipos' }}
        className="link-quiet inline-flex items-center gap-1.5 text-sm"
      >
        <ChevronLeft aria-hidden className="icon" size={14} />
        Volver al torneo
      </Link>
    )
  ) : (
    <Link
      to={scope === 'panel' ? '/panel/equipos' : '/'}
      className="link-quiet inline-flex items-center gap-1.5 text-sm"
    >
      <ChevronLeft aria-hidden className="icon" size={14} />
      {scope === 'panel' ? 'Volver a equipos' : 'Volver al inicio'}
    </Link>
  )

  function invalidate() {
    void queryClient.invalidateQueries({ queryKey: teamQuery(teamId).queryKey })
    void queryClient.invalidateQueries({ queryKey: teamPlayersQuery(teamId).queryKey })
    void queryClient.invalidateQueries({ queryKey: ['panel', 'my-teams'] })
    void queryClient.invalidateQueries({ queryKey: ['panel', 'teams'] })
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
    mutationFn: (input: { playerId: string; capNumber: number }) =>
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

  const saveImage = useMutation({
    mutationFn: async (input: { bucket: MediaBucket; ownerId: string; path: string }) => {
      if (input.bucket === MEDIA_BUCKETS.teamPhoto) return setTeamPhoto(input.ownerId, input.path)
      if (input.bucket === MEDIA_BUCKETS.teamBanner) return setTeamBanner(input.ownerId, input.path)
      return setPlayerPhoto(input.ownerId, input.path)
    },
    onSuccess: () => {
      invalidate()
      notice.announce({ tone: 'success', message: 'Guardamos la imagen.' })
    },
    onError: (failure) => notice.announce({ tone: 'error', message: mediaErrorMessage(failure) }),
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
  const photo = mediaUrl(MEDIA_BUCKETS.teamPhoto, data.photo_path)

  return (
    <div>
      <BannerHeader bucket={MEDIA_BUCKETS.teamBanner} path={data.banner_path}>
      {back}
      <div className="mt-4">
        <ActionFeedback feedback={notice.feedback} onDismiss={notice.clear} />
      </div>

        <div className="mt-4">
          <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
            <div className="flex min-w-0 items-center gap-4">
              {/* La foto aparece cuando existe: un círculo con una inicial no dice nada del equipo. */}
              {photo ? (
                <img
                  src={photo}
                  alt=""
                  aria-hidden
                  className="h-16 w-16 flex-none rounded-2xl object-cover"
                />
              ) : null}
              <h1 className="screen-title rise min-w-0">{data.name}</h1>
            </div>

            {editable && !renaming ? (
              <button
                type="button"
                className="icon-action"
                aria-label="Editar equipo"
                title="Editar equipo"
                onClick={() => setRenaming(true)}
              >
                <Pencil aria-hidden className="icon" size={16} />
              </button>
            ) : null}
          </div>

          {/* Línea de datos: icono + valor, sin rótulos que repitan lo que el icono ya dice. */}
          <ul className="rise mt-4 flex flex-wrap items-center gap-x-6 gap-y-2">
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
          </ul>
        </div>
      </BannerHeader>

      {renaming && editable ? (
        <RenameForm
          name={data.name}
          busy={saveName.isPending}
          onSave={(name) => saveName.mutate(name)}
          onCancel={() => setRenaming(false)}
        />
      ) : null}

      {editable ? (
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <ImageUpload
            bucket={MEDIA_BUCKETS.teamPhoto}
            ownerId={teamId}
            label="Foto del equipo"
            actionLabel={data.photo_path ? 'Cambiar foto' : 'Agregar foto'}
            maxBytes={2 * 1024 * 1024}
            onUploaded={(path) =>
              saveImage.mutateAsync({ bucket: MEDIA_BUCKETS.teamPhoto, ownerId: teamId, path })
            }
            onError={(message) => notice.announce({ tone: 'error', message })}
          />
          <ImageUpload
            bucket={MEDIA_BUCKETS.teamBanner}
            ownerId={teamId}
            label="Banner del equipo"
            actionLabel={data.banner_path ? 'Cambiar banner' : 'Agregar banner'}
            onUploaded={(path) =>
              saveImage.mutateAsync({ bucket: MEDIA_BUCKETS.teamBanner, ownerId: teamId, path })
            }
            onError={(message) => notice.announce({ tone: 'error', message })}
          />
        </div>
      ) : null}

      <section aria-labelledby="equipo-plantel" className="mt-10">
        <h2 id="equipo-plantel" className="label flex items-center gap-2">
          <Users aria-hidden className="icon" size={14} />
          Plantel
          <span className="text-gold">{squad.length}</span>
        </h2>
        <hr className="rule mt-3" />

        {squad.length === 0 ? (
          <p className="mt-4 text-sm text-frost-dim">
            Todavía no hay deportistas en este equipo.
          </p>
        ) : (
          <ul className="mt-2">
            {squad.map((player) => (
              <SquadRow
                key={player.id}
                player={player}
                editable={editable}
                onSaveCap={(capNumber) =>
                  saveCap.mutate({ playerId: player.id, capNumber })
                }
                onPhoto={(path) =>
                  saveImage.mutateAsync({
                    bucket: MEDIA_BUCKETS.playerPhoto,
                    ownerId: player.id,
                    path,
                  })
                }
                onError={(message) => notice.announce({ tone: 'error', message })}
              />
            ))}
          </ul>
        )}
      </section>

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

/** Una fila del plantel: el gorro, la cara y el nombre. Editable cuando el rol lo permite. */
function SquadRow({
  player,
  editable,
  onSaveCap,
  onPhoto,
  onError,
}: {
  player: Player
  editable: boolean
  onSaveCap: (capNumber: number) => void
  onPhoto: (path: string) => Promise<void>
  onError: (message: string) => void
}) {
  const name = `${player.first_name}${player.last_name ? ` ${player.last_name}` : ''}`

  return (
    <li className="player-row">
      {editable ? (
        <CapField player={player} name={name} onSave={onSaveCap} />
      ) : (
        <span className="player-row__cap">{player.cap_number}</span>
      )}

      <Avatar
        name={name}
        path={player.photo_path}
        bucket={MEDIA_BUCKETS.playerPhoto}
        size={32}
        alt=""
      />

      <span className="player-row__name">{name}</span>

      {player.is_captain || player.is_vice_captain ? (
        <span className="player-badge">
          {player.is_captain ? 'C' : 'V'}
          <span className="sr-only">
            {player.is_captain ? 'Capitán' : 'Vicecapitán'}
          </span>
        </span>
      ) : null}

      {editable ? (
        <ImageUpload
          bucket={MEDIA_BUCKETS.playerPhoto}
          ownerId={player.id}
          label={`Foto de ${name}`}
          actionLabel="Foto"
          compact
          maxBytes={2 * 1024 * 1024}
          onUploaded={onPhoto}
          onError={onError}
        />
      ) : null}
    </li>
  )
}

/**
 * Gorro editable: escribe al salir del campo o con Enter, y sólo si el número cambió. Escape
 * devuelve el valor guardado: la fila no queda mintiendo sobre lo que hay en la base.
 */
function CapField({
  player,
  name,
  onSave,
}: {
  player: Player
  name: string
  onSave: (capNumber: number) => void
}) {
  const [value, setValue] = useState(String(player.cap_number))

  useEffect(() => {
    setValue(String(player.cap_number))
  }, [player.cap_number])

  function commit() {
    const next = Number(value.replace(/\D/g, ''))
    if (next === player.cap_number) return
    onSave(next)
  }

  return (
    <input
      className="cap-input"
      type="text"
      inputMode="numeric"
      value={value}
      aria-label={`Gorro de ${name}`}
      onChange={(event) => setValue(event.target.value.replace(/\D/g, '').slice(0, 2))}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault()
          event.currentTarget.blur()
        }
        if (event.key === 'Escape') setValue(String(player.cap_number))
      }}
    />
  )
}
