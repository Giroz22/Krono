import { useEffect, useId, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CircleAlert, TriangleAlert } from 'lucide-react'
import { ActionFeedback, useFeedback } from '@/components/ActionFeedback'
import { Avatar } from '@/components/Avatar'
import { ImageUpload } from '@/components/ImageUpload'
import { LoadingPanel, StatePanel } from '@/components/StatePanel'
import { refreshProfile } from '@/features/auth/session'
import { MAX_DISPLAY_NAME_LENGTH } from '@/features/auth/validation'
import { imageFormatError } from '@/lib/image'
import { MEDIA_BUCKETS, mediaUrl } from '@/lib/media'
import { getSupabase } from '@/lib/supabase'
import { mediaErrorMessage, setProfileBanner } from '@/features/tournaments/media'
import { clearAvatar, uploadAvatar } from './avatarActions'
import { PLAYER_CATEGORIES } from '@/features/tournaments/playerCategories'
import { PANEL_LOCALES, localeLabel, myProfileQuery, type PanelLocale } from './data'

const MIN_DISPLAY_NAME_LENGTH = 2

function nameError(value: string): string | null {
  const name = value.trim()
  if (name.length < MIN_DISPLAY_NAME_LENGTH) {
    return 'El nombre visible necesita al menos 2 caracteres.'
  }
  if (name.length > MAX_DISPLAY_NAME_LENGTH) {
    return `El nombre admite hasta ${MAX_DISPLAY_NAME_LENGTH} caracteres.`
  }
  return null
}

/**
 * Mi perfil: lo editable de la cuenta en la v1 — foto, nombre visible e idioma.
 *
 * El nombre visible es público (aparece como organizador) y el idioma es una preferencia de la
 * cuenta. Se guarda de verdad contra `profiles`; RLS solo permite escribir la fila propia.
 *
 * La foto son dos escrituras ordenadas: el objeto en Storage y la ruta en `profiles.avatar_path`.
 * Después de guardar se refresca la sesión, así el encabezado cambia sin recargar la página.
 */
