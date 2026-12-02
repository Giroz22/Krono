/**
 * Traducción de los errores de `public.create_tournament` y `public.update_tournament`.
 *
 * Se traduce el **código** (`error.code` es el SQLSTATE que emite la RPC: `KR007`, `KR009`…`KR013`), nunca
 * el mensaje de Postgres: ese texto describe la excepción para quien programa. Ningún código
 * crudo llega a la pantalla.
 *
 * El código también dice **dónde** va el error: los tres primeros son del campo que los provoca y
 * se marcan ahí; los otros no tienen campo (sesión, red, desconocido) y se anuncian en el aviso
 * del formulario.
 */

import type { TournamentField } from './tournamentValidation'

export type CreateTournamentFailure = {
  /** Código estable cuando lo hubo (`KR009`, `42501`, …). Se registra, no se muestra. */
  code: string | null
  message: string
  /** Campo que lo provoca, o `null` si es un error del envío completo. */
  field: TournamentField | null
}

const FAILURES = {
  KR009: {
    field: 'name',
    message: 'El nombre necesita entre 3 y 120 caracteres.',
  },
  KR010: {
    field: 'dates',
    message: 'La fecha de fin no puede ser anterior a la fecha de inicio.',
  },
  KR011: {
    field: 'venue',
    message: 'La sede admite hasta 120 caracteres.',
  },
  KR012: {
    field: null,
    message: 'Tu sesión no está activa. Volvé a entrar y probá de nuevo.',
  },
  KR013: {
    field: null,
    message: 'Solo quien administra el torneo puede cambiar sus datos.',
  },
  KR085: {
    field: null,
    message: 'El nombre de la cancha admite hasta 60 caracteres.',
  },
  KR007: {
    field: null,
    message: 'Ese torneo ya no existe. Puede que lo hayan borrado.',
  },
  unauthorized: {
    field: null,
    message:
      'Necesitás una sesión activa para crear un torneo. Volvé a entrar y probá de nuevo.',
  },
  network: {
    field: null,
    message: 'No pudimos conectar con el servidor. Revisá tu conexión e intentá de nuevo.',
  },
  unknown: {
    field: null,
    message: 'No pudimos crear el torneo. Probá de nuevo.',
  },
} as const satisfies Record<string, { field: TournamentField | null; message: string }>

export type CreateTournamentFailureKey = keyof typeof FAILURES

type ErrorLike = { code?: unknown; message?: unknown; status?: unknown }

export function translateCreateTournamentError(error: unknown): CreateTournamentFailure {
  const source: ErrorLike = typeof error === 'object' && error !== null ? (error as ErrorLike) : {}
  const code = typeof source.code === 'string' ? source.code : null
  const text = typeof source.message === 'string' ? source.message : ''

  if (code !== null && code in FAILURES) {
    const key = code as CreateTournamentFailureKey
    return { code, ...FAILURES[key] }
  }

  // Sin sesión válida o sin privilegio sobre la RPC: PostgREST lo informa como 42501.
  if (code === '42501' || /permission denied/i.test(text) || /JWT expired/i.test(text)) {
    return { code, ...FAILURES.unauthorized }
  }

  if (
    /failed to fetch|networkerror|load failed|fetch failed/i.test(text) ||
    source.status === 0 ||
    (code !== null && code.startsWith('PGRST') && /fetch/i.test(text))
  ) {
    return { code, ...FAILURES.network }
  }

  return { code, ...FAILURES.unknown }
}
