import { useId, type KeyboardEvent, type RefObject } from 'react'
import { CircleAlert } from 'lucide-react'

/**
 * Campo de formulario del sistema: etiqueta arriba en `label`, control de 44 px y **un solo**
 * mensaje debajo (la pista o, si el valor es inválido, el error).
 *
 * El error se anuncia por `aria-describedby` y por `aria-live`, y además trae icono: el color
 * nunca es la única señal de que algo está mal. El campo inválido cambia borde, fondo y texto;
 * el foco es el anillo turquesa de 2 px del sistema más el borde encendido.
 *
 * Vive en `components/` porque lo comparten el acceso y la gestión del torneo: un formulario que
 * se ve distinto en dos pantallas es dos formularios para la persona que los usa.
 */

export type TextFieldProps = {
  label: string
  value: string
  onChange: (value: string) => void
  onBlur?: () => void
  /** Enter dentro del campo: en un alta en línea, guardar sin enviar el formulario que lo contiene. */
  onKeyDown?: (event: KeyboardEvent<HTMLInputElement>) => void
  /** Si existe, reemplaza a la pista y marca el control como inválido. */
  error?: string | null
  hint?: string
  /** Ayuda dentro del control: una pista corta que no necesita un renglón debajo. */
  placeholder?: string
  type?: 'text' | 'email' | 'password' | 'date' | 'number' | 'datetime-local'
  autoComplete?: string
  inputMode?: 'text' | 'email' | 'numeric'
  spellCheck?: boolean
  autoCapitalize?: 'none' | 'off'
  maxLength?: number
  disabled?: boolean
  inputRef?: RefObject<HTMLInputElement | null>
}

const FIELD_CONTROL_CLASS = 'field-input'

export function TextField(props: TextFieldProps) {
  const id = `field-${useId()}`
  const errorId = `${id}-error`
  const hintId = `${id}-hint`
  const describedBy = props.error ? errorId : props.hint ? hintId : undefined

  return (
    <div className="field">
      <label htmlFor={id} className="label">
        {props.label}
      </label>
      <input
        id={id}
        ref={props.inputRef}
        className={FIELD_CONTROL_CLASS}
        type={props.type ?? 'text'}
        value={props.value}
        onChange={(event) => props.onChange(event.target.value)}
        onBlur={props.onBlur}
        onKeyDown={props.onKeyDown}
        autoComplete={props.autoComplete}
        inputMode={props.inputMode}
        spellCheck={props.spellCheck}
        autoCapitalize={props.autoCapitalize}
        placeholder={props.placeholder}
        maxLength={props.maxLength}
        disabled={props.disabled}
        aria-invalid={props.error ? true : undefined}
        aria-describedby={describedBy}
      />
      <FieldMessage id={props.error ? errorId : hintId} error={props.error} hint={props.hint} />
    </div>
  )
}

export type SelectOption = { value: string; label: string; disabled?: boolean }

/** Opciones separadas por un encabezado: dos clases de origen en un mismo control. */
export type SelectGroup = { label: string; options: readonly SelectOption[] }

export type SelectFieldProps = {
  label: string
  value: string
  onChange: (value: string) => void
  options: readonly SelectOption[]
  /**
   * Opciones agrupadas bajo un encabezado, después de las sueltas. Se usa cuando el mismo control
   * ofrece dos clases de cosa —«Ganador de un partido» y «Posición de grupo»— y conviene decir de
   * qué clase es cada una sin inventar un segundo desplegable.
   */
  groups?: readonly SelectGroup[]
  /** Opción vacía inicial: una selección obligatoria no se contesta sola. */
  placeholder: string
  onBlur?: () => void
  error?: string | null
  hint?: string
  disabled?: boolean
  selectRef?: RefObject<HTMLSelectElement | null>
}

/** Lista desplegable nativa: en la pileta, con una mano, el selector del sistema gana. */
export function SelectField(props: SelectFieldProps) {
  const id = `field-${useId()}`
  const errorId = `${id}-error`
  const hintId = `${id}-hint`
  const describedBy = props.error ? errorId : props.hint ? hintId : undefined

  return (
    <div className="field">
      <label htmlFor={id} className="label">
        {props.label}
      </label>
      <select
        id={id}
        ref={props.selectRef}
        className={FIELD_CONTROL_CLASS}
        value={props.value}
        onChange={(event) => props.onChange(event.target.value)}
        onBlur={props.onBlur}
        disabled={props.disabled}
        aria-invalid={props.error ? true : undefined}
        aria-describedby={describedBy}
      >
        <option value="">{props.placeholder}</option>
        {props.options.map((option) => (
          <option key={option.value} value={option.value} disabled={option.disabled}>
            {option.label}
          </option>
        ))}
        {props.groups?.map((group) => (
          <optgroup key={group.label} label={group.label}>
            {group.options.map((option) => (
              <option key={option.value} value={option.value} disabled={option.disabled}>
                {option.label}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
      <FieldMessage id={props.error ? errorId : hintId} error={props.error} hint={props.hint} />
    </div>
  )
}

/**
 * Una sola línea de mensaje por campo: el error gana sobre la pista. `aria-live="polite"` hace
 * que el error aparezca anunciado y no solo pintado.
 */
function FieldMessage({
  id,
  error,
  hint,
}: {
  id: string
  error?: string | null
  hint?: string
}) {
  if (error) {
    return (
      <p className="field-error" id={id} aria-live="polite">
        <CircleAlert aria-hidden className="icon" size={14} />
        <span>{error}</span>
      </p>
    )
  }
  if (hint) {
    return (
      <p className="field-hint" id={id}>
        {hint}
      </p>
    )
  }
  return null
}
