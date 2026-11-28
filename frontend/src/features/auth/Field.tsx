import { useId, type RefObject } from 'react'
import { CircleAlert } from 'lucide-react'

export type FieldProps = {
  label: string
  value: string
  onChange: (value: string) => void
  onBlur?: () => void
  /** Si existe, se muestra en lugar de la pista y marca el control como inválido. */
  error?: string | null
  hint?: string
  type?: 'text' | 'email' | 'password'
  autoComplete?: string
  inputMode?: 'text' | 'email'
  spellCheck?: boolean
  autoCapitalize?: 'none' | 'off'
  disabled?: boolean
  inputRef?: RefObject<HTMLInputElement | null>
}

/**
 * Campo de formulario: etiqueta visible, control de 44px y un solo mensaje debajo.
 * El error se anuncia por `aria-describedby` y por `aria-live`, y además trae icono:
 * el color nunca es la única señal de que algo está mal.
 */
export function Field(props: FieldProps) {
  const id = `auth-${useId()}`
  const hintId = `${id}-hint`
  const errorId = `${id}-error`
  const describedBy = props.error ? errorId : props.hint ? hintId : undefined

  return (
    <div className="field">
      <label htmlFor={id} className="label">
        {props.label}
      </label>
      <input
        id={id}
        ref={props.inputRef}
        className="field-input"
        type={props.type ?? 'text'}
        value={props.value}
        onChange={(event) => props.onChange(event.target.value)}
        onBlur={props.onBlur}
        autoComplete={props.autoComplete}
        inputMode={props.inputMode}
        spellCheck={props.spellCheck}
        autoCapitalize={props.autoCapitalize}
        disabled={props.disabled}
        aria-invalid={props.error ? true : undefined}
        aria-describedby={describedBy}
      />
      {props.error ? (
        <p className="field-error" id={errorId} aria-live="polite">
          <CircleAlert aria-hidden className="icon" size={14} />
          <span>{props.error}</span>
        </p>
      ) : props.hint ? (
        <p className="field-hint" id={hintId}>
          {props.hint}
        </p>
      ) : null}
    </div>
  )
}
