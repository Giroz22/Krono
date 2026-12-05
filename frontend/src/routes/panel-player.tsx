import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from '@tanstack/react-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ImagePlus,
  Pencil,
  Shield,
  Swords,
  Tag,
  TriangleAlert,
  UserRound,
  Users,
} from 'lucide-react'
import { ActionFeedback, useFeedback } from '@/components/ActionFeedback'
import { Avatar } from '@/components/Avatar'
import { BackButton } from '@/components/BackButton'
import { BannerHeader } from '@/components/BannerHeader'
import { TextField } from '@/components/FormField'
import { ImageUpload } from '@/components/ImageUpload'
import { LoadingPanel, StatePanel } from '@/components/StatePanel'
import { useSession } from '@/features/auth/session'
import { personQuery } from '@/features/people/data'
import { CapColorSwatch } from '@/features/tournaments/capColor'
import { scheduleDayLabel } from '@/lib/labels'
import { imageFormatError } from '@/lib/image'
import { MEDIA_BUCKETS } from '@/lib/media'
import { mediaErrorMessage, setPlayerBanner } from '@/features/tournaments/media'
import {
  playerDetailQuery,
  playerMatchHistoryQuery,
  uploadPlayerPhoto,
} from '@/features/tournaments/stats'
import {
  playerErrorMessage,
  playerPhoto,
  setPlayerNickname,
} from '@/features/tournaments/players'
import { teamsQuery } from '@/features/tournaments/teams'
import { tournamentBySlugQuery } from '@/features/tournaments/tournamentDetail'

/**
 * Página de un deportista: su foto y sus números en el torneo.
 *
 * La ficha tiene lugar para la foto y para cuatro cifras; una ventana encima de la lista no lo
 * tiene. Es la misma información de la lista, con la cara de quien es y lo que hizo en el torneo.
 *
 * La cabecera es la del torneo: la foto del deportista ocupa la franja de arriba, la vuelta va en
 * el borde superior izquierdo y el lápiz de la imagen en el extremo opuesto. Debajo, su foto, el
 * gorro, el nombre y su equipo; después las cifras y, al final, los partidos como tabla.
 */
