import { queryOptions } from '@tanstack/react-query'
import type { Database } from '@/lib/database.types'
import { getSupabase } from '@/lib/supabase'

/**
 * Datos de la página de una persona (`/panel/personas/$profileId`).
 *
 * La persona es la **cuenta** (`profiles`), no el deportista del plantel (`players`): el nombre
 * visible —el apodo— y las fotos viven en el perfil, y los torneos en los que jugó son las filas
 * del plantel que apuntan a esa cuenta con `user_id`. Un deportista cargado a mano, sin cuenta,
 * no tiene página: no hay a quién mostrar.
 *
 * Son tres lecturas y no una con `join` embebido porque las claves foráneas no están declaradas en
 * los tipos: el nombre del torneo y el del equipo se resuelven con dos consultas por `id`, y la
 * RLS de cada tabla decide qué llega. Nada se inventa cuando falta: equipo y torneo se muestran
 * solo si la lectura los devolvió.
 */

export type PersonProfile = Pick<
  Database['public']['Tables']['profiles']['Row'],
  'id' | 'display_name' | 'avatar_path' | 'banner_path' | 'category'
>

export type PersonTournament = {
  /** Fila del plantel: es la que dice el gorro, el apodo y el equipo de ese torneo. */
  playerId: string
  nickname: string | null
  capNumber: number | null
  teamName: string | null
  tournamentId: string
  tournamentName: string | null
  tournamentSlug: string | null
  tournamentStatus: Database['public']['Enums']['tournament_status'] | null
}

export const personQuery = (profileId: string) =>
  queryOptions({
    queryKey: ['panel', 'person', profileId],
    queryFn: async (): Promise<PersonProfile | null> => {
      const { data, error } = await getSupabase()
        .from('profiles')
        .select('id, display_name, avatar_path, banner_path, category')
        .eq('id', profileId)
        .maybeSingle()

      if (error) throw new Error(error.message)
      return data
    },
  })

export const personTournamentsQuery = (profileId: string) =>
  queryOptions({
    queryKey: ['panel', 'person', profileId, 'tournaments'],
    queryFn: async (): Promise<PersonTournament[]> => {
      const supabase = getSupabase()

      const { data: rows, error: playersError } = await supabase
        .from('players')
        .select('id, nickname, cap_number, team_id, tournament_id')
        .eq('user_id', profileId)
        .order('cap_number', { ascending: true })

      if (playersError) throw new Error(playersError.message)
      const squad = rows ?? []
      if (squad.length === 0) return []

      const tournamentIds = [...new Set(squad.map((row) => row.tournament_id))]
      const teamIds = [...new Set(squad.map((row) => row.team_id).filter((id): id is string => id !== null))]

      const [tournaments, teams] = await Promise.all([
        supabase
          .from('tournaments')
          .select('id, name, slug, status')
          .in('id', tournamentIds)
          .then(({ data, error }) => {
            if (error) throw new Error(error.message)
            return data ?? []
          }),
        supabase
          .from('teams')
          .select('id, name')
          .in('id', teamIds)
          .then(({ data, error }) => {
            if (error) throw new Error(error.message)
            return data ?? []
          }),
      ])

      const tournamentById = new Map(tournaments.map((row) => [row.id, row]))
      const teamById = new Map(teams.map((row) => [row.id, row]))

      return squad
        .map((row) => {
          const tournament = tournamentById.get(row.tournament_id) ?? null
          return {
            playerId: row.id,
            nickname: row.nickname,
            capNumber: row.cap_number,
            teamName: row.team_id ? (teamById.get(row.team_id)?.name ?? null) : null,
            tournamentId: row.tournament_id,
            tournamentName: tournament?.name ?? null,
            tournamentSlug: tournament?.slug ?? null,
            tournamentStatus: tournament?.status ?? null,
          }
        })
        .sort((a, b) =>
          (a.tournamentName ?? '').localeCompare(b.tournamentName ?? '', 'es'),
        )
    },
  })

/**
 * Lo que resume la trayectoria de la persona: cuántos torneos jugó y con qué gorro.
 *
 * El gorro habitual se cuenta acá, no en la base: son las mismas filas del plantel que ya se
 * leyeron para la tabla. El total cuenta **torneos distintos** (alguien puede haber jugado dos
 * equipos del mismo torneo); a igualdad de usos gana el número más bajo, que es el que se repite
 * primero en el tiempo cuando no hay más información.
 */
export function personSummary(rows: PersonTournament[]): {
  tournaments: number
  cap: { number: number; count: number } | null
} {
  const tournaments = new Set(rows.map((row) => row.tournamentId)).size
  const counts = new Map<number, number>()
  for (const row of rows) {
    if (row.capNumber === null) continue
    counts.set(row.capNumber, (counts.get(row.capNumber) ?? 0) + 1)
  }

  let best: { number: number; count: number } | null = null
  for (const [number, count] of counts) {
    if (
      best === null ||
      count > best.count ||
      (count === best.count && number < best.number)
    ) {
      best = { number, count }
    }
  }

  return { tournaments, cap: best }
}

/** Cambia el nombre visible. La política `profiles_update_self` deja la fila propia y la del administrador. */
export async function renameProfile(profileId: string, displayName: string): Promise<void> {
  const { error } = await getSupabase()
    .from('profiles')
    .update({ display_name: displayName })
    .eq('id', profileId)

  if (error) throw new Error(error.message)
}
