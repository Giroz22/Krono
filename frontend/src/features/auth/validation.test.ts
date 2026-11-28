import { describe, expect, it } from 'vitest'
import {
  displayNameError,
  emailError,
  newPasswordError,
  normalizeRedirect,
  parseRedirectSearch,
  passwordError,
  repeatPasswordError,
} from '@/features/auth/validation'

describe('validación de email', () => {
  it('exige un email', () => {
    expect(emailError('')).toBe('El email es obligatorio.')
    expect(emailError('   ')).toBe('El email es obligatorio.')
  })

  it('rechaza formatos incompletos', () => {
    expect(emailError('sin-arroba')).toBe('El email no parece válido.')
    expect(emailError('sin@dominio')).toBe('El email no parece válido.')
    expect(emailError('dos@@dominio.com')).toBe('El email no parece válido.')
    expect(emailError('con espacio@dominio.com')).toBe('El email no parece válido.')
  })

  it('acepta un email normal, con espacios alrededor', () => {
    expect(emailError('  organizador@example.com ')).toBeNull()
  })
})

describe('validación de contraseña', () => {
  it('en el login solo exige que haya contraseña', () => {
    expect(passwordError('')).toBe('La contraseña es obligatoria.')
    expect(passwordError('123')).toBeNull()
  })

  it('en el registro pide 8 caracteres, más que el mínimo del servidor', () => {
    expect(newPasswordError('1234567')).toBe('La contraseña necesita al menos 8 caracteres.')
    expect(newPasswordError('12345678')).toBeNull()
  })

  it('no inventa reglas de mayúsculas ni símbolos', () => {
    expect(newPasswordError('todorro')) 
      .toBe('La contraseña necesita al menos 8 caracteres.')
    expect(newPasswordError('solominusculas')).toBeNull()
  })
})

describe('repetir contraseña', () => {
  it('exige el segundo campo', () => {
    expect(repeatPasswordError('', 'secreta123')).toBe('Falta repetir la contraseña.')
  })

  it('detecta la diferencia de un carácter', () => {
    expect(repeatPasswordError('secreta124', 'secreta123')).toBe('Las contraseñas no coinciden.')
    expect(repeatPasswordError('secreta123', 'secreta123')).toBeNull()
  })
})

describe('nombre visible', () => {
  it('es opcional y solo limita el largo', () => {
    expect(displayNameError('')).toBeNull()
    expect(displayNameError('a'.repeat(60))).toBeNull()
    expect(displayNameError('a'.repeat(61))).toBe('El nombre admite hasta 60 caracteres.')
  })
})

describe('ruta de retorno', () => {
  it('acepta rutas internas', () => {
    expect(normalizeRedirect('/torneos/copa-2026')).toBe('/torneos/copa-2026')
    expect(normalizeRedirect('/')).toBe('/')
  })

  it('cae a la portada con URL absolutas o protocolo relativo', () => {
    expect(normalizeRedirect('https://evil.example')).toBe('/')
    expect(normalizeRedirect('//evil.example/path')).toBe('/')
    expect(normalizeRedirect('/\\evil.example')).toBe('/')
    expect(normalizeRedirect('javascript:alert(1)')).toBe('/')
    expect(normalizeRedirect(null)).toBe('/')
    expect(normalizeRedirect(undefined)).toBe('/')
  })

  it('descarta espacios y controles', () => {
    expect(normalizeRedirect('/ruta con espacio')).toBe('/')
    expect(normalizeRedirect('/ruta\nsalto')).toBe('/')
  })

  it('lee el parámetro del router sin confiar en su contenido', () => {
    expect(parseRedirectSearch({ redirect: '/torneos' })).toEqual({ redirect: '/torneos' })
    expect(parseRedirectSearch({ redirect: 42 })).toEqual({ redirect: undefined })
    expect(parseRedirectSearch({})).toEqual({ redirect: undefined })
  })
})
