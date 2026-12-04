import { describe, expect, it } from 'vitest'
import {
  ADMIN_ERROR_MESSAGES,
  auditActionLabel,
  describeAuditDetail,
  translateAdminError,
} from '@/features/platformAdmin/adminErrors'

const CODES = ['KR001', 'KR002', 'KR003', 'KR004', 'KR005', 'KR006', 'KR007', 'KR008'] as const

describe('translateAdminError', () => {
  it.each(CODES)('traduce el código %s a una frase en español sin el código a la vista', (code) => {
    const failure = translateAdminError({ code, message: `${code}: mensaje crudo de postgres` })

    expect(failure.code).toBe(code)
    expect(failure.message.length).toBeGreaterThan(30)
    // Ni el código ni el mensaje de la base llegan a la persona.
    expect(failure.message).not.toContain(code)
    expect(failure.message).not.toMatch(/postgres|exception|sqlstate/i)
    // Toda frase termina en un punto: se lee como texto, no como volcado.
    expect(failure.message.endsWith('.')).toBe(true)
  })

  it('da una frase distinta a cada código', () => {
    const messages = CODES.map((code) => translateAdminError({ code }).message)
    expect(new Set(messages).size).toBe(CODES.length)
  })

  it('KR006 explica el bloqueo del negocio, no un fallo', () => {
    const { message } = translateAdminError({ code: 'KR006' })

    expect(message).toMatch(/organiza torneos/i)
    expect(message).toMatch(/despublicar/i)
    expect(message).toMatch(/reasignar/i)
    expect(message).not.toMatch(/falló|error/i)
  })

  it('KR003 y KR004 tampoco se leen como un error técnico', () => {
    for (const code of ['KR003', 'KR004'] as const) {
      const { message } = translateAdminError({ code })
      expect(message).not.toMatch(/falló|error/i)
      expect(message.length).toBeGreaterThan(30)
    }
  })

  it('reconoce la falta de privilegio de PostgREST como sesión sin rol', () => {
    const failure = translateAdminError({
      code: '42501',
      message: 'permission denied for function delete_platform_account',
    })

    expect(failure.message).toBe(ADMIN_ERROR_MESSAGES.unauthorized)
  })

  it('distingue un corte de red de un error desconocido', () => {
    expect(translateAdminError({ message: 'TypeError: Failed to fetch' }).message).toBe(
      ADMIN_ERROR_MESSAGES.network,
    )
    expect(translateAdminError(new Error('boom')).message).toBe(ADMIN_ERROR_MESSAGES.unknown)
  })

  it('no filtra el mensaje crudo cuando el código es desconocido', () => {
    const failure = translateAdminError({ code: 'XX000', message: 'internal secret detail' })
    expect(failure.message).not.toContain('internal secret detail')
  })
})

describe('auditActionLabel', () => {
  it('nombra las acciones del rol', () => {
    expect(auditActionLabel('grant_platform_admin')).toMatch(/otorgó/i)
    expect(auditActionLabel('revoke_platform_admin')).toMatch(/quitó/i)
    expect(auditActionLabel('unpublish_tournament')).toMatch(/despublicó/i)
    expect(auditActionLabel('delete_platform_account')).toMatch(/borró/i)
    expect(auditActionLabel('delete_tournament')).toBe('Eliminó un torneo')
  })

  it('no rompe si aparece una acción que la interfaz todavía no conoce', () => {
    expect(auditActionLabel('algo_nuevo')).toBe('algo_nuevo')
  })
})

describe('describeAuditDetail', () => {
  it('cuenta el estado previo de un torneo despublicado', () => {
    const text = describeAuditDetail('unpublish_tournament', {
      previous_status: 'published',
      previous_is_public: true,
    })

    expect(text).toBe('Antes estaba publicado y era visible al público.')
  })

  it('distingue un torneo que ya no era visible', () => {
    const text = describeAuditDetail('unpublish_tournament', {
      previous_status: 'in_progress',
      previous_is_public: false,
    })

    expect(text).toContain('en curso')
    expect(text).toContain('no era visible al público')
  })

  it('guarda el email de la cuenta borrada, que ya no existe en profiles', () => {
    const text = describeAuditDetail('delete_platform_account', {
      display_name: 'Carla',
      email: 'carla@krono.test',
    })

    // El nombre va en la columna de objetivo; el detalle aporta el email sin repetirlo.
    expect(text).toBe('Cuenta borrada · carla@krono.test')
  })

  it('devuelve null cuando el detalle no aporta nada', () => {
    expect(describeAuditDetail('grant_platform_admin', {})).toBeNull()
    expect(describeAuditDetail('unpublish_tournament', null)).toBeNull()
  })

  it('nombra el torneo borrado y lo que se llevó la cascada', () => {
    const text = describeAuditDetail('delete_tournament', {
      name: 'Copa Primavera 2027',
      slug: 'copa-primavera-2027',
      status: 'published',
      is_public: true,
      owner_id: 'user-ana',
      teams: 4,
      matches: 8,
      players: 32,
    })

    // El nombre ya no está en la base: la única copia es la instantánea de la auditoría.
    expect(text).toBe('Copa Primavera 2027 · con 4 equipos, 8 partidos y 32 jugadores')
  })

  it('concuerda en singular y no cuenta lo que no se llevó', () => {
    expect(
      describeAuditDetail('delete_tournament', { name: 'Copa', teams: 1, matches: 1, players: 1 }),
    ).toBe('Copa · con 1 equipo, 1 partido y 1 jugador')

    // Un torneo vacío: solo el nombre, sin un «0 equipos» que no dice nada.
    expect(
      describeAuditDetail('delete_tournament', { name: 'Copa', teams: 0, matches: 0, players: 0 }),
    ).toBe('Copa')

    expect(
      describeAuditDetail('delete_tournament', { teams: 2, matches: 3, players: 0 }),
    ).toBe('Con 2 equipos y 3 partidos')

    expect(describeAuditDetail('delete_tournament', {})).toBeNull()
  })
})
