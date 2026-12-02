import { describe, expect, it } from 'vitest'
import {
  DEFAULT_STANDINGS_ORDER,
  finishedResults,
  parseStandingsOrder,
  rankStandings,
  standingsPoints,
  type StandingResult,
  type StandingRow,
} from './standings'
import type { MatchOverview } from './overview'

const points = { win: 3, draw: 1, loss: 0 }

function row(teamId: string, values: Partial<StandingRow> = {}): StandingRow {
  return {
    tournament_id: 't',
    group_name: 'A',
    team_id: teamId,
    played: 1,
    won: 0,
    drawn: 0,
    lost: 0,
    goals_for: 0,
    goals_against: 0,
    goal_difference: 0,
    points: 0,
    ...values,
  }
}

const order = (entries: StandingRow[]) => entries.map((entry) => entry.team_id)

describe('rankStandings', () => {
  it('ordena por los criterios del torneo, en orden', () => {
    const rows = [
      row('alfa', { points: 3, goal_difference: 1 }),
      row('bravo', { points: 6, goal_difference: -1 }),
      row('charlie', { points: 3, goal_difference: 4 }),
    ]

    expect(order(rankStandings(rows, [...DEFAULT_STANDINGS_ORDER], points, [])[0]!.entries)).toEqual([
      'bravo',
      'charlie',
      'alfa',
    ])
  })

  it('respeta un orden configurado distinto', () => {
    const rows = [
      row('alfa', { points: 6, goal_difference: -1 }),
      row('bravo', { points: 3, goal_difference: 5 }),
    ]

    expect(
      order(
        rankStandings(rows, ['goal_difference', 'points'], points, [])[0]!.entries,
      ),
    ).toEqual(['bravo', 'alfa'])
  })

  it('desempata por resultado entre los empatados', () => {
    const rows = [
      row('alfa', { points: 3, goal_difference: 0, goals_for: 2, goals_against: 2 }),
      row('bravo', { points: 3, goal_difference: 0, goals_for: 2, goals_against: 2 }),
    ]
    // Alfa le ganó a Bravo; en la tabla general quedaron iguales.
    const results: StandingResult[] = [
      { homeTeamId: 'alfa', awayTeamId: 'bravo', homeScore: 3, awayScore: 0 },
      { homeTeamId: 'alfa', awayTeamId: 'charlie', homeScore: 1, awayScore: 2 },
      { homeTeamId: 'bravo', awayTeamId: 'charlie', homeScore: 3, awayScore: 2 },
    ]

    const ranked = rankStandings(rows, ['points', 'head_to_head'], points, results)[0]!.entries
    expect(order(ranked)).toEqual(['alfa', 'bravo'])
    // El mismo par sin el partido entre ellos no se separa: el orden queda estable.
    const withoutMeeting = rankStandings(rows, ['points', 'head_to_head'], points, [])[0]!.entries
    expect(order(withoutMeeting)).toEqual(['alfa', 'bravo'])
  })

  it('con todo empatado deja el empate y no inventa un sorteo', () => {
    const rows = [row('bravo', { points: 1 }), row('alfa', { points: 1 })]
    const ranked = rankStandings(rows, [...DEFAULT_STANDINGS_ORDER], points, [])[0]!.entries
    expect(order(ranked)).toEqual(['alfa', 'bravo'])
  })

  it('separa los grupos y deja la tabla única en su propio bloque', () => {
    const rows = [
      row('alfa', { group_name: 'B', points: 3 }),
      row('bravo', { group_name: 'A', points: 1 }),
      row('charlie', { group_name: null, points: 2 }),
    ]
    const groups = rankStandings(rows, [...DEFAULT_STANDINGS_ORDER], points, [])
    expect(groups.map((group) => group.group)).toEqual(['A', 'B', null])
    expect(groups.map((group) => order(group.entries))).toEqual([
      ['bravo'],
      ['alfa'],
      ['charlie'],
    ])
  })
})

describe('parseStandingsOrder', () => {
  it('descarta criterios que no entiende y cae al orden por defecto', () => {
    expect(parseStandingsOrder(['points', 'sorteo_manual'])).toEqual(['points'])
    expect(parseStandingsOrder(['raro'])).toEqual(DEFAULT_STANDINGS_ORDER)
    expect(parseStandingsOrder(null)).toEqual(DEFAULT_STANDINGS_ORDER)
  })
})

describe('finishedResults', () => {
  it('solo cuenta partidos terminados con los dos equipos', () => {
    const base = {
      home_team_id: 'alfa',
      away_team_id: 'bravo',
      home_score: 2,
      away_score: 1,
    }
    const matches = [
      { ...base, clock_state: 'finished' },
      { ...base, clock_state: 'running' },
      { ...base, clock_state: 'finished', away_team_id: null },
    ] as unknown as MatchOverview[]

    expect(finishedResults(matches)).toEqual([
      { homeTeamId: 'alfa', awayTeamId: 'bravo', homeScore: 2, awayScore: 1 },
    ])
  })
})

describe('standingsPoints', () => {
  it('lee el puntaje configurado del torneo', () => {
    expect(standingsPoints({ points_win: 2, points_draw: 1, points_loss: 0 })).toEqual({
      win: 2,
      draw: 1,
      loss: 0,
    })
  })
})
