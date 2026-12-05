import { queryOptions } from '@tanstack/react-query'
import type { Database } from '@/lib/database.types'
import { getSupabase } from '@/lib/supabase'

/**
 * Fixture del torneo: los cruces generados.
 *
 * Se leen de la tabla porque la RLS ya decide qué partidos existen para quien mira. La generación
 * es una RPC: el cuadro lo arma el servidor, no el cliente.
 */

export type Match = Database['public']['Tables']['matches']['Row']

export const matchesQuery = (tournamentId: string) =>
  queryOptions({
    queryKey: ['panel', 'matches', tournamentId],
    queryFn: async (): Promise<Match[]> => {
      const { data, error } = await getSupabase()
        .from('matches')
        .select('*')
        .eq('tournament_id', tournamentId)
        .order('phase', { ascending: true })
        .order('round', { ascending: true })
        .order('slot', { ascending: true })

      if (error) throw new Error(error.message)
      return data ?? []
    },
  })

export async function generateFixture(tournamentId: string, replace = false): Promise<number> {
  const { data, error } = await getSupabase().rpc('generate_fixture', {
    p_tournament_id: tournamentId,
    p_replace: replace,
  })
  if (error) throw error
  return data ?? 0
}

/** Traducción de los códigos de `generate_fixture`; nunca se muestra el código. */
export function fixtureErrorMessage(failure: unknown): string {
  const code = (failure as { code?: string })?.code
  if (code === 'KR040') return 'Necesitás al menos dos equipos para generar el fixture.'
  if (code === 'KR043') return 'Este torneo es personalizado: el cuadro se arma a mano.'
  if (code === 'KR041') return 'El torneo ya tiene fixture. Regenerarlo lo reemplaza.'
  if (code === 'KR042') return 'Hay resultados cargados: el fixture ya no se puede regenerar.'
  if (code === 'KR013') return 'Solo quien administra el torneo puede generar el fixture.'
  return 'No pudimos generar el fixture. Probá de nuevo.'
}

/**
 * Un agrupador del canva: una caja con nombre («Grupo A», «Copa de plata») que contiene cruces y de
 * la que salen las líneas hacia los cruces que consumen una posición suya.
 *
 * No es un grupo del formato automático —esos los crea el generador y no se mueven—: es una pieza
 * del mapa que ubica quien organiza, con coordenadas propias. Por eso se lee y se mueve aparte.
 */
export type CustomGroup = Database['public']['Tables']['custom_groups']['Row']

/**
 * Agrupadores del torneo, en orden de nombre.
 *
 * Se leen de la tabla y no de los partidos porque una caja vacía también se dibuja: el organizador
 * la crea primero y le asigna cruces después.
 */
export const customGroupsQuery = (tournamentId: string) =>
  queryOptions({
    queryKey: ['panel', 'custom-groups', tournamentId],
    queryFn: async (): Promise<CustomGroup[]> => {
      const { data, error } = await getSupabase()
        .from('custom_groups')
        .select('*')
        .eq('tournament_id', tournamentId)
        .order('title', { ascending: true })

      if (error) throw new Error(error.message)
      return data ?? []
    },
  })

export type CustomGroupInput = {
  /** Nombre de la caja, 1..60 y único por torneo. */
  title: string
  /** Coordenadas dentro del lienzo. En el alta, la base arranca en la esquina. */
  positionX?: number
  positionY?: number
}

export async function createCustomGroup(
  tournamentId: string,
  input: CustomGroupInput,
): Promise<string> {
  const { data, error } = await getSupabase().rpc('create_custom_group', {
    p_tournament_id: tournamentId,
    p_title: input.title.trim(),
    ...(input.positionX === undefined ? {} : { p_position_x: input.positionX }),
    ...(input.positionY === undefined ? {} : { p_position_y: input.positionY }),
  })
  if (error) throw error
  if (!data) throw new Error('create_custom_group_no_row')
  return data
}

