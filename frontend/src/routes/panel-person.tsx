import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from '@tanstack/react-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Hash, ImagePlus, Pencil, Tag, TriangleAlert, Trophy, UserRound } from 'lucide-react'
import { ActionFeedback, useFeedback } from '@/components/ActionFeedback'
import { Avatar } from '@/components/Avatar'
import { BackButton } from '@/components/BackButton'
import { BannerHeader } from '@/components/BannerHeader'
import { TextField } from '@/components/FormField'
import { ImageUpload } from '@/components/ImageUpload'
import { LoadingPanel, StatePanel } from '@/components/StatePanel'
import { StatusChip } from '@/components/StatusChip'
import { refreshProfile, useSession } from '@/features/auth/session'
import {
  personQuery,
  personSummary,
  personTournamentsQuery,
  renameProfile,
} from '@/features/people/data'
import { uploadAvatar } from '@/features/panel/avatarActions'
import { usePlatformAdminFlag } from '@/features/platformAdmin/access'
import { imageFormatError } from '@/lib/image'
import { MEDIA_BUCKETS } from '@/lib/media'
import { mediaErrorMessage, setProfileBanner } from '@/features/tournaments/media'

/**
 * Página de una persona (`/panel/personas/$profileId`): la **cuenta**, no el deportista.
 *
 * La ficha del deportista muestra el nombre declarado en el plantel y lo que hizo en un torneo;
 * acá está la persona: el nombre con el que se la ve —el apodo de `profiles.display_name`—, sus
 * fotos y los torneos en los que jugó, con el equipo y el gorro de cada uno. Es el camino de ida
 * desde una fila del plantel que tiene cuenta vinculada.
 *
 * Quién edita lo decide la base: `profiles_update_self` permite la fila propia y la del
 * administrador de plataforma, y nada más. La pantalla refleja eso y no vuelve a decidirlo.
 */
