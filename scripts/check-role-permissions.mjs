#!/usr/bin/env node
/**
 * Matriz de permisos por rol: qué puede y qué no puede hacer cada cuenta del demo.
 *
 * Por qué existe. El 5/12 una validación con `bruno@krono.test` pareció mostrar que un capitán
 * programaba partidos: la cuenta era capitana **y** anotadora, y el permiso extra tapaba la regla.
 * El demo ya tiene una cuenta por rol (ver `backend/supabase/demo.sql`); este script recorre las
 * nueve más el anónimo y compara lo que la base contesta con lo que la regla dice, en los dos
 * sentidos: la acción permitida tiene que funcionar y la prohibida tiene que ser rechazada por la
 * base, no sólo escondida en la interfaz.
 *
 * Cómo decide. Cada sondeo ("probe") es una RPC o una lectura REST con datos válidos y sin
 * consecuencias: renombrar un equipo con el mismo nombre, mover un partido a la hora que ya tiene,
 * crear y borrar una fila de prueba. La clasificación es HTTP: 2xx = permitido, 4xx = rechazado (el
 * motivo esperado es `KR013` / `KR041` / `KR070` según la acción). Un 2xx donde la regla dice que no
 * —o un 4xx donde dice que sí— es un fallo y el script sale con código 1.
 *
 * Excepción conocida: `partido.operar` arranca un partido de verdad, porque no hay forma de sondear el
 * reloj sin moverlo (y lo pausa en el acto: sólo puede haber uno corriendo por torneo). Al terminar
 * quedan cuatro partidos pausados; después del script conviene `pnpm db:reset && pnpm db:demo`.
 *
 * Uso:
 *   pnpm roles:check
 *   SUPABASE_URL=… SUPABASE_ANON_KEY=… node scripts/check-role-permissions.mjs
 */

import { readFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const PASSWORD = 'krono-demo-2027'

// ---------------------------------------------------------------------------
// Cuentas: una por rol. `hint` es cómo se explica el rol en la tabla final.
// ---------------------------------------------------------------------------

const ACCOUNTS = [
  { key: 'anon', hint: 'sin cuenta' },
  { key: 'nora', email: 'nora@krono.test', hint: 'admin de plataforma' },
  { key: 'ana', email: 'ana@krono.test', hint: 'dueña del torneo' },
  { key: 'emilio', email: 'emilio@krono.test', hint: 'staff admin' },
  { key: 'bruno', email: 'bruno@krono.test', hint: 'staff anotador + capitán' },
  { key: 'rita', email: 'rita@krono.test', hint: 'staff registrador' },
  { key: 'carla', email: 'carla@krono.test', hint: 'delegada + vicecapitana' },
  { key: 'nadia', email: 'nadia@krono.test', hint: 'capitana' },
  { key: 'lucia', email: 'lucia@krono.test', hint: 'vicecapitana' },
  { key: 'diego', email: 'diego@krono.test', hint: 'jugador' },
]

const ALL = ACCOUNTS.map((account) => account.key)
/** Todos menos el anónimo: cualquier cuenta con sesión entra al panel. */
const SIGNED = ALL.filter((key) => key !== 'anon')

// ---------------------------------------------------------------------------
// Sondeos. `allow` es la regla aprobada (docs/SCOPE-V1.md §3, §4.0, §8, §10).
// ---------------------------------------------------------------------------

/** @type {{ key: string, label: string, allow: string[], run: Function }[]} */
const PROBES = [
  {
    key: 'torneo.editar',
    label: 'Editar los datos del torneo',
    allow: ['nora', 'ana', 'emilio'],
    run: ({ ids, session }) =>
      rpc(session, 'update_tournament', {
        p_id: ids.tournament.id,
        p_name: ids.tournament.name,
        p_category: ids.tournament.category,
        p_format: ids.tournament.format,
        p_starts_on: ids.tournament.starts_on,
        p_ends_on: ids.tournament.ends_on,
        p_venue: ids.tournament.venue,
        p_time_zone: ids.tournament.time_zone,
      }),
  },
  {
    key: 'torneo.visibilidad',
    label: 'Publicar u ocultar el torneo',
    allow: ['nora', 'ana', 'emilio'],
    run: ({ ids, session }) =>
      rpc(session, 'set_tournament_public', { p_id: ids.tournament.id, p_is_public: true }),
  },
  {
    key: 'torneo.ajustes',
    label: 'Ajustes de juego (períodos, puntos, cupo)',
    allow: ['nora', 'ana', 'emilio'],
    run: ({ ids, session }) =>
      rpc(session, 'update_tournament_settings', {
        p_id: ids.tournament.id,
        p_team_mode: ids.tournament.team_mode,
        p_registration_open: ids.tournament.registration_open,
        p_registration_closes_on: ids.tournament.registration_closes_on,
        p_period_minutes: ids.tournament.period_minutes,
        p_timeout_seconds: ids.tournament.timeout_seconds,
        p_intermission_minutes: ids.tournament.intermission_minutes,
        p_timeouts_per_period: ids.tournament.timeouts_per_period,
        p_slot_buffer_minutes: ids.tournament.slot_buffer_minutes,
      }),
  },
  {
    key: 'torneo.equipos',
    label: 'Alta y baja de equipos',
    allow: ['nora', 'ana', 'emilio'],
    run: async ({ ids, session }) => {
      const created = await rpc(session, 'create_team', {
        p_tournament_id: ids.tournament.id,
        p_name: 'Equipo de prueba',
        p_delegate_id: null,
      })
      if (!created.ok) return created
      const teamId = created.body?.id
      const removed = await rpc(session, 'delete_team', { p_team_id: teamId })
      return removed.ok ? created : removed
    },
  },
  {
    key: 'torneo.plantel',
    label: 'Alta y baja de deportistas',
    allow: ['nora', 'ana', 'emilio'],
    run: async ({ ids, session }) => {
      const created = await rpc(session, 'create_player', {
        p_tournament_id: ids.tournament.id,
        p_team_id: null,
        p_first_name: 'Deportista',
        p_last_name: 'De prueba',
        p_cap_number: null,
        p_category: 'Mixto',
        p_is_captain: false,
        p_is_vice_captain: false,
      })
      if (!created.ok) return created
      const removed = await rpc(session, 'delete_player', { p_player_id: created.body?.id })
      return removed.ok ? created : removed
    },
  },
  {
    key: 'torneo.fixture',
    label: 'Generar y programar el fixture',
    allow: ['nora', 'ana', 'emilio'],
    run: ({ ids, session }) =>
      rpc(session, 'schedule_matches', { p_tournament_id: ids.tournament.id }),
  },
  {
    key: 'torneo.invitaciones',
    label: 'Invitar staff y revocar el link',
    allow: ['nora', 'ana', 'emilio'],
    run: async ({ ids, session }) => {
      const created = await rpc(session, 'create_invite', {
        p_tournament_id: ids.tournament.id,
        p_kind: 'staff',
        p_role: 'registrar',
        p_expires_on: null,
      })
      if (!created.ok) return created
      const revoked = await rpc(session, 'revoke_invite', { p_invite_id: created.body?.id })
      return revoked.ok ? created : revoked
    },
  },
  {
    key: 'partido.programar',
    label: 'Programar el día y la hora de un partido',
    allow: ['nora', 'ana', 'emilio', 'bruno'],
    run: ({ ids, session }) =>
      rpc(session, 'update_match_schedule', {
        p_match_id: ids.scheduledMatch.id,
        p_scheduled_at: ids.scheduledMatch.scheduled_at,
      }),
  },
  {
    key: 'partido.operar',
    label: 'Operar la mesa (arrancar el reloj)',
    allow: ['nora', 'ana', 'emilio', 'bruno'],
    // Arranca un partido distinto por cuenta habilitada y lo pausa en el acto: la mesa lleva un
    // reloj por cancha (KR071), así que una pausa sin soltar el partido dejaría la cancha tomada
    // para las demás cuentas y la comprobación fallaría por diseño y no por permisos. El reloj no
    // se puede sondear sin moverlo.
    run: async ({ ids, session, account }) => {
      const index = ['nora', 'ana', 'emilio', 'bruno'].indexOf(account.key)
      const match = ids.idleMatches[index] ?? ids.idleMatches[0]
      const started = await rpc(session, 'start_match', { p_match_id: match.id })
      if (started.ok) await rpc(session, 'pause_match', { p_match_id: match.id })
      return started
    },
  },
  {
    key: 'partido.evento',
    label: 'Registrar y anular un gol',
    allow: ['nora', 'ana', 'emilio', 'bruno'],
    // Arranca el partido, registra un gol y lo anula con motivo: el marcador vuelve a cero y la mesa
    // queda probada de punta a punta. Los eventos son de solo agregado, así que la anulación es el
    // único camino para no dejar el tanteador tocado.
    run: async ({ ids, session }) => {
      const match = ids.idleMatches[0]
      const started = await rpc(session, 'start_match', { p_match_id: match.id })
      if (!started.ok) return started

      const goal = await rpc(session, 'record_match_event', {
        p_match_id: match.id,
        p_kind: 'goal',
        p_team_id: match.home_team_id ?? match.away_team_id,
        p_player_id: null,
        p_duration_minutes: null,
        p_note: null,
        p_is_penalty: false,
        p_offense_code: null,
        p_is_expulsion: false,
        p_expulsion_minutes: null,
        p_event_id: crypto.randomUUID(),
        p_clock_ms: 0,
        p_period: 1,
      })
      if (goal.ok) {
        await rpc(session, 'annul_match_event', {
          p_event_id: goal.body?.id,
          p_reason: 'prueba de permisos',
        })
      }
      await rpc(session, 'pause_match', { p_match_id: match.id })
      return goal
    },
  },
  {
    key: 'equipo.renombrar',
    label: 'Renombrar el propio equipo',
    allow: ['nora', 'ana', 'emilio', 'bruno', 'lucia'],
    run: ({ ids, session }) =>
      rpc(session, 'update_team', {
        p_team_id: ids.delfines.id,
        p_name: ids.delfines.name,
      }),
  },
  {
    key: 'equipo.plantel',
    label: 'Corregir los datos de un deportista del equipo',
    allow: ['nora', 'ana', 'emilio', 'bruno', 'lucia'],
    run: ({ ids, session }) =>
      rpc(session, 'update_team_player', {
        p_player_id: ids.lucia.id,
        p_first_name: ids.lucia.first_name,
        p_last_name: ids.lucia.last_name,
        p_cap_number: ids.lucia.cap_number,
        p_category: 'Mixto',
        p_nickname: 'Lu',
        p_is_captain: false,
        p_is_vice_captain: true,
      }),
  },
  {
    key: 'jugador.gorro',
    label: 'Asignar el gorro de un deportista',
    allow: ['nora', 'ana', 'emilio', 'nadia'],
    run: ({ ids, session }) =>
      rpc(session, 'set_player_cap', {
        p_player_id: ids.tomas.id,
        p_cap_number: ids.tomas.cap_number,
      }),
  },
  {
    key: 'jugador.apodo',
    label: 'Poner el apodo del torneo',
    allow: ['nora', 'ana', 'emilio', 'lucia'],
    run: ({ ids, session }) =>
      rpc(session, 'set_player_nickname', { p_player_id: ids.lucia.id, p_nickname: 'Lu' }),
  },
  {
    key: 'panel.lectura',
    label: 'Entrar al panel y ver sus torneos',
    allow: SIGNED,
    read: true,
    run: ({ session }) =>
      rest(session, '/rest/v1/my_tournaments?select=slug&limit=1'),
  },
  {
    key: 'plataforma.cuentas',
    label: 'Listar las cuentas de la plataforma',
    allow: ['nora'],
    run: ({ session }) => rpc(session, 'list_platform_accounts', {}),
  },
  {
    key: 'plataforma.despublicar',
    label: 'Despublicar un torneo ajeno',
    allow: ['nora'],
    run: async ({ ids, session }) => {
      const down = await rpc(session, 'unpublish_tournament', {
        target_tournament_id: ids.tournament.id,
      })
      if (!down.ok) return down
      // Se devuelve el torneo a su estado visible: el sondeo no deja el demo despublicado.
      await rpc(session, 'set_tournament_public', { p_id: ids.tournament.id, p_is_public: true })
      return down
    },
  },
  {
    key: 'plataforma.rol',
    label: 'Ver quién es administrador de plataforma',
    allow: ['nora'],
    read: true,
    run: ({ session }) => rest(session, '/rest/v1/platform_admins?select=profile_id&limit=1'),
  },
]

// ---------------------------------------------------------------------------
// Cliente mínimo de REST (sin dependencias): la base es la que decide.
// ---------------------------------------------------------------------------

async function rest(session, path, init = {}) {
  const response = await fetch(`${session.api}${path}`, {
    method: init.method ?? 'GET',
    headers: {
      apikey: session.anonKey,
      authorization: `Bearer ${session.token ?? session.anonKey}`,
      'content-type': 'application/json',
      ...(init.headers ?? {}),
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  })

  const text = await response.text()
  let body = null
  try {
    body = text === '' ? null : JSON.parse(text)
  } catch {
    body = text
  }

  return {
    ok: response.status >= 200 && response.status < 300,
    status: response.status,
    body,
    error: response.ok ? null : (body?.code ?? body?.message ?? `HTTP ${response.status}`),
  }
}

const rpc = (session, name, args) =>
  rest(session, `/rest/v1/rpc/${name}`, { method: 'POST', body: args })

// ---------------------------------------------------------------------------
// Contexto: sesiones e identificadores. Los ids se leen de la propia base para que el script
// siga sirviendo cuando el fixture se regenera con otros uuid.
// ---------------------------------------------------------------------------

async function environment() {
  const env = { ...process.env }
  if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) {
    const file = await readFile(join(ROOT, 'frontend', '.env.local'), 'utf8').catch(() => '')
    for (const line of file.split('\n')) {
      const match = line.match(/^\s*(VITE_SUPABASE_[A-Z_]+)\s*=\s*(.+)\s*$/)
      if (match) env[match[1]] = match[2].trim()
    }
  }
  const api = (env.SUPABASE_URL ?? env.VITE_SUPABASE_URL ?? '').replace(/\/$/, '')
  const anonKey = env.SUPABASE_ANON_KEY ?? env.VITE_SUPABASE_ANON_KEY ?? ''
  if (!api || !anonKey) throw new Error('Falta SUPABASE_URL / SUPABASE_ANON_KEY')
  return { api, anonKey }
}

async function signIn(base, account) {
  if (!account.email) return { ...base, key: account.key, token: null }
  const response = await fetch(`${base.api}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: base.anonKey, 'content-type': 'application/json' },
    body: JSON.stringify({ email: account.email, password: PASSWORD }),
  })
  const body = await response.json().catch(() => null)
  if (!response.ok) {
    throw new Error(`${account.email}: ${body?.error_description ?? body?.msg ?? response.status}`)
  }
  return { ...base, key: account.key, token: body.access_token }
}

async function discover(session) {
  const tournament = (
    await rest(session, '/rest/v1/tournaments?slug=eq.copa-primavera-2027&select=*')
  ).body?.[0]
  if (!tournament) throw new Error('No encontré la Copa Primavera: ¿corriste `pnpm db:demo`?')

  const teams = (
    await rest(session, `/rest/v1/teams?tournament_id=eq.${tournament.id}&select=*`)
  ).body
  const players = (
    await rest(
      session,
      `/rest/v1/players?tournament_id=eq.${tournament.id}&select=*&order=cap_number`,
    )
  ).body
  const matches = (
    await rest(
      session,
      `/rest/v1/matches?tournament_id=eq.${tournament.id}&select=*&order=scheduled_at`,
    )
  ).body

  const delfines = teams.find((team) => team.name === 'Delfines')
  const barracudas = teams.find((team) => team.name === 'Barracudas')
  const lucia = players.find((player) => player.team_id === delfines.id && !player.is_captain)
  const tomas = players.find((player) => player.team_id === barracudas.id && !player.is_captain)

  return {
    tournament,
    delfines,
    lucia,
    tomas,
    scheduledMatch: matches.find((match) => match.clock_state === 'idle' && match.scheduled_at),
    idleMatches: matches.filter((match) => match.clock_state === 'idle'),
  }
}

// ---------------------------------------------------------------------------
// Ejecución
// ---------------------------------------------------------------------------

const base = await environment()
const sessions = {}
for (const account of ACCOUNTS) sessions[account.key] = await signIn(base, account)

const ids = await discover(sessions.ana)
console.log(`Base: ${base.api}`)
console.log(`Torneo: ${ids.tournament.name} · equipos Delfines/Barracudas · sondeos: ${PROBES.length}\n`)

const results = []
for (const probe of PROBES) {
  const row = { probe, cells: {} }
  for (const account of ACCOUNTS) {
    const expected = probe.allow.includes(account.key)
    let outcome
    try {
      const response = await probe.run({ ids, session: sessions[account.key], account })
      const allowed = probe.read
        ? response.ok && Array.isArray(response.body) && response.body.length > 0
        : response.ok
      outcome = {
        allowed,
        detail: allowed ? 'ok' : (response.error ?? `HTTP ${response.status}`),
        expected,
      }
    } catch (error) {
      outcome = { allowed: false, detail: error.message, expected }
    }
    row.cells[account.key] = outcome
  }
  results.push(row)
}

// Tabla: ✔ = hizo lo que debía, ✘ = falló (permitido que no pudo, o prohibido que pudo).
const header = ['sondeo'.padEnd(44), ...ACCOUNTS.map((account) => account.key.padStart(7))]
console.log(header.join(' '))
for (const row of results) {
  const cells = ACCOUNTS.map((account) => {
    const cell = row.cells[account.key]
    const good = cell.allowed === cell.expected
    return `${good ? '✔' : '✘'}${cell.allowed ? 'sí' : 'no'}`.padStart(7)
  })
  console.log([row.probe.key.padEnd(44), ...cells].join(' '))
}

const failures = []
for (const row of results) {
  for (const account of ACCOUNTS) {
    const cell = row.cells[account.key]
    if (cell.allowed !== cell.expected) {
      failures.push(
        `${row.probe.key} · ${account.key}: esperado ${cell.expected ? 'permitido' : 'rechazado'}, ` +
          `real ${cell.allowed ? 'permitido' : `rechazado (${cell.detail})`}`,
      )
    }
  }
}

console.log()
if (failures.length === 0) {
  console.log(`✔ ${results.length * ACCOUNTS.length} comprobaciones: cada rol hace lo suyo y nada más.`)
  console.log('  La mesa arrancó y pausó partidos de verdad: corré `pnpm db:reset && pnpm db:demo` para dejarlo limpio.')
} else {
  console.log(`✘ ${failures.length} desvío(s) de la regla:`)
  for (const failure of failures) console.log(`  · ${failure}`)
  process.exitCode = 1
}
