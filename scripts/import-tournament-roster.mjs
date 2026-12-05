#!/usr/bin/env node
/**
 * Importa el listado de deportistas de un torneo: nombre, documento, correo y categoría.
 *
 * Qué hace, en este orden y de forma idempotente:
 *  1. Reconcilia el listado con las filas de `players` del torneo por nombre normalizado.
 *  2. Crea la cuenta de cada persona que todavía no tiene (`auth` admin, correo del listado,
 *     contraseña = número de documento, correo confirmado para no mandar un mensaje).
 *  3. Guarda documento y correo en `player_identity` (tabla privada: no los ve el público).
 *  4. Vincula `players.user_id`, deja la categoría del listado y completa la del perfil.
 *
 * El listado es un TSV con cuatro columnas y sin encabezado:
 *   nombre completo <tab> documento <tab> correo <tab> categoría
 *
 * Uso:
 *   SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… \
 *     node scripts/import-tournament-roster.mjs --tournament copa-galapagos --file /ruta/listado.tsv [--apply]
 *
 * Sin `--apply` no escribe nada: imprime la conciliación (quiénes coinciden, quiénes no, qué
 * conflictos hay) para revisarla antes de tocar producción.
 *
 * Por qué un script y no SQL: crear cuentas es GoTrue (auth admin API), no una tabla; y la
 * reconciliación por nombre necesita normalizar acentos y mayúsculas, que en SQL queda ilegible.
 *
 * Datos personales: el listado **no** vive en el repo. Este archivo no contiene ninguno.
 */

import { readFile } from 'node:fs/promises'

const BASE = process.env.SUPABASE_URL?.replace(/\/$/, '')
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY

if (!BASE || !KEY) {
  console.error('Faltan SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY en el entorno.')
  process.exit(1)
}

const args = process.argv.slice(2)
const apply = args.includes('--apply')
const option = (name, fallback = null) => {
  const index = args.indexOf(name)
  return index === -1 ? fallback : (args[index + 1] ?? fallback)
}

const tournamentSlug = option('--tournament')
const file = option('--file')

if (!tournamentSlug || !file) {
  console.error('Uso: --tournament <slug> --file <listado.tsv> [--apply]')
  process.exit(1)
}

