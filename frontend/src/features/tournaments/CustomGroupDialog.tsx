import { useState, type FormEvent } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { CircleAlert, Trash2 } from 'lucide-react'
import { Dialog } from '@/components/Dialog'
import { TextField } from '@/components/FormField'
import type { CustomGroup } from './fixture'
import {
  createCustomGroup,
  customGroupsQuery,
  customMatchErrorMessage,
  deleteCustomGroup,
  matchesQuery,
  updateCustomGroup,
} from './fixture'

const TITLE_MAX = 60

/**
 * Alta y edición de un agrupador del canva.
 *
 * Un agrupador es una caja del mapa con nombre —«Grupo A», «Copa de plata»— que contiene cruces y
 * alimenta a los que consumen una posición suya. Por eso se nombra acá y no se edita directamente
 * sobre el lienzo: el nombre es la única cosa que no se puede arrastrar.
 *
 * En la edición la baja vive en la misma ventana y pide confirmación, porque borrar la caja no
 * borra sus cruces: quedan sin grupo y pierden el origen que la citaba (`1º Grupo A`). Eso no se
 * deshace, así que no se hace de un toque.
 */
export function CustomGroupDialog({
  tournamentId,
  group,
  defaultPosition,
  onSaved,
  onClose,
}: {
  tournamentId: string
  /** `null` es alta; un agrupador, edición. */
  group: CustomGroup | null
  /** Dónde nace la caja nueva: debajo de las que ya están en el mapa. */
  defaultPosition: { x: number; y: number }
  onSaved: (message: string) => void
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  const [title, setTitle] = useState(group?.title ?? '')
  const [error, setError] = useState<string | null>(null)
  const [failure, setFailure] = useState<string | null>(null)
  const [confirming, setConfirming] = useState(false)

  const save = useMutation({
    mutationFn: async (value: string): Promise<void> => {
      if (group) {
        await updateCustomGroup(group.id, {
          title: value,
          positionX: group.position_x,
          positionY: group.position_y,
        })
        return
      }
      await createCustomGroup(tournamentId, {
        title: value,
        positionX: defaultPosition.x,
        positionY: defaultPosition.y,
      })
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: customGroupsQuery(tournamentId).queryKey })
      onSaved(group ? 'Grupo actualizado.' : 'Grupo agregado.')
    },
    onError: (failure) =>
      setFailure(customMatchErrorMessage(failure, 'No pudimos guardar el grupo. Probá de nuevo.')),
  })

  const remove = useMutation({
    mutationFn: async () => {
      if (!group) throw new Error('custom_group_missing')
      await deleteCustomGroup(group.id)
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: customGroupsQuery(tournamentId).queryKey })
      // Los cruces no se borran, pero dejan de pertenecerle y pierden el origen que lo citaba.
      await queryClient.invalidateQueries({ queryKey: matchesQuery(tournamentId).queryKey })
      onSaved('Grupo eliminado. Sus cruces siguen en el mapa, sin grupo.')
    },
    onError: (failure) =>
      setFailure(customMatchErrorMessage(failure, 'No pudimos borrar el grupo. Probá de nuevo.')),
  })

  const busy = save.isPending || remove.isPending

  function submit(event: FormEvent) {
    event.preventDefault()
    setFailure(null)

    const value = title.trim()
    if (value.length === 0) {
      setError('Ponele un nombre al grupo.')
      return
    }
    setError(null)
    save.mutate(value)
  }

  return (
    <Dialog title={group ? 'Editar grupo' : 'Agregar grupo'} onClose={onClose}>
      <form className="flex flex-col gap-6" onSubmit={submit} noValidate>
        <TextField
          label="Nombre"
          value={title}
          onChange={(value) => {
            setTitle(value)
            setError(null)
          }}
          maxLength={TITLE_MAX}
          placeholder="Grupo A"
          error={error}
          disabled={busy}
        />

        <div className="dialog__actions">
          {failure ? (
            <p className="field-error" role="alert">
              <CircleAlert aria-hidden className="icon" size={14} />
              <span>{failure}</span>
            </p>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <button type="submit" className="control-primary" disabled={busy} aria-busy={busy}>
              {busy ? 'Guardando…' : 'Guardar'}
            </button>

            {group ? (
              confirming ? (
                <span className="flex items-center gap-3">
                  <span className="note">¿Borrar el grupo?</span>
                  <button
                    type="button"
                    className="link-quiet text-sm"
                    style={{ color: 'var(--danger)' }}
                    onClick={() => remove.mutate()}
                    disabled={busy}
                  >
                    Confirmar baja
                  </button>
                  <button
                    type="button"
                    className="link-quiet text-sm"
                    onClick={() => setConfirming(false)}
                    disabled={busy}
                  >
                    No
                  </button>
                </span>
              ) : (
                <button
                  type="button"
                  className="link-quiet inline-flex items-center gap-1.5 text-sm"
                  style={{ color: 'var(--danger)' }}
                  onClick={() => setConfirming(true)}
                  disabled={busy}
                >
                  <Trash2 aria-hidden className="icon" size={16} />
                  Eliminar grupo
                </button>
              )
            ) : null}
          </div>
        </div>
      </form>
    </Dialog>
  )
}
