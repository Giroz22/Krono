import { describe, expect, it } from 'vitest'
import {
  AUTH_MESSAGES,
  authErrorCode,
  classifyAuthError,
  isExistingAccountError,
} from '@/features/auth/authErrors'

describe('clasificación de errores de Auth', () => {
  it('traduce credenciales inválidas a un mensaje genérico', () => {
    const failure = classifyAuthError({
      code: 'invalid_credentials',
      status: 400,
      message: 'Invalid login credentials',
    })

    expect(failure.kind).toBe('credentials')
    expect(failure.message).toBe('Email o contraseña incorrectos.')
  })

  it('no revela si el email existe: el mensaje no cambia ni incluye datos', () => {
    const conCuenta = classifyAuthError({ code: 'invalid_credentials', message: 'Invalid login credentials' })
    const sinCuenta = classifyAuthError({ code: 'invalid_credentials', message: 'Invalid login credentials' })

    expect(conCuenta.message).toBe(sinCuenta.message)
    expect(conCuenta.message).not.toMatch(/@|cuenta|existe|registrad/i)
  })

  it('distingue la cuenta que no confirmó el email', () => {
    const failure = classifyAuthError({ code: 'email_not_confirmed', message: 'Email not confirmed' })

    expect(failure.kind).toBe('email_not_confirmed')
    expect(failure.message).toBe(AUTH_MESSAGES.emailNotConfirmed)
  })

  it('avisa cuando la contraseña nueva es la misma que ya tenía', () => {
    const failure = classifyAuthError({
      code: 'same_password',
      message: 'New password should be different from the old password.',
    })

    expect(failure.kind).toBe('same_password')
    expect(failure.message).toBe('Esa ya es tu contraseña. Elegí una distinta.')
  })

  it('reconoce el límite de envío de correos por código y por status', () => {
    expect(classifyAuthError({ code: 'over_email_send_rate_limit' }).kind).toBe('rate_limit')
    expect(classifyAuthError({ status: 429, message: 'Too many requests' }).kind).toBe('rate_limit')
    expect(classifyAuthError({ message: 'email rate limit exceeded' }).kind).toBe('rate_limit')
  })

  it('reconoce el proveedor sin habilitar sin volcar el error de Supabase', () => {
    const failure = classifyAuthError({
      status: 400,
      message: 'Unsupported provider: provider is not enabled',
    })

    expect(failure.kind).toBe('provider_unavailable')
    expect(failure.message).toBe('Google todavía no está disponible en este entorno.')
    expect(failure.message).not.toMatch(/provider|Supabase/i)
  })

  it('reconoce un problema de red', () => {
    expect(classifyAuthError({ status: 0, message: 'Failed to fetch' }).kind).toBe('network')
    expect(classifyAuthError({ message: 'NetworkError when attempting to fetch resource.' }).kind).toBe('network')
  })

  it('no muestra el texto técnico de un error desconocido', () => {
    const failure = classifyAuthError({ code: 'unexpected_failure', message: 'goTrue: something odd happened' })

    expect(failure.kind).toBe('unknown')
    expect(failure.message).toBe(AUTH_MESSAGES.unknown)
    expect(failure.message).not.toContain('goTrue')
  })

  it('detecta la cuenta que ya existe para responder igual que un alta nueva', () => {
    expect(isExistingAccountError({ code: 'user_already_exists' })).toBe(true)
    expect(isExistingAccountError({ code: 'email_exists' })).toBe(true)
    expect(isExistingAccountError({ code: 'invalid_credentials' })).toBe(false)
    expect(authErrorCode({ code: 'email_exists' })).toBe('email_exists')
    expect(authErrorCode(new Error('sin code'))).toBeNull()
  })
})