const headers = { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' }

async function api(path, options = {}) {
  const response = await fetch(`${BASE}${path}`, {
    ...options,
    headers: { ...headers, ...(options.headers ?? {}) },
  })
  const text = await response.text()
  const body = text === '' ? null : JSON.parse(text)
  if (!response.ok) {
    const error = new Error(`${options.method ?? 'GET'} ${path} → ${response.status}`)
    error.body = body
    throw error
  }
  return body
}

/** Minúsculas, sin acentos, sin signos y con espacios simples: dos formas de escribir el mismo nombre. */
function normalize(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

/** Respetа el listado; si vino todo en mayúsculas (un dato de carga), lo pasa a título. */
function presentable(name) {
  if (!name || name !== name.toUpperCase()) return name
  return name
    .toLowerCase()
    .split(' ')
    .map((word) => (word === '' ? word : word[0].toUpperCase() + word.slice(1)))
    .join(' ')
}

function readRoster(text) {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== '')
    .map((line, index) => {
      const [name, document, email, category] = line.split('\t').map((part) => part.trim())
      return {
        line: index + 1,
        name: presentable(name),
        document,
        email: (email ?? '').toLowerCase(),
        category,
      }
    })
}

function groupBy(rows, key) {
  const map = new Map()
  for (const row of rows) {
    const value = key(row)
    map.set(value, [...(map.get(value) ?? []), row])
  }
  return map
}

// ---------------------------------------------------------------------------
// Lectura de lo que hay en la base
// ---------------------------------------------------------------------------

const [tournament] = await api(
  `/rest/v1/tournaments?slug=eq.${encodeURIComponent(tournamentSlug)}&select=id,slug,name,status`,
)
if (!tournament) {
  console.error(`No hay torneo con slug «${tournamentSlug}».`)
  process.exit(1)
}

const players = await api(
  `/rest/v1/players?tournament_id=eq.${tournament.id}&select=id,first_name,last_name,category,user_id`,
)
const profiles = await api('/rest/v1/profiles?select=id,display_name,category')
const profileById = new Map(profiles.map((profile) => [profile.id, profile]))

const authUsers = []
for (let page = 1; page < 50; page += 1) {
  const response = await api(`/auth/v1/admin/users?page=${page}&per_page=200`)
  const batch = response.users ?? []
  authUsers.push(...batch)
  if (batch.length < 200) break
}
const userByEmail = new Map(authUsers.map((user) => [String(user.email).toLowerCase(), user]))

// ---------------------------------------------------------------------------
// Conciliación
// ---------------------------------------------------------------------------

const roster = readRoster(await readFile(file, 'utf8'))
const rosterByName = groupBy(roster, (row) => normalize(row.name))
const playersByName = groupBy(players, (player) =>
  normalize(`${player.first_name ?? ''} ${player.last_name ?? ''}`),
)

const report = {
  torneo: `${tournament.name} (${tournament.slug}, ${tournament.status})`,
  listado: roster.length,
  jugadoresEnElTorneo: players.length,
  coinciden: [],
  yaTienenCuenta: [],
  sinJugadorEnElTorneo: [],
  jugadoresSinListado: [],
  conflictos: [],
}

const usedPlayers = new Set()

for (const row of roster) {
  const candidates = playersByName.get(normalize(row.name)) ?? []
  if (candidates.length === 0) {
    report.sinJugadorEnElTorneo.push(row.name)
    continue
  }
  if (candidates.length > 1) {
    report.conflictos.push(`«${row.name}» coincide con ${candidates.length} filas del plantel`)
    continue
  }

  const player = candidates[0]
  usedPlayers.add(player.id)
  const account = userByEmail.get(row.email)
  const status = account ? (account.id === player.user_id ? 'vinculada' : 'cuenta existente') : 'nueva'
  if (account) report.yaTienenCuenta.push(`${row.name} → ${row.email}`)
  report.coinciden.push({ row, player, account, status })
}

for (const player of players) {
  if (usedPlayers.has(player.id)) continue
  const name = `${player.first_name ?? ''} ${player.last_name ?? ''}`.trim()
  report.jugadoresSinListado.push(name)
}

// Correos y documentos repetidos: una cuenta por correo, una persona por documento.
for (const [document, rows] of groupBy(roster, (row) => row.document)) {
  if (rows.length > 1) {
    report.conflictos.push(
      `documento ${document} repetido: ${rows.map((row) => `${row.name} (${row.email})`).join(' / ')}`,
    )
  }
}
for (const [email, rows] of groupBy(roster, (row) => row.email)) {
  if (rows.length > 1) {
    report.conflictos.push(
      `correo ${email} repetido: ${rows.map((row) => `${row.name} (doc ${row.document})`).join(' / ')}`,
    )
  }
}
const duplicateEmails = new Set()
const duplicateDocuments = new Set()
const invalidEmails = new Set()

for (const [document, rows] of groupBy(roster, (row) => row.document)) {
  if (rows.length > 1) duplicateDocuments.add(document)
}
for (const [email, rows] of groupBy(roster, (row) => row.email)) {
  if (rows.length > 1) duplicateEmails.add(email)
}
for (const row of roster) {
  if (!/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(row.email)) {
    invalidEmails.add(row.email)
    report.conflictos.push(`correo con forma inválida: ${row.name} → ${row.email}`)
  }
}

// ---------------------------------------------------------------------------
// Salida
// ---------------------------------------------------------------------------

console.log(JSON.stringify({ ...report, coinciden: report.coinciden.map((item) => ({
  nombre: item.row.name,
  correo: item.row.email,
  documento: item.row.document,
  categoriaListado: item.row.category,
  categoriaActual: item.player.category,
  cuenta: item.status,
  user_id: item.player.user_id,
})) }, null, 2))

const uniqueConflicts = [...new Set(report.conflictos)]
const isBlocked = (row) =>
  duplicateEmails.has(row.email) || invalidEmails.has(row.email) || duplicateDocuments.has(row.document)

if (!apply) {
  console.log(
    `\nSin --apply no se escribió nada. Coinciden ${report.coinciden.length}; ` +
      `sin jugador ${report.sinJugadorEnElTorneo.length}; conflictos ${uniqueConflicts.length}.`,
  )
  process.exit(0)
}

// ---------------------------------------------------------------------------
// Escritura
// ---------------------------------------------------------------------------

const created = []
const skipped = []
const problems = []

for (const item of report.coinciden) {
  const { row, player } = item

  if (isBlocked(row)) {
    skipped.push(`${row.name}: conflicto de datos (correo o documento repetido)`)
    continue
  }

  try {
    let userId = item.account?.id ?? null

    if (!userId) {
      const user = await api('/auth/v1/admin/users', {
        method: 'POST',
        body: JSON.stringify({
          email: row.email,
          password: row.document,
          email_confirm: true,
          user_metadata: { full_name: row.name },
        }),
      }).catch((error) => {
        if (error.body?.msg?.includes('already been registered') || error.body?.code === 'email_exists') {
          return null
        }
        throw error
      })

      if (user) {
        userId = user.id
        created.push(`${row.name} → ${row.email}`)
      } else {
        const existing = userByEmail.get(row.email)
        userId = existing?.id ?? null
      }
    }

    if (!userId) {
      problems.push(`${row.name}: no se pudo crear ni encontrar la cuenta de ${row.email}`)
      continue
    }

    await api('/rest/v1/player_identity?on_conflict=player_id', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify([
        {
          player_id: player.id,
          tournament_id: tournament.id,
          document_id: row.document,
          email: row.email,
        },
      ]),
    })

    await api(`/rest/v1/players?id=eq.${player.id}`, {
      method: 'PATCH',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ user_id: userId, category: row.category, first_name: row.name }),
    })

    const profile = profileById.get(userId)
    if (profile && !profile.category) {
      await api(`/rest/v1/profiles?id=eq.${userId}`, {
        method: 'PATCH',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({ category: row.category }),
      })
    }
  } catch (error) {
    problems.push(`${row.name}: ${error.message} ${error.body ? JSON.stringify(error.body) : ''}`)
  }
}

console.log(
  JSON.stringify(
    {
      cuentasCreadas: created.length,
      vinculadas: report.coinciden.length - skipped.length,
      omitidas: skipped,
      problemas: problems,
    },
    null,
    2,
  ),
)
