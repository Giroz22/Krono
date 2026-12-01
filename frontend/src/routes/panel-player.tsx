import { useRef, useState } from 'react'
import { Link, useParams } from '@tanstack/react-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ChevronLeft, ImagePlus, TriangleAlert, UserRound } from 'lucide-react'
import { ActionFeedback, useFeedback } from '@/components/ActionFeedback'
import { Avatar } from '@/components/Avatar'
import { LoadingPanel, StatePanel } from '@/components/StatePanel'
import { avatarFileError } from '@/lib/avatar'
import { playerDetailQuery, uploadPlayerPhoto } from '@/features/tournaments/stats'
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
  const notice = useFeedback()
  const queryClient = useQueryClient()
  const fileInput = useRef<HTMLInputElement>(null)
  const [uploading, setUploading] = useState(false)

  const canManage =
    tournament.data?.my_role === 'owner' ||
    tournament.data?.my_role === 'admin' ||
    tournament.data?.my_role === 'delegate'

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

  return (
    <div>
      {back}
      <ActionFeedback feedback={notice.feedback} onDismiss={notice.clear} />

      <header className="mt-6 flex flex-col gap-6 sm:flex-row sm:items-start sm:gap-8">
        <div className="flex flex-col items-start gap-3">
          <Avatar
            name={fullName}
            path={player.photo_path}
            bucket="player-photos"
            size={96}
            alt={`Foto de ${fullName}`}
          />
          {canManage ? (
            <>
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
            </>
          ) : null}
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

      <section aria-label="Estadísticas del deportista" className="mt-8">
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <Figure label="Goles" value={String(stats?.goals ?? 0)} />
          <Figure label="Faltas" value={String(stats?.fouls ?? 0)} />
          <Figure label="Expulsiones" value={String(stats?.expulsions ?? 0)} />
          <Figure label="Expulsado" value={minutes(expelledSeconds)} />
        </div>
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