export function PanelPersonPage() {
  const { profileId } = useParams({ from: '/panel/personas/$profileId' })
  const session = useSession()
  const viewerId = session.status === 'authenticated' ? session.user.id : null
  const admin = usePlatformAdminFlag(viewerId)
  const person = useQuery(personQuery(profileId))
  const played = useQuery(personTournamentsQuery(profileId))
  const notice = useFeedback()
  const queryClient = useQueryClient()
  const fileInput = useRef<HTMLInputElement>(null)
  const [renaming, setRenaming] = useState(false)

  // Nombre propio o administración de plataforma: las dos ramas de `profiles_update_self`.
  // Mientras el rol no se sabe no se ofrece el control; un botón que aparece y se va es peor.
  const canEdit = viewerId === profileId || admin.isAdmin

  const back = <BackButton fallback={{ to: '/panel' }} />

  const refreshPerson = () => {
    void queryClient.invalidateQueries({ queryKey: ['panel', 'person', profileId] })
    // El nombre y la foto viven en la sesión cuando la persona es quien mira: el encabezado
    // cambia sin volver a entrar.
    if (viewerId === profileId) void refreshProfile()
  }

  const photo = useMutation({
    mutationFn: (file: File) => uploadAvatar(profileId, file, person.data?.avatar_path ?? null),
    onSuccess: () => {
      refreshPerson()
      notice.announce({ tone: 'success', message: 'Foto actualizada.' })
    },
    onError: (failure) =>
      notice.announce({
        tone: 'error',
        message: failure instanceof Error ? failure.message : 'No pudimos subir la foto.',
      }),
    onSettled: () => {
      if (fileInput.current) fileInput.current.value = ''
    },
  })

  const saveName = useMutation({
    mutationFn: (name: string) => renameProfile(profileId, name),
    onSuccess: () => {
      setRenaming(false)
      refreshPerson()
      notice.announce({ tone: 'success', message: 'Guardamos el nombre visible.' })
    },
    onError: () =>
      notice.announce({ tone: 'error', message: 'No pudimos guardar el nombre visible.' }),
  })

  const saveBanner = useMutation({
    mutationFn: (path: string) => setProfileBanner(profileId, path),
    onSuccess: () => {
      refreshPerson()
      notice.announce({ tone: 'success', message: 'Banner actualizado.' })
    },
    onError: (failure) => notice.announce({ tone: 'error', message: mediaErrorMessage(failure) }),
  })

  if (person.isPending) {
    return (
      <div>
        <BannerHeader bucket={MEDIA_BUCKETS.profileBanner} path={null} top={back}>
          <div className="mt-4">
            <LoadingPanel label="Cargando la persona…" />
          </div>
        </BannerHeader>
      </div>
    )
  }

  if (person.isError) {
    return (
      <div>
        <BannerHeader bucket={MEDIA_BUCKETS.profileBanner} path={null} top={back}>
          <div className="mt-4">
            <StatePanel
              icon={TriangleAlert}
              label="Error de conexión"
              title="No pudimos cargar la persona."
              action={
                <button type="button" className="control" onClick={() => void person.refetch()}>
                  Reintentar
                </button>
              }
            >
              La consulta a la base falló. El perfil sigue guardado: esto es un problema de
              conexión.
            </StatePanel>
          </div>
        </BannerHeader>
      </div>
    )
  }

  const data = person.data
  if (!data) {
    return (
      <div>
        <BannerHeader bucket={MEDIA_BUCKETS.profileBanner} path={null} top={back}>
          <div className="mt-4">
            <StatePanel icon={UserRound} label="Persona" title="No encontramos a esa persona.">
              Puede que la cuenta se haya borrado. Los deportistas cargados a mano en un plantel
              no tienen página propia.
            </StatePanel>
          </div>
        </BannerHeader>
      </div>
    )
  }

  const rows = played.data ?? []
  const summary = personSummary(rows)
  const displayName = data.display_name

  return (
    <div>
      <BannerHeader
        bucket={MEDIA_BUCKETS.profileBanner}
        path={data.banner_path}
        top={back}
        topEnd={
          canEdit ? (
            /* Sobre la foto, solo la imagen: el mismo control que la cabecera del torneo. */
            <ImageUpload
              compact
              icon={Pencil}
              bucket={MEDIA_BUCKETS.profileBanner}
              ownerId={profileId}
              label="Cambiar el banner de la persona"
              actionLabel="Banner"
              onUploaded={(path) => saveBanner.mutateAsync(path)}
              onError={(message) => notice.announce({ tone: 'error', message })}
            />
          ) : null
        }
      >
        <ActionFeedback feedback={notice.feedback} onDismiss={notice.clear} />

        <header className="mt-4 flex flex-wrap items-start gap-x-6 gap-y-4 sm:flex-nowrap">
          <div className="relative flex-none">
            <Avatar name={displayName} path={data.avatar_path} size={96} alt={`Foto de ${displayName}`} />
            {canEdit ? (
              <>
                <input
                  ref={fileInput}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="sr-only"
                  aria-label="Cambiar la foto de perfil"
                  onChange={(event) => {
                    const file = event.target.files?.[0]
                    event.target.value = ''
                    if (!file) return
                    const problem = imageFormatError(file)
                    if (problem) {
                      notice.announce({ tone: 'error', message: problem })
                      return
                    }
                    photo.mutate(file)
                  }}
                />
                {/* La acción vive **sobre** la foto, como un broche: suelta debajo del avatar
                    parecía un icono huérfano sin nada a lo que pertenecer. */}
                <button
                  type="button"
                  className="icon-action absolute -bottom-1 -right-1 rounded-full bg-emerald/15"
                  aria-label="Cambiar la foto de perfil"
                  title="Cambiar la foto de perfil"
                  disabled={photo.isPending}
                  aria-busy={photo.isPending}
                  onClick={() => fileInput.current?.click()}
                >
                  <ImagePlus aria-hidden className="icon" size={14} />
                </button>
              </>
            ) : null}
          </div>

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <h1 className="screen-title rise min-w-0">{displayName}</h1>
              {canEdit && !renaming ? (
                <button
                  type="button"
                  className="icon-action row-link-raise"
                  aria-label="Editar nombre visible"
                  title="Editar nombre visible"
                  onClick={() => setRenaming(true)}
                >
                  <Pencil aria-hidden className="icon" size={16} />
                </button>
              ) : null}
            </div>

            {/* Línea de datos: la categoría habitual y el gorro con el que suele jugar. El total
                vive en el contador del apartado, no repetido acá. */}
            {data.category || summary.cap ? (
              <ul className="rise mt-3 flex flex-wrap items-center gap-x-6 gap-y-2">
                {data.category ? (
                  <li className="flex items-center gap-2 text-sm text-frost-dim">
                    <Tag aria-hidden className="icon shrink-0" size={16} />
                    {data.category}
                  </li>
                ) : null}
                {summary.cap ? (
                  <li className="flex items-center gap-2 text-sm text-frost-dim">
                    <Hash aria-hidden className="icon shrink-0" size={16} />
                    Gorro #{summary.cap.number}
                  </li>
                ) : null}
              </ul>
            ) : null}
          </div>
        </header>
      </BannerHeader>

      {renaming && canEdit ? (
        <RenamePersonForm
          name={displayName}
          busy={saveName.isPending}
          onSave={(name) => saveName.mutate(name)}
          onCancel={() => setRenaming(false)}
        />
      ) : null}

      <section aria-labelledby="persona-torneos" className="mt-10">
        <h2 id="persona-torneos" className="label flex items-center gap-2">
          <Trophy aria-hidden className="icon" size={14} />
          Torneos
          {summary.tournaments > 0 ? (
            <span className="text-gold">{summary.tournaments}</span>
          ) : null}
        </h2>
        <hr className="rule mt-3" />

        {played.isError ? (
          <div className="mt-4">
            <StatePanel
              icon={TriangleAlert}
              label="Error de conexión"
              title="No pudimos cargar sus torneos."
              action={
                <button type="button" className="control" onClick={() => void played.refetch()}>
                  Reintentar
                </button>
              }
            />
          </div>
        ) : played.isPending ? (
          <div className="mt-4">
            <LoadingPanel label="Cargando sus torneos…" />
          </div>
        ) : rows.length === 0 ? (
          <p className="mt-4 text-sm text-frost-dim">Todavía no jugó ningún torneo.</p>
        ) : (
          <div className="panel mt-3 overflow-hidden">
            <table className="data-table data-table--stack">
              <caption className="sr-only">
                Torneos en los que jugó, con su apodo, su equipo y su número de gorro en cada uno
              </caption>
              <thead>
                <tr>
                  <th scope="col" className="cell-lead">
                    Torneo
                  </th>
                  <th scope="col">Apodo</th>
                  <th scope="col">Equipo</th>
                  <th scope="col" className="cell-num cell-end">
                    Gorro
                  </th>
                  <th scope="col">Estado</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.playerId}>
                    <th scope="row" className="cell-lead">
                      {row.tournamentSlug ? (
                        <Link
                          to="/torneos/$slug"
                          params={{ slug: row.tournamentSlug }}
                          className="table-lead-link row-link"
                        >
                          {row.tournamentName ?? 'Torneo'}
                        </Link>
                      ) : (
                        <span className="table-lead-link table-lead-link--static">
                          {row.tournamentName ?? 'Torneo'}
                        </span>
                      )}
                    </th>
                    <td data-label="Apodo">
                      {row.nickname ? `«${row.nickname}»` : '—'}
                    </td>
                    <td data-label="Equipo">{row.teamName ?? '—'}</td>
                    <td data-label="Gorro" className="cell-num cell-end">
                      {row.capNumber ?? '—'}
                    </td>
                    <td data-label="Estado">
                      {row.tournamentStatus ? (
                        <StatusChip status={row.tournamentStatus} />
                      ) : (
                        <span className="text-frost-dim">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}

/**
 * Corrección del nombre visible, en el lugar: es un dato de una línea y no justifica una ventana.
 * El campo arranca con lo que hay guardado y Escape lo deja como estaba.
 */
function RenamePersonForm({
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

  // Si la fila cambia (otra persona en la misma ruta), el formulario no queda con el nombre viejo.
  useEffect(() => setValue(name), [name])

  return (
    <form
      className="panel mt-6 flex flex-col gap-4 px-5 py-5 sm:px-6"
      onSubmit={(event) => {
        event.preventDefault()
        const next = value.trim()
        if (next.length >= 2 && next !== name) onSave(next)
        else onCancel()
      }}
    >
      <TextField label="Nombre visible" value={value} onChange={setValue} disabled={busy} />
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
