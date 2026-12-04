/**
 * Traducción de los errores del administrador de plataforma.
 *
 * Se traduce el **código** (`error.code` es el SQLSTATE que emite la RPC: `KR001`…`KR008`), nunca
 * el mensaje: el texto de Postgres describe la excepción, no le habla a la persona. Ninguna frase
 * de acá dice "falló" sin decir qué hacer; las que describen un bloqueo del negocio (KR006)
 * explican por qué la cuenta no se puede borrar todavía.
 */

export const ADMIN_ERROR_MESSAGES = {
  KR001: 'Tu sesión no tiene el rol de administrador de plataforma. Volvé a entrar; si sigue igual, pedile a otra persona administradora que revise tu rol.',
  KR002: 'No podés quitarte el rol de administrador a vos mismo: la plataforma quedaría sin nadie que pueda administrarla.',
  KR003: 'No podés borrar tu propia cuenta desde el panel. Tiene que hacerlo otra persona administradora.',
  KR004: 'Esa cuenta es administradora de plataforma. Quitale primero el rol y después volvé a intentar el borrado.',
  KR005: 'No encontramos esa cuenta: puede haberse borrado mientras mirabas la lista. Actualizá los datos y probá de nuevo.',
  KR006: 'La cuenta organiza torneos. Antes de borrarla hay que despublicar y reasignar esos torneos; la plataforma no los borra junto con la cuenta.',
  KR007: 'No encontramos ese torneo: puede haberse borrado mientras mirabas la lista. Actualizá los datos y probá de nuevo.',
  KR008: 'Esa cuenta ya no es administradora de plataforma. Actualizá la lista para ver el estado actual.',
  unauthorized: 'Necesitás una sesión activa de administrador para hacer esto. Volvé a entrar.',
  network: 'No pudimos conectar con el servidor. Revisá tu conexión e intentá de nuevo.',
  unknown: 'No pudimos completar la acción. Probá de nuevo.',
} as const

export type AdminFailureKey = keyof typeof ADMIN_ERROR_MESSAGES

export type AdminFailure = {
  /** Código estable cuando lo hubo (`KR003`, `42501`, …). Se registra, no se muestra. */
  code: string | null
  message: string
}

type ErrorLike = { code?: unknown; message?: unknown; status?: unknown }

export function translateAdminError(error: unknown): AdminFailure {
  const source: ErrorLike = typeof error === 'object' && error !== null ? (error as ErrorLike) : {}
  const code = typeof source.code === 'string' ? source.code : null
  const text = typeof source.message === 'string' ? source.message : ''

  if (code && code in ADMIN_ERROR_MESSAGES) {
    const key = code as AdminFailureKey
    return { code, message: ADMIN_ERROR_MESSAGES[key] }
  }

  // Sin sesión válida o sin privilegio sobre la RPC: PostgREST lo informa como 42501.
  if (code === '42501' || /permission denied/i.test(text) || /JWT expired/i.test(text)) {
    return { code, message: ADMIN_ERROR_MESSAGES.unauthorized }
  }

  if (
    /failed to fetch|networkerror|load failed|fetch failed/i.test(text) ||
    source.status === 0 ||
    (code !== null && code.startsWith('PGRST') && /fetch/i.test(text))
  ) {
    return { code, message: ADMIN_ERROR_MESSAGES.network }
  }

  return { code, message: ADMIN_ERROR_MESSAGES.unknown }
}

const auditActionLabels: Record<string, string> = {
  grant_platform_admin: 'Otorgó el rol de administrador',
  revoke_platform_admin: 'Quitó el rol de administrador',
  unpublish_tournament: 'Despublicó un torneo',
  delete_platform_account: 'Borró una cuenta',
  delete_tournament: 'Eliminó un torneo',
}

export function auditActionLabel(action: string): string {
  return auditActionLabels[action] ?? action
}

function asRecord(detail: unknown): Record<string, unknown> {
  return typeof detail === 'object' && detail !== null && !Array.isArray(detail)
    ? (detail as Record<string, unknown>)
    : {}
}

function asText(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null
}

/** «4 equipos» / «1 equipo»; sin cifra no hay frase, en vez de un «0 equipos» que no dice nada. */
function countPhrase(value: unknown, one: string, many: string): string | null {
  const count = typeof value === 'number' ? value : Number.NaN
  if (!Number.isFinite(count) || count <= 0) return null
  return `${count} ${count === 1 ? one : many}`
}

/** Lista en castellano: `a`, `a y b`, `a, b y c`. */
function joinList(parts: string[]): string {
  if (parts.length <= 1) return parts.join('')
  return `${parts.slice(0, -1).join(', ')} y ${parts[parts.length - 1]}`
}

/**
 * `detail` en una frase legible. Cada acción guarda una instantánea distinta; lo que no está se
 * omite en vez de mostrar `{}`.
 */
export function describeAuditDetail(action: string, detail: unknown): string | null {
  const data = asRecord(detail)

  if (action === 'unpublish_tournament') {
    const status = asText(data.previous_status)
    const hasVisibility = typeof data.previous_is_public === 'boolean'
    const wasPublic = data.previous_is_public === true
    const statusText =
      status === 'published'
        ? 'estaba publicado'
        : status === 'in_progress'
          ? 'estaba en curso'
          : status === 'finished'
            ? 'estaba finalizado'
            : status === 'draft'
              ? 'estaba en borrador'
              : null
    const visibility = wasPublic ? 'era visible al público' : 'no era visible al público'

    // Sin detalle no se inventa el estado previo: la fila se muestra sin esa frase.
    if (!statusText && !hasVisibility) return null
    if (!statusText) return `Antes ${visibility}.`
    if (!hasVisibility) return `Antes ${statusText}.`
    return `Antes ${statusText} y ${visibility}.`
  }

  if (action === 'delete_platform_account') {
    // El nombre ya se muestra en la columna de objetivo; acá va el dato que lo identifica en la
    // base después del borrado, que es el email.
    const email = asText(data.email)
    return email ? `Cuenta borrada · ${email}` : null
  }

  if (action === 'delete_tournament') {
    // Lo que no se ve en ninguna otra columna ni en la base: el nombre del torneo que ya no existe
    // y lo que se llevó la cascada. La instantánea se cuenta, no se adjetiva.
    const name = asText(data.name)
    const carried = joinList(
      [
        countPhrase(data.teams, 'equipo', 'equipos'),
        countPhrase(data.matches, 'partido', 'partidos'),
        countPhrase(data.players, 'jugador', 'jugadores'),
      ].filter((part): part is string => part !== null),
    )

    if (name && carried) return `${name} · con ${carried}`
    return name ?? (carried ? `Con ${carried}` : null)
  }

  return null
}