/**
 * Renombra y, si vienen, mueve un agrupador.
 *
 * Las coordenadas nulas las conserva el servidor: arrastrar la caja y renombrarla son dos gestos
 * distintos y cada uno manda solo lo que cambió.
 */
export async function updateCustomGroup(
  groupId: string,
  input: { title: string; positionX?: number; positionY?: number },
): Promise<void> {
  const { error } = await getSupabase().rpc('update_custom_group', {
    p_group_id: groupId,
    p_title: input.title.trim(),
    ...(input.positionX === undefined ? {} : { p_position_x: input.positionX }),
    ...(input.positionY === undefined ? {} : { p_position_y: input.positionY }),
  })
  if (error) throw error
}

/**
 * Borra el agrupador. Sus cruces no se borran: dejan de pertenecerle y pierden el origen que lo
 * usaba, porque una caja vacía no explica de dónde salía un clasificado.
 */
export async function deleteCustomGroup(groupId: string): Promise<void> {
  const { error } = await getSupabase().rpc('delete_custom_group', { p_group_id: groupId })
  if (error) throw error
}

export type MatchSide = 'home' | 'away'

/**
 * Cómo se nombra un cruce en cualquier parte de la interfaz: `#47`.
 *
 * El número es estable por torneo y lo asigna la base, así que sirve para hablar de un partido del
 * cuadro —en la mesa, en el mapa, en el origen de otro cruce— sin depender de su fecha ni de dónde
 * está dibujado. Las filas anteriores a la numeración caen en su título o en su fecha.
 */
export function matchTag(match: Match): string {
  if (match.custom_number) return `#${match.custom_number}`
  const title = match.title?.trim()
  return title ? title : `Fecha ${match.round}`
}

/**
 * Intercambia un equipo entre dos casillas del mismo torneo.
 *
 * El intercambio es atómico en el servidor: si el arrastre sale mal, nadie desaparece del cuadro.
 * Los lados derivados —siembras y ganadores de otro partido— los rechaza la RPC.
 */
export async function swapMatchTeams(
  fromMatch: string,
  fromSide: MatchSide,
  toMatch: string,
  toSide: MatchSide,
): Promise<void> {
  const { error } = await getSupabase().rpc('swap_match_teams', {
    p_from_match: fromMatch,
    p_from_side: fromSide,
    p_to_match: toMatch,
    p_to_side: toSide,
  })
  if (error) throw error
}

/**
 * Un lado del cruce: el equipo —la resolución— y/o de dónde sale —la procedencia—.
 *
 * Los dos conviven. Un lado resuelto a mano conserva su origen para que la línea que lo alimenta no
 * desaparezca del cuadro, y un lado sin equipo dice `1º Grupo A` o `Ganador #4` hasta que la
 * persona lo resuelva. Habitualmente llega uno de los dos; la base acepta los dos juntos.
 */
export type CustomSideInput = {
  teamId?: string | null
  sourceMatchId?: string | null
  /**
   * De qué lado del cruce de origen sale este lado: `winner` (por defecto) o `loser`.
   *
   * Es lo que permite dibujar un tercer puesto de verdad: el perdedor de cada semifinal. Solo
   * significa algo cuando hay `sourceMatchId`; con origen por agrupador el lado ya es una posición
   * de la tabla.
   */
  sourceOutcome?: Database['public']['Enums']['match_source_outcome'] | null
  sourceGroupId?: string | null
  /** Posición dentro del agrupador de origen, 1..8. Obligatoria cuando hay `sourceGroupId`. */
  sourceGroupPosition?: number | null
}

/**
 * Un cruce personalizado: lo que el organizador escribe en el mapa.
 *
 * Es un partido de verdad —fase `custom`, con fecha—, así que comparte con el resto la mesa, el
 * reloj, la programación y la tabla. Lo único que cambia es que no lo dibuja un algoritmo: lo
 * ubica una persona, con nombre propio si quiere. La cancha y el horario son opcionales porque el
 * cuadro se arma antes de saber cuándo se juega, y los dos lados pueden quedar por definir.
 */
