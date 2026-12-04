import { useRef, useState } from 'react'
import { Link, useParams } from '@tanstack/react-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ChevronLeft, ImagePlus, TriangleAlert, UserRound } from 'lucide-react'
import { ActionFeedback, useFeedback } from '@/components/ActionFeedback'
import { Avatar } from '@/components/Avatar'
import { BannerHeader } from '@/components/BannerHeader'
import { ImageUpload } from '@/components/ImageUpload'
import { LoadingPanel, StatePanel } from '@/components/StatePanel'
import { useSession } from '@/features/auth/session'
import { avatarFileError } from '@/lib/avatar'
import { scheduleDayLabel } from '@/lib/labels'
import { MEDIA_BUCKETS } from '@/lib/media'
import { mediaErrorMessage, setPlayerBanner } from '@/features/tournaments/media'
import {
  playerDetailQuery,
  playerMatchHistoryQuery,
  uploadPlayerPhoto,
} from '@/features/tournaments/stats'
import { teamsQuery } from '@/features/tournaments/teams'
import { tournamentBySlugQuery } from '@/features/tournaments/tournamentDetail'

/**
 * Página de un deportista: su foto y sus números en el torneo.
 *
 * La ficha tiene lugar para la foto y para cuatro cifras; una ventana encima de la lista no lo
 * tiene. Es la misma información de la lista, con la cara de quien es y lo que hizo en el torneo.
 */
