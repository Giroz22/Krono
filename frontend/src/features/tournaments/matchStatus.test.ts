import {
  matchStatus,
  matchStatusLabel,
  matchStatusTone,
  startHint,
  type ScheduleSnapshot,
} from './matchStatus'

/**
 * El cronograma manda: el estado del partido sale de comparar el reloj con la hora de la sede.
 *
 * Las fechas son las que la base entrega en `match_overview`: la hora de pared ya convertida a
 * instante (`scheduled_at_utc`), los dos umbrales y el estado del reloj de juego.
 */

/** 14 mar 2027, 19:00 en Buenos Aires (UTC−3). Los instantes están escritos en UTC a propósito. */
const MATCH: ScheduleSnapshot = {
  clock_state: 'idle',
  scheduled_at_utc: '2027-03-14T22:00:00+00:00',
  starts_soon_at: '2027-03-14T21:45:00+00:00',
  late_at: '2027-03-14T22:05:00+00:00',
}

const at = (iso: string) => Date.parse(iso)

describe('estado del partido', () => {
  it('está programado hasta que falta poco', () => {
    expect(matchStatus(MATCH, at('2027-03-14T15:00:00+00:00'))).toBe('scheduled')
    expect(matchStatus(MATCH, at('2027-03-14T21:44:59+00:00'))).toBe('scheduled')
  })

  it('pasa a próximo a iniciar quince minutos antes', () => {
    expect(matchStatus(MATCH, at('2027-03-14T21:45:00+00:00'))).toBe('upcoming')
    expect(matchStatus(MATCH, at('2027-03-14T22:00:00+00:00'))).toBe('upcoming')
  })

  it('pasa a retrasado cinco minutos después de la hora', () => {
    expect(matchStatus(MATCH, at('2027-03-14T22:04:59+00:00'))).toBe('upcoming')
    expect(matchStatus(MATCH, at('2027-03-14T22:05:00+00:00'))).toBe('delayed')
    expect(matchStatus(MATCH, at('2027-03-14T23:30:00+00:00'))).toBe('delayed')
  })

  it('lo que pasó en la cancha manda sobre el horario', () => {
    expect(matchStatus({ ...MATCH, clock_state: 'running' }, at('2027-03-14T23:30:00+00:00'))).toBe(
      'running',
    )
    expect(matchStatus({ ...MATCH, clock_state: 'paused' }, at('2027-03-14T23:30:00+00:00'))).toBe(
      'paused',
    )
    // Un partido terminado no vuelve a «programado» aunque su hora siga en el futuro.
    expect(
      matchStatus({ ...MATCH, clock_state: 'finished' }, at('2027-03-14T15:00:00+00:00')),
    ).toBe('finished')
  })

  it('sin horario no hay tramo que calcular', () => {
    expect(
      matchStatus(
        {
          clock_state: 'idle',
          scheduled_at_utc: null,
          starts_soon_at: null,
          late_at: null,
        },
        Date.now(),
      ),
    ).toBe('unscheduled')
  })

  it('un umbral que no vino no se inventa', () => {
    expect(matchStatus({ ...MATCH, starts_soon_at: null }, at('2027-03-14T22:30:00+00:00'))).toBe(
      'unscheduled',
    )
  })

  it('cada estado se dice con una palabra', () => {
    expect(matchStatusLabel('scheduled')).toBe('Programado')
    expect(matchStatusLabel('upcoming')).toBe('Próximo a iniciar')
    expect(matchStatusLabel('delayed')).toBe('Retrasado')
    expect(matchStatusLabel('running')).toBe('En juego')
    expect(matchStatusLabel('paused')).toBe('Pausa')
    expect(matchStatusLabel('finished')).toBe('Finalizado')
    expect(matchStatusLabel('unscheduled')).toBe('Sin programar')
  })

  it('solo lo que reclama atención se pinta', () => {
    expect(matchStatusTone('upcoming')).toBe('text-emerald')
    expect(matchStatusTone('delayed')).toBe('text-gold')
    expect(matchStatusTone('scheduled')).toBe('text-frost-dim')
    expect(matchStatusTone('finished')).toBe('text-frost-dim')
  })
})

describe('cuánto falta', () => {
  it('cuenta los minutos que faltan', () => {
    expect(startHint(MATCH, at('2027-03-14T21:48:00+00:00'))).toBe('en 12 min')
    // El minuto que está por empezar cuenta: a las 18:59:30 todavía es «en 1 min».
    expect(startHint(MATCH, at('2027-03-14T21:59:30+00:00'))).toBe('en 1 min')
  })

  it('a la hora dice ahora', () => {
    expect(startHint(MATCH, at('2027-03-14T21:59:59+00:00'))).toBe('en 1 min')
    expect(startHint(MATCH, at('2027-03-14T22:00:00+00:00'))).toBe('ahora')
    expect(startHint(MATCH, at('2027-03-14T22:00:20+00:00'))).toBe('ahora')
  })

  it('después de la hora dice cuánto atraso lleva', () => {
    expect(startHint(MATCH, at('2027-03-14T22:07:00+00:00'))).toBe('7 min')
    expect(startHint(MATCH, at('2027-03-14T22:05:00+00:00'))).toBe('5 min')
  })

  it('lejos de la hora no hay número que mostrar', () => {
    // «en 143 410 min» a dos meses del torneo no informa nada: la fecha ya está en su columna.
    expect(startHint(MATCH, at('2027-03-14T15:00:00+00:00'))).toBe(null)
  })

  it('con el partido en cancha o sin horario no hay nada que esperar', () => {
    expect(startHint({ ...MATCH, clock_state: 'running' }, at('2027-03-14T22:10:00+00:00'))).toBe(
      null,
    )
    expect(startHint({ ...MATCH, clock_state: 'finished' }, at('2027-03-14T22:10:00+00:00'))).toBe(
      null,
    )
    expect(
      startHint(
        { clock_state: 'idle', scheduled_at_utc: null, starts_soon_at: null, late_at: null },
        Date.now(),
      ),
    ).toBe(null)
  })
})
