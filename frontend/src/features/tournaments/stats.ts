import { queryOptions } from '@tanstack/react-query'
import type { Database } from '@/lib/database.types'
import { IMAGE_MAX_BYTES, IMAGE_MAX_DIMENSION, prepareImage } from '@/lib/image'
import { getSupabase } from '@/lib/supabase'
import type { PlayerWithProfile } from './players'

/**
 * Estadísticas del torneo.
 *
 * Salen de las vistas `player_tournament_stats` y `team_tournament_stats`, que cuentan los hechos
 * ya registrados en `match_events` con la RLS de quien mira. No hay totales guardados: anular un
 * gol o una falta mueve la estadística sola.
 */

export type PlayerStats = Database['public']['Views']['player_tournament_stats']['Row']
export type TeamStats = Database['public']['Views']['team_tournament_stats']['Row']

export const playerStatsQuery = (tournamentId: string) =>
  queryOptions({
    queryKey: ['panel', 'player-stats', tournamentId],
    queryFn: async (): Promise<PlayerStats[]> => {
      const { data, error } = await getSupabase()
        .from('player_tournament_stats')
        .select('*')
        .eq('tournament_id', tournamentId)
      if (error) throw new Error(error.message)
      return data ?? []
    },
  })

export const teamStatsQuery = (tournamentId: string) =>
  queryOptions({
    queryKey: ['panel', 'team-stats', tournamentId],
    queryFn: async (): Promise<TeamStats[]> => {
      const { data, error } = await getSupabase()
        .from('team_tournament_stats')
        .select('*')
        .eq('tournament_id', tournamentId)
      if (error) throw new Error(error.message)
      return data ?? []
    },
  })

/** Una fila del ranking: el deportista, su equipo y el número que ordena la tabla. */
export type PlayerRankRow = { player: PlayerWithProfile; teamName: string; value: number }

/**
 * Arma el ranking de una estadística de deportista. Solo entra quien tiene algo que mostrar: una
 * tabla de veinte ceros no informa nada.
 */
export function rankPlayers(
  players: PlayerWithProfile[],
  stats: PlayerStats[],
  teams: { id: string; name: string }[],
  pick: (row: PlayerStats) => number,
  limit = 5,
): PlayerRankRow[] {
  const teamName = new Map(teams.map((team) => [team.id, team.name]))

  return players
    .map((player) => {
      const row = stats.find((candidate) => candidate.player_id === player.id)
      return {
        player,
        teamName: player.team_id ? (teamName.get(player.team_id) ?? 'Sin equipo') : 'Sin equipo',
        value: row ? pick(row) : 0,
      }
    })
    .filter((row) => row.value > 0)
    .sort((a, b) => compareRanking(a.value, b.value, a.player, b.player))
    .slice(0, limit)
}

/** Una fila de disciplina: las faltas y las expulsiones de un deportista, en una sola tabla. */
export type DisciplineRow = {
  player: PlayerWithProfile
  teamName: string
  fouls: number
  expulsions: number
}

/**
 * Disciplina del torneo: faltas y expulsiones juntas.
 *
 * Son el mismo hecho con distinta gravedad, así que no necesitan dos rankings casi idénticos: una
 * tabla con las dos columnas dice quién se lleva el partido por delante y de qué manera. Ordena
 * por el total de infracciones —y a igualdad, por apellido— y deja afuera a quien no tiene
 * ninguna, igual que los demás rankings.
 */
export function rankDiscipline(
  players: PlayerWithProfile[],
  stats: PlayerStats[],
  teams: { id: string; name: string }[],
  limit = 5,
): DisciplineRow[] {
  const teamName = new Map(teams.map((team) => [team.id, team.name]))

  return players
    .map((player) => {
      const row = stats.find((candidate) => candidate.player_id === player.id)
      return {
        player,
        teamName: player.team_id ? (teamName.get(player.team_id) ?? 'Sin equipo') : 'Sin equipo',
        fouls: row?.fouls ?? 0,
        expulsions: row?.expulsions ?? 0,
      }
    })
    .filter((row) => row.fouls + row.expulsions > 0)
    .sort((a, b) =>
      compareRanking(a.fouls + a.expulsions, b.fouls + b.expulsions, a.player, b.player),
    )
    .slice(0, limit)
}