export type CustomMatchInput = {
  /** Fecha del torneo, 1..99. */
  round: number
  /** Nombre del nodo; vacío deja `Fecha N`. */
  title?: string
  courtId?: string
  /** Hora de pared de la sede, tal como se escribe en el calendario. */
  scheduledAt?: string
  /** Agrupador al que pertenece el cruce; nulo lo deja suelto en el mapa. */
  customGroupId?: string | null
  /** Lado que viste gorros blancos; sin elegir, el local. */
  whiteSide?: MatchSide
  home: CustomSideInput
  away: CustomSideInput
}

/**
 * Los `p_*` planos de las dos RPCs del cruce.
 *
 * Viajan **siempre los dieciséis**: el equipo y los dos orígenes de cada lado, aunque falten, más el
 * color del gorro. `update_custom_match` reemplaza el estado de los lados en vez de parchearlo, así
 * que un origen que no se manda se borra. Mandar el lado completo es lo que hace que resolver un
 * equipo no le borre la procedencia, y que limpiar un origen sea una decisión y no un campo olvidado.
 *
 * Un valor ausente se manda ausente y no `null` porque así lo declaran los tipos generados: la
 * función lo recibe igual, porque todos esos parámetros tienen `default null` y PostgREST completa
 * los que no llegan. El efecto en la base es el mismo; el tipo manda. El color es la excepción: se
 * manda elegido o el local por defecto, porque un lado nulo no es un lado.
 */
function customMatchArgs(input: CustomMatchInput) {
  const title = input.title?.trim()
  // Un lado nulo no es un lado: el color va elegido o el local, que es el default de la base.
  const whiteSide: MatchSide = input.whiteSide === 'away' ? 'away' : 'home'
  return {
    p_round: input.round,
    p_white_side: whiteSide,
    p_home_team_id: input.home.teamId ?? undefined,
    p_home_source_match_id: input.home.sourceMatchId ?? undefined,
    p_home_source_outcome: input.home.sourceMatchId
      ? (input.home.sourceOutcome ?? undefined)
      : undefined,
    p_home_source_group_id: input.home.sourceGroupId ?? undefined,
    p_home_source_group_position: input.home.sourceGroupId
      ? (input.home.sourceGroupPosition ?? undefined)
      : undefined,
    p_away_team_id: input.away.teamId ?? undefined,
    p_away_source_match_id: input.away.sourceMatchId ?? undefined,
    p_away_source_outcome: input.away.sourceMatchId
      ? (input.away.sourceOutcome ?? undefined)
      : undefined,
    p_away_source_group_id: input.away.sourceGroupId ?? undefined,
    p_away_source_group_position: input.away.sourceGroupId
      ? (input.away.sourceGroupPosition ?? undefined)
      : undefined,
    p_title: title ? title : undefined,
    p_court_id: input.courtId ? input.courtId : undefined,
    p_scheduled_at: input.scheduledAt ? input.scheduledAt : undefined,
    p_custom_group_id: input.customGroupId ?? undefined,
  }
}

export async function createCustomMatch(
  tournamentId: string,
  input: CustomMatchInput,
): Promise<string> {
  const { data, error } = await getSupabase().rpc('create_custom_match', {
    p_tournament_id: tournamentId,
    ...customMatchArgs(input),
  })
  if (error) throw error
  if (!data) throw new Error('create_custom_match_no_row')
  return data
}

export async function updateCustomMatch(
  matchId: string,
  input: CustomMatchInput,
): Promise<void> {
  const { error } = await getSupabase().rpc('update_custom_match', {
    p_match_id: matchId,
    ...customMatchArgs(input),
  })
  if (error) throw error
}

export async function deleteCustomMatch(matchId: string): Promise<void> {
  const { error } = await getSupabase().rpc('delete_custom_match', { p_match_id: matchId })
  if (error) throw error
}