export function ProfilePanel({ profileId }: { profileId: string }) {
  const queryClient = useQueryClient()
  const query = useQuery(myProfileQuery(profileId))
  const formNotice = useFeedback()
  const avatarNotice = useFeedback()

  const [displayName, setDisplayName] = useState('')
  const [locale, setLocale] = useState<PanelLocale>('es')
  const [category, setCategory] = useState('')
  const [touched, setTouched] = useState(false)
  const [submitted, setSubmitted] = useState(false)

  const fileRef = useRef<HTMLInputElement>(null)
  const nameId = `profile-name-${useId()}`
  const localeId = `profile-locale-${useId()}`
  const categoryId = `profile-category-${useId()}`
  const avatarInputId = `profile-avatar-${useId()}`

  const avatarPath = query.data?.avatar_path ?? null
  const bannerPath = query.data?.banner_path ?? null
  const avatarName = query.data?.display_name ?? displayName

  const refreshSavedProfile = async () => {
    await queryClient.invalidateQueries({ queryKey: ['panel', 'profile', profileId] })
    // Nombre y foto del encabezado cambian sin volver a entrar.
    await refreshProfile()
  }

  // El perfil llega después del primer render: se copia al formulario una sola vez por dato.
  useEffect(() => {
    if (!query.data) return
    setDisplayName(query.data.display_name)
    setLocale(query.data.locale === 'en' ? 'en' : 'es')
    setCategory(query.data.category ?? '')
  }, [query.data])

  const save = useMutation({
    mutationFn: async (patch: {
      display_name: string
      locale: PanelLocale
      category: string | null
    }) => {
      const { error } = await getSupabase()
        .from('profiles')
        .update(patch)
        .eq('id', profileId)
      if (error) throw new Error(error.message)
    },
    onSuccess: async () => {
      await refreshSavedProfile()
      formNotice.announce({ tone: 'success', message: 'Guardamos tu perfil.' })
    },
    onError: () => {
      formNotice.announce({
        tone: 'error',
        message: 'No pudimos guardar tu perfil. Revisá la conexión e intentá de nuevo.',
      })
    },
  })

  const uploadPhoto = useMutation({
    mutationFn: (file: File) => uploadAvatar(profileId, file, avatarPath),
    onSuccess: async () => {
      await refreshSavedProfile()
      avatarNotice.announce({ tone: 'success', message: 'Listo: cambiamos tu foto de perfil.' })
    },
    onError: (failure) => {
      avatarNotice.announce({
        tone: 'error',
        message:
          failure instanceof Error
            ? failure.message
            : 'No pudimos subir la foto. Revisá la conexión e intentá de nuevo.',
      })
    },
    onSettled: () => {
      // El input se vacía para que elegir el mismo archivo otra vez vuelva a disparar el cambio.
      if (fileRef.current) fileRef.current.value = ''
    },
  })

  const saveBanner = useMutation({
    mutationFn: (path: string) => setProfileBanner(profileId, path),
    onSuccess: async (_data, path) => {
      await queryClient.invalidateQueries({ queryKey: ['panel', 'profile', profileId] })
      avatarNotice.announce({
        tone: 'success',
        message: path === '' ? 'Quitamos tu banner.' : 'Listo: cambiamos tu banner.',
      })
    },
    onError: (failure) =>
      avatarNotice.announce({ tone: 'error', message: mediaErrorMessage(failure) }),
  })

  const removePhoto = useMutation({
    mutationFn: () => clearAvatar(profileId, avatarPath),
    onSuccess: async () => {
      await refreshSavedProfile()
      avatarNotice.announce({ tone: 'success', message: 'Quitamos tu foto de perfil.' })
    },
    onError: () => {
      avatarNotice.announce({
        tone: 'error',
        message: 'No pudimos quitar la foto. Revisá la conexión e intentá de nuevo.',
      })
    },
  })

  const error = (touched || submitted) ? nameError(displayName) : null
  const photoBusy = uploadPhoto.isPending || removePhoto.isPending

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSubmitted(true)
    if (nameError(displayName)) return
    save.mutate({ display_name: displayName.trim(), locale, category: category === '' ? null : category })
  }

  function handlePhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (!file) return

    const problem = imageFormatError(file)
    if (problem) {
      // El archivo no se sube: se dice por qué y el input vuelve a su estado vacío.
      event.target.value = ''
      avatarNotice.announce({ tone: 'error', message: problem })
      return
    }

    uploadPhoto.mutate(file)
  }

  if (query.isPending) return <LoadingPanel label="Cargando tu perfil…" />

  if (query.isError) {
    return (
      <StatePanel
        icon={TriangleAlert}
        label="Error de conexión"
        title="No pudimos cargar tu perfil."
        action={
          <button type="button" className="control" onClick={() => void query.refetch()}>
            Reintentar
          </button>
        }
      >
        La consulta a la base falló. Tu perfil sigue guardado; esto es un problema de conexión.
      </StatePanel>
    )
  }

  return (
    <div className="panel px-5 py-6 sm:px-7">
      <section aria-labelledby={`${avatarInputId}-title`} className="flex flex-col gap-5 sm:flex-row sm:items-center sm:gap-6">
        <Avatar name={avatarName} path={avatarPath} size={96} alt={`Foto de perfil de ${avatarName}`} />

        <div className="flex min-w-0 flex-col gap-3">
          <h3 id={`${avatarInputId}-title`} className="label">
            Foto de perfil
          </h3>

          <div className="flex flex-wrap items-center gap-3">
            {/* La etiqueta es el control visible; el input real sigue enfocable por teclado. */}
            <label
              className="control-quiet avatar-upload"
              htmlFor={avatarInputId}
              aria-disabled={photoBusy}
              aria-busy={uploadPhoto.isPending}
            >
              {uploadPhoto.isPending ? 'Subiendo…' : avatarPath ? 'Cambiar foto' : 'Subir foto'}
            </label>
            <input
              ref={fileRef}
              id={avatarInputId}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={handlePhoto}
              disabled={photoBusy}
              aria-describedby={`${avatarInputId}-hint`}
              className="avatar-upload__input"
            />

            {avatarPath ? (
              <button
                type="button"
                className="control-quiet"
                onClick={() => removePhoto.mutate()}
                disabled={photoBusy}
                aria-busy={removePhoto.isPending}
              >
                {removePhoto.isPending ? 'Quitando…' : 'Quitar foto'}
              </button>
            ) : null}
          </div>

          <p className="field-hint" id={`${avatarInputId}-hint`}>
            PNG, JPEG o WebP, hasta 2 MB. Se recorta en círculo y se ve en el encabezado y en tu
            perfil.
          </p>

          <ActionFeedback feedback={avatarNotice.feedback} onDismiss={avatarNotice.clear} />
        </div>
      </section>

      {/* El banner es la cabecera de la propia pantalla: se cambia acá y se ve arriba de Ajustes. */}
      <section aria-labelledby={`${avatarInputId}-banner`} className="mt-6">
        <h3 id={`${avatarInputId}-banner`} className="label">
          Banner
        </h3>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          {bannerPath ? (
            <img
              src={mediaUrl(MEDIA_BUCKETS.profileBanner, bannerPath) ?? undefined}
              alt=""
              aria-hidden
              className="h-16 w-40 flex-none rounded-xl object-cover"
            />
          ) : null}
          <ImageUpload
            bucket={MEDIA_BUCKETS.profileBanner}
            ownerId={profileId}
            label="Banner de tu perfil"
            actionLabel={bannerPath ? 'Cambiar banner' : 'Agregar banner'}
            onUploaded={(path) => saveBanner.mutateAsync(path)}
            onError={(message) => avatarNotice.announce({ tone: 'error', message })}
          />
          {bannerPath ? (
            <button
              type="button"
              className="control-quiet"
              onClick={() => saveBanner.mutate('')}
              disabled={saveBanner.isPending}
              aria-busy={saveBanner.isPending}
            >
              {saveBanner.isPending ? 'Quitando…' : 'Quitar banner'}
            </button>
          ) : null}
        </div>
        <p className="field-hint mt-2">
          PNG, JPEG o WebP, hasta 4 MB. Es la imagen de arriba de tu pantalla de ajustes.
        </p>
      </section>

      <hr className="rule my-6" />

      <form noValidate onSubmit={handleSubmit} aria-busy={save.isPending} className="flex flex-col gap-6">
        <div className="grid gap-5 sm:grid-cols-2">
          <div className="field">
            <label htmlFor={nameId} className="label">
              Nombre visible
            </label>
            <input
              id={nameId}
              className="field-input"
              type="text"
              value={displayName}
              onChange={(event) => setDisplayName(event.target.value)}
              onBlur={() => setTouched(true)}
              autoComplete="name"
              maxLength={MAX_DISPLAY_NAME_LENGTH + 20}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? `${nameId}-error` : `${nameId}-hint`}
              disabled={save.isPending}
            />
            {error ? (
              <p className="field-error" id={`${nameId}-error`} aria-live="polite">
                <CircleAlert aria-hidden className="icon" size={14} />
                <span>{error}</span>
              </p>
            ) : (
              <p className="field-hint" id={`${nameId}-hint`}>
                Es el nombre con el que te ven las demás personas. {MAX_DISPLAY_NAME_LENGTH}{' '}
                caracteres como máximo.
              </p>
            )}
          </div>

          <div className="field">
            <label htmlFor={localeId} className="label">
              Idioma
            </label>
            <select
              id={localeId}
              className="field-input"
              value={locale}
              onChange={(event) => setLocale(event.target.value === 'en' ? 'en' : 'es')}
              aria-describedby={`${localeId}-hint`}
              disabled={save.isPending}
            >
              {PANEL_LOCALES.map((value) => (
                <option key={value} value={value}>
                  {localeLabel(value)}
                </option>
              ))}
            </select>
            <p className="field-hint" id={`${localeId}-hint`}>
              Se guarda en tu perfil. Hoy la interfaz está en español; el idioma se aplica cuando
              la traducción al inglés esté publicada.
            </p>
          </div>

          <div className="field">
            <label htmlFor={categoryId} className="label">
              Categoría
            </label>
            <select
              id={categoryId}
              className="field-input"
              value={category}
              onChange={(event) => setCategory(event.target.value)}
              aria-describedby={`${categoryId}-hint`}
              disabled={save.isPending}
            >
              <option value="">Sin categoría</option>
              {PLAYER_CATEGORIES.map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
            <p className="field-hint" id={`${categoryId}-hint`}>
              Opcional: la categoría en la que solés jugar. La del torneo se define en cada plantel.
            </p>
          </div>
        </div>

        <ActionFeedback feedback={formNotice.feedback} onDismiss={formNotice.clear} />

        <div className="flex flex-wrap items-center gap-4">
          <button type="submit" className="control-primary" disabled={save.isPending} aria-busy={save.isPending}>
            {save.isPending ? 'Guardando…' : 'Guardar perfil'}
          </button>
        </div>
      </form>
    </div>
  )
}
