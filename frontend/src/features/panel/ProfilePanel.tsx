import { useEffect, useId, useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CircleAlert, TriangleAlert } from 'lucide-react'
import { ActionFeedback, useFeedback } from '@/components/ActionFeedback'
import { LoadingPanel, StatePanel } from '@/components/StatePanel'
import { refreshProfile } from '@/features/auth/session'
import { MAX_DISPLAY_NAME_LENGTH } from '@/features/auth/validation'
import { getSupabase } from '@/lib/supabase'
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
 * Mi perfil: lo único editable de la cuenta en la v1.
 *
 * El nombre visible es público (aparece como organizador) y el idioma es una preferencia de la
 * cuenta. Se guarda de verdad contra `profiles`; RLS solo permite escribir la fila propia.
 */
export function ProfilePanel({ profileId }: { profileId: string }) {
  const queryClient = useQueryClient()
  const query = useQuery(myProfileQuery(profileId))
  const { feedback, announce } = useFeedback()

  const [displayName, setDisplayName] = useState('')
  const [locale, setLocale] = useState<PanelLocale>('es')
  const [touched, setTouched] = useState(false)
  const [submitted, setSubmitted] = useState(false)

  const nameId = `profile-name-${useId()}`
  const localeId = `profile-locale-${useId()}`

  // El perfil llega después del primer render: se copia al formulario una sola vez por dato.
  useEffect(() => {
    if (!query.data) return
    setDisplayName(query.data.display_name)
    setLocale(query.data.locale === 'en' ? 'en' : 'es')
  }, [query.data])

  const save = useMutation({
    mutationFn: async (patch: { display_name: string; locale: PanelLocale }) => {
      const { error } = await getSupabase()
        .from('profiles')
        .update(patch)
        .eq('id', profileId)
      if (error) throw new Error(error.message)
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['panel', 'profile', profileId] })
      // El encabezado muestra el nombre: se refresca sin volver a entrar.
      await refreshProfile()
      announce({ tone: 'success', message: 'Guardamos tu perfil.' })
    },
    onError: () => {
      announce({
        tone: 'error',
        message: 'No pudimos guardar tu perfil. Revisá la conexión e intentá de nuevo.',
      })
    },
  })

  const error = (touched || submitted) ? nameError(displayName) : null

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSubmitted(true)
    if (nameError(displayName)) return
    save.mutate({ display_name: displayName.trim(), locale })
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
        </div>

        <ActionFeedback feedback={feedback} />

        <div className="flex flex-wrap items-center gap-4">
          <button type="submit" className="control-primary" disabled={save.isPending} aria-busy={save.isPending}>
            {save.isPending ? 'Guardando…' : 'Guardar perfil'}
          </button>
          <span className="note">Tu email no se edita desde acá.</span>
        </div>
      </form>
    </div>
  )
}