/**
 * Materializa los cierres que el reloj ya determinó y vuelve a resolver el cuadro personalizado.
 *
 * El cuadro se resuelve solo cuando termina un partido, pero un partido que el reloj cerró mientras
 * nadie tocaba la mesa deja la fila en `running`: la ficha ya lo muestra terminado y el cuadro no.
 * Abrir el fixture con permiso de administración llama a esta puerta; es idempotente y no cambia
 * equipos elegidos a mano. Devuelve cuántos lados completó.
 */
export async function resolveBracket(tournamentId: string): Promise<number> {
  const { data, error } = await getSupabase().rpc('resolve_bracket', {
    p_tournament_id: tournamentId,
  })
  if (error) throw error
  return data ?? 0
}

/**
 * Traducción de los rechazos de las tres RPCs del cuadro personalizado. Nunca se muestra el código.
 *
 * Los invariantes que importan están acá porque son la respuesta a una pregunta real: *¿por qué no
 * entra este cruce?* La frase dice el motivo y, cuando lo hay, la salida. `action` separa borrar de
 * guardar: el mismo `KR051` significa «está en juego» al borrar y «ya se jugó» al editar.
 */
export function customMatchErrorMessage(
  failure: unknown,
  fallback = 'No pudimos guardar el cruce. Probá de nuevo.',
  action: 'save' | 'delete' = 'save',
): string {
  const code = (failure as { code?: string })?.code
  switch (code) {
    case 'KR007':
      return 'El torneo ya no existe: puede que la base se haya reiniciado. Recargá la página.'
    case 'KR043':
      return 'En un torneo personalizado el cuadro se arma a mano, no se genera.'
    case 'KR044':
      return 'Este torneo no es de formato personalizado: sus cruces se arman con el fixture.'
    case 'KR045':
      return 'Ese partido no es un cruce personalizado.'
    case 'KR046':
      return 'La fecha del cruce va de 1 a 99.'
    case 'KR024':
      return 'El origen por grupo necesita una posición del 1 al 8.'
    case 'KR026':
      return 'Ya hay un grupo con ese nombre. Elegí otro.'
    case 'KR047':
      return 'El nombre admite hasta 60 caracteres.'
    case 'KR050':
      return 'Ese cruce ya no existe. Puede que lo hayan borrado.'
    case 'KR051':
      return action === 'delete'
        ? 'Ese partido está en juego: se borra cuando el reloj está detenido.'
        : 'El partido ya se jugó o está en juego: el cruce no se edita. Corregí las jugadas desde la ficha.'
    case 'KR089':
      return 'Ese partido ya definió un cruce que se jugó o está en juego: resolvé ese cruce primero.'
    case 'KR052':
      return 'Uno de los equipos ya juega a esa hora. Cambiá el horario o el equipo.'
    case 'KR053':
      return 'Un equipo no puede jugar contra sí mismo.'
    case 'KR057':
      return 'Los dos equipos tienen que ser de este torneo.'
    case 'KR058':
      return 'Esa cancha no es de este torneo o está inactiva.'
    case 'KR059':
      return 'La cancha ya está ocupada a esa hora. Probá otra cancha u otro horario.'
    case 'KR069':
      return 'Ese grupo ya no existe. Puede que lo hayan borrado.'
    case 'KR099':
      return 'Ese origen cerraría un círculo: un cruce no puede salir de sí mismo ni de uno que depende de él.'
    default:
      return fallback
  }
}

/** Guarda en lote dónde quedó cada nodo del mapa (coordenadas dentro del lienzo). */
export async function saveMatchPositions(
  tournamentId: string,
  batch: { id: string; x: number; y: number }[],
): Promise<number> {
  if (batch.length === 0) return 0
  const { data, error } = await getSupabase().rpc('save_match_positions', {
    p_tournament_id: tournamentId,
    p_positions: batch,
  })
  if (error) throw error
  return data ?? 0
}
