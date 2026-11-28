/**
 * Reglas de validación de los formularios de acceso.
 *
 * Son funciones puras a propósito: la validación de forma se verifica con tests y la
 * interfaz solo decide *cuándo* mostrarla (blur y submit). La validación real de la
 * contraseña vive en Supabase Auth (`minimum_password_length`); acá pedimos más que el
 * servidor para no dejar cuentas con contraseñas que el servidor acepta pero la persona
 * no recuerda.
 */

/** La interfaz pide más que el mínimo de 6 del servidor, a propósito. */
export const MIN_PASSWORD_LENGTH = 8

/** Nombre visible: es opcional, pero no puede desbordar el encabezado donde se muestra. */
export const MAX_DISPLAY_NAME_LENGTH = 60

/** Sin base path configurado, la portada es la raíz del sitio. */
const DEFAULT_REDIRECT = import.meta.env.BASE_URL || '/'

/**
 * Ruta de retorno segura. Solo se aceptan paths internos: cualquier cosa que pueda
 * convertirse en otro origen (`//host`, `/\host`, URL absoluta) cae a la portada.
 */
export function normalizeRedirect(raw: string | null | undefined): string {
  if (typeof raw !== 'string') return DEFAULT_REDIRECT
  const value = raw.trim()
  if (!value.startsWith('/')) return DEFAULT_REDIRECT
  // `//host/path` y `/\host/path` los resuelve el navegador como otro origen.
  if (value.startsWith('//') || value.startsWith('/\\')) return DEFAULT_REDIRECT
  // Espacios, saltos de línea o controles nunca forman parte de un path interno válido.
  if (/\s/.test(value)) return DEFAULT_REDIRECT
  return value
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

/**
 * Lectura de `?redirect=` desde el router. Se guarda crudo y se normaliza al usarlo: una
 * URL manipulada nunca se convierte en un destino externo.
 */
export function parseRedirectSearch(search: Record<string, unknown>): { redirect?: string } {
  return { redirect: typeof search.redirect === 'string' ? search.redirect : undefined }
}

export type FieldError = string | null

export function emailError(value: string): FieldError {
  const email = value.trim()
  if (email === '') return 'El email es obligatorio.'
  if (!EMAIL_PATTERN.test(email)) return 'El email no parece válido.'
  return null
}

/** En el login no se valida longitud: el servidor decide y el error es genérico. */
export function passwordError(value: string): FieldError {
  if (value === '') return 'La contraseña es obligatoria.'
  return null
}

export function newPasswordError(value: string): FieldError {
  if (value === '') return 'La contraseña es obligatoria.'
  if (value.length < MIN_PASSWORD_LENGTH) {
    return `La contraseña necesita al menos ${MIN_PASSWORD_LENGTH} caracteres.`
  }
  return null
}

export function repeatPasswordError(repeat: string, password: string): FieldError {
  if (repeat === '') return 'Falta repetir la contraseña.'
  if (repeat !== password) return 'Las contraseñas no coinciden.'
  return null
}

export function displayNameError(value: string): FieldError {
  if (value.trim().length > MAX_DISPLAY_NAME_LENGTH) {
    return `El nombre admite hasta ${MAX_DISPLAY_NAME_LENGTH} caracteres.`
  }
  return null
}
