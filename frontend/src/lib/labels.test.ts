import { describe, expect, it } from 'vitest'
import { scheduleDayLabel, scheduleTimeLabel, wallClockDate } from '@/lib/labels'

/**
 * El horario del partido es hora de la sede. El texto de la base no lleva zona, así que se lee tal
 * cual: 09:00 es 09:00 en cualquier huso, también en el del proceso que corre los tests.
 */
describe('horario de sede', () => {
  it('no corre la hora al huso de quien mira', () => {
    expect(scheduleTimeLabel('2027-03-14T09:00:00')).toContain('09:00')
    expect(scheduleTimeLabel('2027-03-14 09:00:00')).toContain('09:00')
    expect(scheduleTimeLabel('2027-03-14T23:30:00')).toContain('23:30')
  })

  it('incluye el día del partido', () => {
    expect(scheduleTimeLabel('2027-03-14T09:00:00')).toContain('14')
    expect(scheduleDayLabel('2027-03-14T09:00:00')).toContain('14 mar')
  })

  it('lee una fecha sin hora, como la de los días de juego', () => {
    expect(scheduleDayLabel('2027-03-14')).toContain('14 mar')
  })

  it('sin horario lo dice en palabras', () => {
    expect(scheduleTimeLabel(null)).toBe('Sin programar')
    expect(scheduleDayLabel(null)).toBe('Sin programar')
    expect(scheduleTimeLabel('')).toBe('Sin programar')
  })

  it('descarta un texto que no es un horario', () => {
    expect(wallClockDate('cualquier cosa')).toBeNull()
    expect(scheduleTimeLabel('cualquier cosa')).toBe('Sin programar')
  })
})