/** Mayor primero; a igualdad, apellido (y nombre) en castellano. Vacíos al final de su grupo. */
function compareRanking(
  aValue: number,
  bValue: number,
  aPlayer: PlayerWithProfile,
  bPlayer: PlayerWithProfile,
): number {
  if (aValue !== bValue) return bValue - aValue
  return `${aPlayer.last_name ?? ''} ${aPlayer.first_name}`.localeCompare(
    `${bPlayer.last_name ?? ''} ${bPlayer.first_name}`,
    'es',
  )
}

/** Valla menos vencida: primero el que menos goles recibió, y a igualdad el que más convirtió. */
export function bestDefense(
  teams: { id: string; name: string }[],
  stats: TeamStats[],
  limit = 5,
): { id: string; name: string; against: number; goalsFor: number }[] {
  return teams
    .map((team) => {
      const row = stats.find((candidate) => candidate.team_id === team.id)
      return {
        id: team.id,
        name: team.name,
        against: row?.goals_against ?? 0,
        goalsFor: row?.goals_for ?? 0,
      }
    })
    .sort((a, b) => a.against - b.against || b.goalsFor - a.goalsFor)
    .slice(0, limit)
}

/** Datos de la página de un deportista: el jugador, su equipo y sus números. */
export const playerDetailQuery = (tournamentId: string, playerId: string) =>
  queryOptions({
    queryKey: ['panel', 'player-detail', tournamentId, playerId],
    queryFn: async () => {
      const [players, teams, stats] = await Promise.all([
        getSupabase()
          .from('players')
          .select('*, profiles ( avatar_path, display_name )')
          .eq('tournament_id', tournamentId)
          .order('cap_number', { ascending: true })
          .then(({ data, error }) => {
            if (error) throw new Error(error.message)
            return (data ?? []) as PlayerWithProfile[]
          }),
        getSupabase()
          .from('teams')
          .select('*')
          .eq('tournament_id', tournamentId)
          .then(({ data, error }) => {
            if (error) throw new Error(error.message)
            return data ?? []
          }),
        getSupabase()
          .from('player_tournament_stats')
          .select('*')
          .eq('tournament_id', tournamentId)
          .then(({ data, error }) => {
            if (error) throw new Error(error.message)
            return data ?? []
          }),
      ])
      return {
        player: players.find((candidate) => candidate.id === playerId) ?? null,
        teams,
        stats: stats.find((candidate) => candidate.player_id === playerId) ?? null,
      }
    },
  })

/** Sube la foto del deportista y guarda la ruta. Devuelve el jugador actualizado. */
export async function uploadPlayerPhoto(playerId: string, file: File): Promise<void> {
  const { PLAYER_PHOTO_BUCKET, avatarObjectPath } = await import('@/lib/avatar')
  const prepared = await prepareImage(file, {
    maxBytes: IMAGE_MAX_BYTES.photo,
    maxDimension: IMAGE_MAX_DIMENSION.photo,
  })
  const path = avatarObjectPath(playerId, prepared)

  const upload = await getSupabase()
    .storage.from(PLAYER_PHOTO_BUCKET)
    .upload(path, prepared, { cacheControl: '3600', upsert: false, contentType: prepared.type })
  if (upload.error) {
    throw new Error('No pudimos subir la foto. Revisá la conexión e intentá de nuevo.')
  }

  const { error } = await getSupabase().rpc('set_player_photo', {
    p_player_id: playerId,
    p_path: path,
  })
  if (error) throw error
}

export type PlayerMatchRow = Database['public']['Views']['player_match_history']['Row']

/** Historial del equipo del deportista: primero lo programado más reciente. */
export const playerMatchHistoryQuery = (tournamentId: string, playerId: string) =>
  queryOptions({
    queryKey: ['panel', 'player-matches', tournamentId, playerId],
    queryFn: async (): Promise<PlayerMatchRow[]> => {
      const { data, error } = await getSupabase()
        .from('player_match_history')
        .select('*')
        .eq('tournament_id', tournamentId)
        .eq('player_id', playerId)
      if (error) throw new Error(error.message)
      return (data ?? []).sort((a, b) => {
        if (a.scheduled_at === b.scheduled_at) return a.round - b.round || a.slot - b.slot
        if (a.scheduled_at === null) return 1
        if (b.scheduled_at === null) return -1
        return a.scheduled_at < b.scheduled_at ? 1 : -1
      })
    },
  })