export function PanelPlayerPage() {
  const { slug, playerId } = useParams({ from: '/panel/torneos/$slug/jugadores/$playerId' })
  const tournament = useQuery(tournamentBySlugQuery(slug))
  const detail = useQuery(playerDetailQuery(tournament.data?.id ?? '', playerId))
  const history = useQuery(playerMatchHistoryQuery(tournament.data?.id ?? '', playerId))
  const teams = useQuery(teamsQuery(tournament.data?.id ?? ''))
  const session = useSession()
  const profileId = session.status === 'authenticated' ? session.user.id : null
  const notice = useFeedback()
  const queryClient = useQueryClient()
  const fileInput = useRef<HTMLInputElement>(null)
  const [uploading, setUploading] = useState(false)

  const canManage =
    tournament.data?.my_role === 'owner' ||
    tournament.data?.my_role === 'admin' ||
    tournament.data?.my_role === 'delegate' ||
    tournament.data?.my_role === 'platform_admin'

  const photo = useMutation({
    mutationFn: (file: File) => uploadPlayerPhoto(playerId, file),
    onSuccess: () => {
      void detail.refetch()
      void queryClient.invalidateQueries({ queryKey: ['panel', 'players'] })
      notice.announce({ tone: 'success', message: 'Foto actualizada.' })
    },
    onError: () => notice.announce({ tone: 'error', message: 'No pudimos subir la foto.' }),
    onSettled: () => setUploading(false),
  })

  const back = (
    <Link
      to="/panel/torneos/$slug"
      params={{ slug }}
      // Volver de la ficha devuelve a la pestaña de donde se salió, no al principio del torneo.
      search={{ seccion: 'deportistas' }}
      className="link-quiet inline-flex items-center gap-1.5 text-sm"
    >
      <ChevronLeft aria-hidden className="icon" size={14} />
      Volver al torneo
    </Link>
  )

  if (tournament.isPending || detail.isPending) {
    return (
      <div>
        {back}
        <div className="mt-4">
          <LoadingPanel label="Cargando el deportista…" />
        </div>
      </div>
    )
  }

  if (tournament.isError || detail.isError || !tournament.data) {
    return (
      <div>
        {back}
        <div className="mt-4">
          <StatePanel
            icon={TriangleAlert}
            label="Deportista"
            title="No pudimos cargar la ficha."
            action={
              <button type="button" className="control" onClick={() => void detail.refetch()}>
                Reintentar
              </button>
            }
          />
        </div>
      </div>
    )
  }

  const player = detail.data?.player ?? null

  if (!player) {
    return (
      <div>
        {back}
        <div className="mt-4">
          <StatePanel
            icon={UserRound}
            label="Deportista"
            title="No encontramos ese deportista."
          />
        </div>
      </div>
    )
  }

  const team = detail.data?.teams.find((candidate) => candidate.id === player.team_id) ?? null
  const stats = detail.data?.stats ?? null
  const fullName = `${player.first_name}${player.last_name ? ` ${player.last_name}` : ''}`
  const expelledSeconds = stats?.expulsion_seconds ?? 0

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
      <BannerHeader bucket={MEDIA_BUCKETS.playerBanner} path={player.banner_path} top={back}>
      <div className="mt-4">
        <ActionFeedback feedback={notice.feedback} onDismiss={notice.clear} />
      </div>

      <header className="mt-6 flex flex-col gap-6 sm:flex-row sm:items-start sm:gap-8">
        <div className="flex flex-col items-start gap-3">
          <Avatar
            name={fullName}
            path={player.photo_path}
            bucket="player-photos"
            size={96}
            alt={`Foto de ${fullName}`}
          />
        </div>

        <div className="min-w-0">
          <p className="label text-frost-dim">Gorro #{player.cap_number}</p>
          <h1 className="mt-1 font-display text-3xl font-semibold text-frost">{fullName}</h1>
          <p className="mt-1 text-sm text-frost-dim">
            {team?.name ?? 'Sin equipo'}
            {player.is_captain ? ' · Capitán' : player.is_vice_captain ? ' · Vicecapitán' : ''}
          </p>
        </div>
      </header>
      </BannerHeader>

      {/* Las imágenes del deportista se cambian acá, debajo de la cabecera: son datos de la ficha,
          no parte del título. */}
      {canEdit ? (
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <input
            ref={fileInput}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="sr-only"
            onChange={(event) => {
              const file = event.target.files?.[0]
              event.target.value = ''
              if (!file) return
              const problem = avatarFileError(file)
              if (problem) {
                notice.announce({ tone: 'error', message: problem })
                return
              }
              setUploading(true)
              photo.mutate(file)
            }}
          />
          <button
            type="button"
            className="control-quiet inline-flex items-center gap-1.5 text-sm"
            onClick={() => fileInput.current?.click()}
            disabled={uploading}
          >
            <ImagePlus aria-hidden className="icon" size={14} />
            {uploading ? 'Subiendo…' : player.photo_path ? 'Cambiar foto' : 'Agregar foto'}
          </button>
          <ImageUpload
            bucket={MEDIA_BUCKETS.playerBanner}
            ownerId={player.id}
            label="Banner del deportista"
            actionLabel={player.banner_path ? 'Cambiar banner' : 'Agregar banner'}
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
        </div>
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
      <section aria-label="Partidos del deportista" className="mt-10">
        <h2 className="label text-frost-dim">Partidos</h2>
        {(history.data ?? []).length === 0 ? (
          <p className="mt-2 text-sm text-frost-dim">
            Su equipo todavía no tiene partidos en el fixture.
          </p>
        ) : (
          <ul className="mt-2">
            {(history.data ?? []).map((row) => {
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
              return (
                <li
                  key={row.match_id}
                  className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-emerald/10 py-2 text-sm last:border-b-0"
                >
                  <Link
                    to="/panel/torneos/$slug/partidos/$matchId"
                    params={{ slug, matchId: row.match_id }}
                    className="link-quiet truncate"
                  >
                    {home} <span className="text-frost-dim">—</span> {away}
                  </Link>
                  <span className="flex items-center gap-4 tabular-nums">
                    <span className="text-frost-dim">
                      {scheduleDayLabel(row.scheduled_at)}
                    </span>
                    <span className={played ? 'font-semibold text-frost' : 'text-frost-dim'}>
                      {played ? `${row.home_score} — ${row.away_score}` : '—'}
                    </span>
                    <span className="w-28 text-end text-frost-dim">
                      {goals > 0 ? `${goals} ${goals === 1 ? 'gol' : 'goles'}` : ''}
                      {goals > 0 && fouls > 0 ? ' · ' : ''}
                      {fouls > 0 ? `${fouls} ${fouls === 1 ? 'falta' : 'faltas'}` : ''}
                      {goals === 0 && fouls === 0 ? '—' : ''}
                    </span>
                  </span>
                </li>
              )
            })}
          </ul>
        )}
      </section>
    </div>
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
