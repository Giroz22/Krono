import { describe, expect, it } from 'vitest'
import { bestDefense, rankDiscipline, rankPlayers, type PlayerStats } from './stats'
import type { Player } from './players'

const player = (id: string, cap: number, last: string | null): Player =>
  ({
    id,
    tournament_id: 't1',
    team_id: 'team-1',
    first_name: 'Jugador',
    last_name: last,
    cap_number: cap,
    is_captain: false,
    is_vice_captain: false,
    status: 'enabled',
    photo_path: null,
    created_at: '',
    updated_at: '',
  }) as Player

const stats = (playerId: string, goals: number, fouls: number): PlayerStats =>
  ({
    player_id: playerId,
    tournament_id: 't1',
    team_id: 'team-1',
    goals,
    fouls,
    expulsions: 0,
    expulsion_seconds: 0,
    penalty_goals: 0,
  }) as PlayerStats

describe('rankings del torneo', () => {
  const players = [player('p1', 7, 'Gómez'), player('p2', 9, null), player('p3', 4, 'Alba')]
  const teams = [{ id: 'team-1', name: 'Tiburones' }]

  it('ordena de mayor a menor y deja afuera a quien no tiene nada', () => {
    const rows = rankPlayers(players, [stats('p1', 3, 0), stats('p2', 0, 2)], teams, (row) => row.goals ?? 0)
    expect(rows.map((row) => row.player.id)).toEqual(['p1'])
    expect(rows[0]?.value).toBe(3)
    expect(rows[0]?.teamName).toBe('Tiburones')
  })

  it('a igualdad ordena por apellido y no rompe con apellidos vacíos', () => {
    const rows = rankPlayers(players, [stats('p1', 1, 1), stats('p2', 1, 1)], teams, (row) => row.fouls ?? 0)
    expect(rows.map((row) => row.player.id)).toEqual(['p2', 'p1'])
  })

  it('la valla ordena por goles en contra y desempata por los de enfrente', () => {
    const table = bestDefense(
      [
        { id: 'a', name: 'A' },
        { id: 'b', name: 'B' },
      ],
      [
        { team_id: 'a', tournament_id: 't1', goals_for: 1, goals_against: 2, fouls: 0 },
        { team_id: 'b', tournament_id: 't1', goals_for: 5, goals_against: 2, fouls: 0 },
      ] as never,
    )
    expect(table.map((row) => row.name)).toEqual(['B', 'A'])
  })

  it('la disciplina junta faltas y expulsiones y ordena por el total', () => {
    const rows = rankDiscipline(players, [stats('p1', 0, 2), stats('p2', 0, 3)], teams)
    // p2 tiene una falta más; el orden es por el total, no por una columna suelta.
    expect(rows.map((row) => row.player.id)).toEqual(['p2', 'p1'])
    expect(rows[0]).toMatchObject({ fouls: 3, expulsions: 0, teamName: 'Tiburones' })
  })

  it('la disciplina deja afuera a quien no tiene ni faltas ni expulsiones', () => {
    const rows = rankDiscipline(players, [stats('p1', 4, 0), stats('p2', 0, 1)], teams)
    expect(rows.map((row) => row.player.id)).toEqual(['p2'])
  })
})
