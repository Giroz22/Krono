import { useState, type FormEvent } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { CircleAlert } from 'lucide-react'
import { Dialog } from '@/components/Dialog'
import { TextField } from '@/components/FormField'
import { createTeam, teamErrorMessage, teamsQuery, type Team } from './teams'

/**
 * Alta rápida de un equipo desde el canva del fixture.
 *
 * El armador no obliga a salir del mapa para sumar un equipo: el mismo alta del torneo, en una
 * ventana chica, para poder seguir armando cruces sin perder el hilo. El nombre se valida en la
 * base igual que en la pestaña Equipos (único por torneo, 2..60) y el error se explica sin código.
 */
export function TeamQuickDialog({
  tournamentId,
  onSaved,
  onClose,
}: {
  tournamentId: string
  onSaved: (team: Team) => void
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [failure, setFailure] = useState<string | null>(null)

  const save = useMutation({
    mutationFn: () => createTeam(tournamentId, { name }),
    onSuccess: async (team) => {
      await queryClient.invalidateQueries({ queryKey: teamsQuery(tournamentId).queryKey })
      onSaved(team)
    },
    onError: (failure) => setFailure(teamErrorMessage(failure)),
  })

  const busy = save.isPending

  function submit(event: FormEvent) {
    event.preventDefault()
    setFailure(null)

    const value = name.trim()
    if (value.length < 2 || value.length > 60) {
      setError('El nombre del equipo necesita entre 2 y 60 caracteres.')
      return
    }
    setError(null)
    save.mutate()
  }

  return (
    <Dialog title="Agregar equipo" onClose={onClose}>
      <form className="flex flex-col gap-6" onSubmit={submit} noValidate>
        <TextField
          label="Nombre"
          value={name}
          onChange={(value) => {
            setName(value)
            setError(null)
          }}
          placeholder="Tiburones"
          maxLength={60}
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

          <div className="flex flex-wrap items-center gap-3">
            <button type="submit" className="control-primary" disabled={busy} aria-busy={busy}>
              {busy ? 'Agregando…' : 'Agregar equipo'}
            </button>
            <button type="button" className="control-quiet" onClick={onClose} disabled={busy}>
              Cancelar
            </button>
          </div>
        </div>
      </form>
    </Dialog>
  )
}