export function PanelPlayerPage() {
  const { slug, playerId } = useParams({ from: '/panel/torneos/$slug/jugadores/$playerId' })
  const tournament = useQuery(tournamentBySlugQuery(slug))
  // Las consultas de la ficha esperan al torneo: sin su id no hay nada que pedir, y un pedido con
  // el id vacío no devuelve una lista vacía, devuelve un error de tipo que la pantalla confundiría
  // con un corte de red —justo lo que ve quien no tiene acceso al torneo—.
  const tournamentId = tournament.data?.id ?? ''
  const ready = tournamentId !== ''
  const detail = useQuery({ ...playerDetailQuery(tournamentId, playerId), enabled: ready })
  const history = useQuery({ ...playerMatchHistoryQuery(tournamentId, playerId), enabled: ready })
  const teams = useQuery({ ...teamsQuery(tournamentId), enabled: ready })
  const session = useSession()
  const profileId = session.status === 'authenticated' ? session.user.id : null
  const notice = useFeedback()
  const queryClient = useQueryClient()
  const fileInput = useRef<HTMLInputElement>(null)
  const [uploading, setUploading] = useState(false)
  const [editingNickname, setEditingNickname] = useState(false)

  // La cuenta detrás del deportista, para nombrar la puerta a su página. Solo se pide cuando la
  // fila del plantel tiene `user_id`: sin cuenta no hay persona a la que ir.
  const personId = detail.data?.player?.user_id ?? ''
  const person = useQuery({ ...personQuery(personId), enabled: personId !== '' })

  const canManage =
    tournament.data?.my_role === 'owner' ||
    tournament.data?.my_role === 'admin' ||
    tournament.data?.my_role === 'delegate' ||
    tournament.data?.my_role === 'platform_admin'

  const nickname = useMutation({
    mutationFn: (value: string | null) => setPlayerNickname(playerId, value),
    onSuccess: () => {
      setEditingNickname(false)
      void detail.refetch()
      void queryClient.invalidateQueries({ queryKey: ['panel', 'players'] })
      void queryClient.invalidateQueries({ queryKey: ['panel', 'person'] })
      void queryClient.invalidateQueries({ queryKey: ['team'] })
      notice.announce({ tone: 'success', message: 'Guardamos el apodo.' })
    },
    onError: (failure) =>
      notice.announce({ tone: 'error', message: playerErrorMessage(failure) }),
  })

  const photo = useMutation({
    mutationFn: (file: File) => uploadPlayerPhoto(playerId, file),
    onSuccess: () => {
      void detail.refetch()
      void queryClient.invalidateQueries({ queryKey: ['panel', 'players'] })
      notice.announce({ tone: 'success', message: 'Foto actualizada.' })
    },
    onError: (failure) =>
      notice.announce({
        tone: 'error',
        message: failure instanceof Error ? failure.message : 'No pudimos subir la foto.',
      }),
    onSettled: () => setUploading(false),
  })

  // Volver devuelve a la pestaña de donde se salió —Deportistas—, no al principio del torneo. Si
  // el torneo no está a la vista de quien mira, el respaldo es el panel: mandarlo a una ficha que
  // tampoco puede abrir sería una salida que no sale.
  const back = (
    <BackButton
      fallback={
        tournament.data
          ? {
              to: '/panel/torneos/$slug',
              params: { slug },
              search: { seccion: 'deportistas' },
            }
          : { to: '/panel' }
      }
    />
  )

  if (tournament.isPending) {
    return (
      <div>
        <BannerHeader bucket={MEDIA_BUCKETS.playerBanner} path={null} top={back}>
          <div className="mt-4">
            <LoadingPanel label="Cargando el deportista…" />
          </div>
        </BannerHeader>
      </div>
    )
  }

  if (tournament.isError) {
    return (
      <div>
        <BannerHeader bucket={MEDIA_BUCKETS.playerBanner} path={null} top={back}>
          <div className="mt-4">
            <StatePanel
              icon={TriangleAlert}
              label="Error de conexión"
              title="No pudimos cargar la ficha."
              action={
                <button type="button" className="control" onClick={() => void tournament.refetch()}>
                  Reintentar
                </button>
              }
            >
              La consulta a la base falló. El torneo sigue guardado: esto es un problema de
              conexión, no una pérdida de datos.
            </StatePanel>
          </div>
        </BannerHeader>
      </div>
    )
  }

  // Sin torneo no hay ficha: o no existe, o esta cuenta no lo ve. No es un error de conexión, así
  // que no se ofrece reintentar — reintentar no cambia lo que la RLS deja ver.
  if (!tournament.data) {
    return (
      <div>
        <BannerHeader bucket={MEDIA_BUCKETS.playerBanner} path={null} top={back}>
          <div className="mt-4">
            <StatePanel
              icon={TriangleAlert}
              label="Torneo no disponible"
              title="No encontramos el torneo de esta ficha."
            >
              Puede que se haya borrado o que esta cuenta no tenga acceso: un torneo en borrador
              solo lo ven su organizador y el staff que lo opera.
            </StatePanel>
          </div>
        </BannerHeader>
      </div>
    )
  }

  if (detail.isPending) {
    return (
      <div>
        <BannerHeader bucket={MEDIA_BUCKETS.playerBanner} path={null} top={back}>
          <div className="mt-4">
            <LoadingPanel label="Cargando el deportista…" />
          </div>
        </BannerHeader>
      </div>
    )
  }

  if (detail.isError) {
    return (
      <div>
        <BannerHeader bucket={MEDIA_BUCKETS.playerBanner} path={null} top={back}>
          <div className="mt-4">
            <StatePanel
              icon={TriangleAlert}
              label="Error de conexión"
              title="No pudimos cargar la ficha."
              action={
                <button type="button" className="control" onClick={() => void detail.refetch()}>
                  Reintentar
                </button>
              }
            >
              La consulta a la base falló. La ficha sigue guardada: esto es un problema de
              conexión.
            </StatePanel>
          </div>
        </BannerHeader>
      </div>
    )
  }

  const player = detail.data?.player ?? null

  if (!player) {
    return (
      <div>
        <BannerHeader bucket={MEDIA_BUCKETS.playerBanner} path={null} top={back}>
          <div className="mt-4">
            <StatePanel
              icon={UserRound}
              label="Deportista"
              title="No encontramos ese deportista."
            />
          </div>
        </BannerHeader>
      </div>
    )
  }

  const team = detail.data?.teams.find((candidate) => candidate.id === player.team_id) ?? null
  const stats = detail.data?.stats ?? null
  const fullName = `${player.first_name}${player.last_name ? ` ${player.last_name}` : ''}`
  const expelledSeconds = stats?.expulsion_seconds ?? 0
  const matches = history.data ?? []

  /**
   * La foto y el banner de la propia fila también son de la persona vinculada (`SCOPE-V1` §10):
   * la base lo decide con `app.can_edit_player` y acá se refleja para no ofrecer lo que va a
   * fallar. Un torneo terminado ya no se edita.
   */
  const canEdit =
    (canManage || (profileId !== null && player.user_id === profileId)) &&
    tournament.data.status !== 'finished'

  return (
    <div>
      {/* La franja del deportista. El lápiz es la imagen del banner y vive en el borde superior,
          igual que en la ficha del torneo; la foto se cambia desde su propio icono. */}
      <BannerHeader
        bucket={MEDIA_BUCKETS.playerBanner}
        path={player.banner_path}
        top={back}
        topEnd={
          canEdit ? (
            <ImageUpload
              compact
              icon={Pencil}
              bucket={MEDIA_BUCKETS.playerBanner}
              ownerId={player.id}
              label="Cambiar la imagen del deportista"
              actionLabel="Imagen"
              onUploaded={async (path) => {
                try {
                  await setPlayerBanner(player.id, path)
                  await detail.refetch()
                  notice.announce({ tone: 'success', message: 'Banner actualizado.' })
                } catch (failure) {
                  notice.announce({ tone: 'error', message: mediaErrorMessage(failure) })
                }
              }}
              onError={(message) => notice.announce({ tone: 'error', message })}
            />
          ) : null
        }
      >
        <ActionFeedback feedback={notice.feedback} onDismiss={notice.clear} />

        <header className="mt-4 flex flex-wrap items-start gap-x-6 gap-y-4 sm:flex-nowrap">
          <div className="relative flex-none">
            <Avatar
              name={fullName}
              path={playerPhoto(player)?.path}
              bucket={playerPhoto(player)?.bucket}
              size={96}
              alt={`Foto de ${fullName}`}
            />
            {canEdit ? (
              <>
                <input
                  ref={fileInput}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="sr-only"
                  aria-label="Cambiar la foto del deportista"
                  onChange={(event) => {
                    const file = event.target.files?.[0]
                    event.target.value = ''
                    if (!file) return
                    const problem = imageFormatError(file)
                    if (problem) {
                      notice.announce({ tone: 'error', message: problem })
                      return
                    }
                    setUploading(true)
                    photo.mutate(file)
                  }}
                />
                {/* La acción vive **sobre** la foto, como un broche: suelta al pie del encabezado
                    parecía un icono huérfano sin nada a lo que pertenecer. */}
                <button
                  type="button"
                  className="icon-action absolute -bottom-1 -right-1 rounded-full bg-emerald/15"
                  aria-label="Cambiar la foto del deportista"
                  title="Cambiar la foto del deportista"
                  disabled={uploading}
                  aria-busy={uploading}
                  onClick={() => fileInput.current?.click()}
                >
                  <ImagePlus aria-hidden className="icon" size={14} />
                </button>
              </>
            ) : null}
          </div>

          <div className="min-w-0">
            <p className="label text-frost-dim">
              {player.cap_number ? `Gorro #${player.cap_number}` : 'Sin gorra todavía'}
            </p>
            <h1 className="screen-title rise mt-1">{fullName}</h1>
            {player.nickname ? (
              <p className="rise mt-1 text-sm text-frost-dim">«{player.nickname}»</p>
            ) : null}

            <ul className="rise mt-3 flex flex-wrap items-center gap-x-6 gap-y-2">
              <li className="flex items-center gap-2 text-sm text-frost-dim">
                <Users aria-hidden className="icon shrink-0" size={16} />
                {team?.name ?? 'Sin equipo'}
              </li>
              <li className="flex items-center gap-2 text-sm text-frost-dim">
                <Tag aria-hidden className="icon shrink-0" size={16} />
                {player.category ?? 'Sin categoría'}
              </li>
              {player.is_captain || player.is_vice_captain ? (
                <li className="flex items-center gap-2 text-sm text-frost-dim">
                  <Shield aria-hidden className="icon shrink-0" size={16} />
                  {player.is_captain ? 'Capitán' : 'Vicecapitán'}
                </li>
              ) : null}
              {canEdit ? (
                <li>
                  <button
                    type="button"
                    className="inline-flex items-center gap-2 text-sm text-frost-dim transition-colors hover:text-frost"
                    onClick={() => setEditingNickname(true)}
                  >
                    <Pencil aria-hidden className="icon shrink-0" size={16} />
                    {player.nickname ? 'Editar apodo' : 'Agregar apodo'}
                  </button>
                </li>
              ) : null}
              {/* La puerta a la persona: solo cuando el plantel apunta a una cuenta. */}
              {player.user_id ? (
                <li className="flex items-center gap-2 text-sm text-frost-dim">
                  <UserRound aria-hidden className="icon shrink-0" size={16} />
                  <Link
                    to="/panel/personas/$profileId"
                    params={{ profileId: player.user_id }}
                    className="link-quiet"
                  >
                    {person.data?.display_name ?? 'Ver persona'}
                  </Link>
                </li>
              ) : null}
            </ul>
          </div>
        </header>
      </BannerHeader>

      {editingNickname && canEdit ? (
        <NicknameForm
          nickname={player.nickname ?? ''}
          busy={nickname.isPending}
          onSave={(value) => nickname.mutate(value)}
          onCancel={() => setEditingNickname(false)}
        />
      ) : null}

      <section aria-label="Estadísticas del deportista" className="mt-8">
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <Figure label="Goles" value={String(stats?.goals ?? 0)} />
          <Figure label="Faltas" value={String(stats?.fouls ?? 0)} />
          <Figure label="Expulsiones" value={String(stats?.expulsions ?? 0)} />
          <Figure label="Expulsado" value={minutes(expelledSeconds)} />
        </div>
      </section>

      {/* Historial: los partidos de su equipo, con el resultado y lo que aportó en cada uno. */}
      <section aria-labelledby="deportista-partidos" className="mt-10">
        <h2 id="deportista-partidos" className="label flex items-center gap-2">
          <Swords aria-hidden className="icon" size={14} />
          Partidos
          {matches.length > 0 ? <span className="text-gold">{matches.length}</span> : null}
        </h2>
        <hr className="rule mt-3" />

        {history.isError ? (
          <div className="mt-4">
            <StatePanel
              icon={TriangleAlert}
              label="Error de conexión"
              title="No pudimos cargar sus partidos."
              action={
                <button type="button" className="control" onClick={() => void history.refetch()}>
                  Reintentar
                </button>
              }
            />
          </div>
        ) : history.isPending ? (
          <div className="mt-4">
            <LoadingPanel label="Cargando sus partidos…" />
          </div>
        ) : matches.length === 0 ? (
          <p className="mt-4 text-sm text-frost-dim">
            Su equipo todavía no tiene partidos en el fixture.
          </p>
        ) : (
          <div className="panel mt-3 overflow-hidden">
            <table className="data-table data-table--stack">
              <caption className="sr-only">
                Partidos del deportista con la fecha, el marcador y su aporte en cada uno
              </caption>
              <thead>
                <tr>
                  <th scope="col" className="cell-lead">
                    Partido
                  </th>
                  <th scope="col">Fecha</th>
                  <th scope="col" className="cell-num cell-end">
                    Marcador
                  </th>
                  <th scope="col">Aporte</th>
                </tr>
              </thead>
              <tbody>
                {matches.map((row) => {
                  const home =
                    teams.data?.find((candidate) => candidate.id === row.home_team_id)?.name ??
                    row.home_label ??
                    'Local'
                  const away =
                    teams.data?.find((candidate) => candidate.id === row.away_team_id)?.name ??
                    row.away_label ??
                    'Visitante'
                  const played = row.clock_state !== 'idle'
                  const goals = row.goals ?? 0
                  const fouls = row.fouls ?? 0
                  const contribution = [
                    goals > 0 ? `${goals} ${goals === 1 ? 'gol' : 'goles'}` : null,
                    fouls > 0 ? `${fouls} ${fouls === 1 ? 'falta' : 'faltas'}` : null,
                  ].filter(Boolean)

                  return (
                    <tr key={row.match_id}>
                      <th scope="row" className="cell-lead">
                        <Link
                          to="/panel/torneos/$slug/partidos/$matchId"
                          params={{ slug, matchId: row.match_id }}
                          className="table-lead-link row-link"
                        >
                          <CapColorSwatch side="home" whiteSide={row.white_side} />
                          {home} <span className="text-frost-dim">—</span>{' '}
                          <CapColorSwatch side="away" whiteSide={row.white_side} />
                          {away}
                        </Link>
                      </th>
                      <td data-label="Fecha" className="cell-num">
                        {scheduleDayLabel(row.scheduled_at)}
                      </td>
                      <td data-label="Marcador" className="cell-num cell-end">
                        {played ? (
                          <span className="text-frost">
                            {row.home_score} — {row.away_score}
                          </span>
                        ) : (
                          <span className="text-frost-dim">—</span>
                        )}
                      </td>
                      <td data-label="Aporte">
                        {contribution.length > 0 ? (
                          contribution.join(' · ')
                        ) : (
                          <span className="text-frost-dim">—</span>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}

/** Corrección del apodo, en el lugar: es una línea y no justifica una ventana. */
function NicknameForm({
  nickname,
  busy,
  onSave,
  onCancel,
}: {
  nickname: string
  busy: boolean
  onSave: (nickname: string | null) => void
  onCancel: () => void
}) {
  const [value, setValue] = useState(nickname)

  useEffect(() => setValue(nickname), [nickname])

  return (
    <form
      className="panel mt-6 flex flex-col gap-4 px-5 py-5 sm:px-6"
      onSubmit={(event) => {
        event.preventDefault()
        const next = value.trim()
        if (next === nickname) {
          onCancel()
          return
        }
        onSave(next === '' ? null : next)
      }}
    >
      <TextField
        label="Apodo"
        value={value}
        onChange={setValue}
        placeholder="Pulpo"
        maxLength={30}
        disabled={busy}
      />
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" className="control-primary" disabled={busy} aria-busy={busy}>
          {busy ? 'Guardando…' : 'Guardar apodo'}
        </button>
        <button type="button" className="control-quiet" onClick={onCancel}>
          Cancelar
        </button>
      </div>
    </form>
  )
}

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <div className="panel px-4 py-4">
      <p className="label text-frost-dim">{label}</p>
      <p className="mt-1 font-display text-3xl font-semibold tabular-nums text-frost">{value}</p>
    </div>
  )
}

/** Segundos de expulsión a «m:ss», que es como se lee un tiempo en la piscina. */
function minutes(totalSeconds: number): string {
  const safe = Math.max(0, Math.round(totalSeconds))
  const mins = Math.floor(safe / 60)
  const secs = safe % 60
  return `${mins}:${String(secs).padStart(2, '0')}`
}
