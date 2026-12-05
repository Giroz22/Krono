/**
 * Traducción de los errores de Supabase Auth a mensajes para la persona.
 *
 * Dos reglas duras:
 * 1. El error de credenciales es siempre el mismo: nunca se revela si el email existe.
 * 2. Un error del servidor no se vuelca en pantalla. Se clasifica y se muestra una frase
 *    sobria; el detalle técnico queda en la consola para quien depura.
 */

export type AuthFailureKind =
  | 'credentials'
  | 'email_not_confirmed'
  | 'rate_limit'
  | 'network'
  | 'provider_unavailable'
  | 'signup_disabled'
  | 'weak_password'
  | 'same_password'
  | 'unknown'

export type AuthFailure = {
  kind: AuthFailureKind
  /** Texto que ve la persona. Siempre en español y sin jerga de Supabase. */
  message: string
}

export const AUTH_MESSAGES = {
  credentials: 'Email o contraseña incorrectos.',
  emailNotConfirmed: 'Falta confirmar el email de esta cuenta. Revisá tu correo.',
  rateLimit: 'Demasiados intentos seguidos. Esperá unos minutos antes de volver a probar.',
  mailRateLimit: 'El servidor no envía más correos a esta dirección por ahora. Esperá una hora.',
  network: 'No pudimos conectar con el servidor. Revisá tu conexión e intentá de nuevo.',
  providerUnavailable: 'Google todavía no está disponible en este entorno.',
  resendUnavailable: 'No pudimos reenviar el correo. Volvé a intentar en unos minutos.',
  signupDisabled: 'El registro está cerrado en este entorno.',
  weakPassword: 'La contraseña no cumple el mínimo del servidor. Probá con una más larga.',
  samePassword: 'Esa ya es tu contraseña. Elegí una distinta.',
  unknown: 'No pudimos completar la operación. Probá de nuevo.',
} as const

type AuthErrorLike = {
  code?: unknown
  message?: unknown
  status?: unknown
}

function asErrorLike(error: unknown): AuthErrorLike {
  if (typeof error === 'object' && error !== null) return error as AuthErrorLike
  return {}
}

export function authErrorCode(error: unknown): string | null {
  const code = asErrorLike(error).code
  return typeof code === 'string' ? code : null
}

/**
 * ¿El servidor de Auth avisó que el email ya tiene cuenta? En el registro esto no se
 * muestra: se responde con el mismo estado que un alta nueva.
 */
export function isExistingAccountError(error: unknown): boolean {
  const code = authErrorCode(error)
  return code === 'user_already_exists' || code === 'email_exists'
}

export function classifyAuthError(error: unknown): AuthFailure {
  const { code, message, status } = asErrorLike(error)
  const text = typeof message === 'string' ? message : ''
  const statusCode = typeof status === 'number' ? status : null

  if (
    /failed to fetch|networkerror|load failed|fetch failed/i.test(text) ||
    statusCode === 0
  ) {
    return { kind: 'network', message: AUTH_MESSAGES.network }
  }

  if (code === 'invalid_credentials' || /invalid login credentials/i.test(text)) {
    return { kind: 'credentials', message: AUTH_MESSAGES.credentials }
  }

  if (code === 'email_not_confirmed' || /email not confirmed/i.test(text)) {
    return { kind: 'email_not_confirmed', message: AUTH_MESSAGES.emailNotConfirmed }
  }

  if (/provider is not enabled|unsupported provider/i.test(text)) {
    return { kind: 'provider_unavailable', message: AUTH_MESSAGES.providerUnavailable }
  }

  if (
    code === 'over_email_send_rate_limit' ||
    code === 'over_request_rate_limit' ||
    statusCode === 429 ||
    /email rate limit exceeded|too many requests/i.test(text)
  ) {
    return { kind: 'rate_limit', message: AUTH_MESSAGES.rateLimit }
  }

  if (code === 'signup_disabled' || /signups not allowed|signup is disabled/i.test(text)) {
    return { kind: 'signup_disabled', message: AUTH_MESSAGES.signupDisabled }
  }

  if (code === 'weak_password' || /password should be at least/i.test(text)) {
    return { kind: 'weak_password', message: AUTH_MESSAGES.weakPassword }
  }

  // Cambiar la contraseña por la misma que ya estaba: pasa al elegir la provisoria y repetirla.
  if (code === 'same_password' || /different from the old password/i.test(text)) {
    return { kind: 'same_password', message: AUTH_MESSAGES.samePassword }
  }

  return { kind: 'unknown', message: AUTH_MESSAGES.unknown }
}
