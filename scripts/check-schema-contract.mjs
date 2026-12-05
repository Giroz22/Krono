#!/usr/bin/env node
/**
 * Guardia de esquema: frena el deploy si el Supabase hospedado no tiene lo que el frontend usa.
 *
 * Por qué existe. Publicar el frontend **no aplica migraciones**. El 2/12 el sitio quedó publicado
 * contra una base con una sola migración de 36 y toda lectura falló con `404 PGRST205` («Could not
 * find the table 'public.teams' in the schema cache»). La regla escrita en `AGENTS.md` no impidió
 * el olvido; este paso sí: si falta una tabla, una vista o una RPC, el workflow falla antes de
 * publicar y producción sigue sirviendo la versión que funciona.
 *
 * Cómo decide. El frontend declara lo que necesita —los `.from('…')` y los `.rpc('…')` de su
 * código— y la base contesta su inventario con `public.schema_contract()`. Se comparan los dos
 * conjuntos. No se sondea objeto por objeto: PostgREST filtra el esquema por rol, así que con la
 * clave `anon` una RPC que sólo tiene `execute` para `authenticated` responde `404 PGRST202`,
 * indistinguible de no existir.
 *
 * Uso:
 *   SUPABASE_URL=… SUPABASE_ANON_KEY=… node scripts/check-schema-contract.mjs
 *   pnpm schema:check        # toma las variables de `frontend/.env.local` si están en el entorno
 */

import { readFile, readdir } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const SOURCE = join(ROOT, 'frontend', 'src')

/** `.from('teams')`: tabla o vista leída por el cliente. Sólo identificadores del esquema. */
const RELATION_CALL = /\.from\(\s*'([a-z0-9_]+)'\s*\)/g
/** `.rpc('create_team')`: función llamada por el cliente. */
const RPC_CALL = /\.rpc\(\s*'([a-z0-9_]+)'/g

/**
 * RPCs que el código llama con el nombre en una variable, así que el escaneo no las ve.
 * `liveMatch.ts` las pasa como `control('start_match' | 'pause_match' | 'finish_match', …)`.
 */
const RPC_FROM_VARIABLES = ['start_match', 'pause_match', 'finish_match']

/** Un contrato truncado —o una base recién creada— devuelve casi nada: se detecta por volumen. */
const MIN_CONTRACT_OBJECTS = 10

const ATTEMPTS = 3
const RETRY_MS = 2000

function log(message) {
  process.stdout.write(`${message}\n`)
}

function fail(message) {
  process.stderr.write(`\n✖ ${message}\n`)
  process.exit(1)
}

/** Las variables del workflow ganan; en local se completan desde `frontend/.env.local`. */
async function readConfig() {
  let url = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL
  let key = process.env.SUPABASE_ANON_KEY ?? process.env.VITE_SUPABASE_ANON_KEY

  if (!url || !key) {
    const file = join(ROOT, 'frontend', '.env.local')
    try {
      const env = Object.fromEntries(
        (await readFile(file, 'utf8'))
          .split('\n')
          .map((line) => line.trim())
          .filter((line) => line !== '' && !line.startsWith('#') && line.includes('='))
          .map((line) => {
            const at = line.indexOf('=')
            return [line.slice(0, at).trim(), line.slice(at + 1).trim().replace(/^"|"$/g, '')]
          }),
      )
      url ??= env.VITE_SUPABASE_URL
      key ??= env.VITE_SUPABASE_ANON_KEY
    } catch {
      // Sin archivo local: el error de abajo explica qué falta.
    }
  }

  if (!url || !key) {
    fail(
      'Faltan SUPABASE_URL y SUPABASE_ANON_KEY. En CI son los secretos VITE_SUPABASE_URL y\n' +
        '  VITE_SUPABASE_ANON_KEY; en local, `frontend/.env.local` con `supabase start`.',
    )
  }

  return { url: url.replace(/\/+$/, ''), key }
}

/** Todos los archivos de código del frontend. Los tests quedan afuera: usan dobles, no la base. */
async function sourceFiles(directory) {
  const files = []
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name)
    if (entry.isDirectory()) {
      files.push(...(await sourceFiles(path)))
    } else if (/\.(ts|tsx)$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)) {
      files.push(path)
    }
  }
  return files
}

/** Lo que el frontend espera: relaciones por un lado, funciones por el otro. */
async function expectedObjects() {
  const relations = new Set()
  const functions = new Set(RPC_FROM_VARIABLES)

  for (const file of await sourceFiles(SOURCE)) {
    const code = await readFile(file, 'utf8')
    for (const [, name] of code.matchAll(RELATION_CALL)) relations.add(name)
    for (const [, name] of code.matchAll(RPC_CALL)) functions.add(name)
  }

  return { relations, functions }
}

/** Una sola llamada, con reintentos: un corte de red no puede bloquear un deploy bueno. */
async function fetchContract({ url, key }) {
  let lastError = ''

  for (let attempt = 1; attempt <= ATTEMPTS; attempt += 1) {
    try {
      const response = await fetch(`${url}/rest/v1/rpc/schema_contract`, {
        method: 'POST',
        headers: {
          apikey: key,
          Authorization: `Bearer ${key}`,
          'Content-Type': 'application/json',
        },
        body: '{}',
      })

      if (response.ok) {
        const rows = await response.json()
        if (!Array.isArray(rows)) fail('La base respondió algo que no es un inventario de objetos.')
        return rows
      }

      const body = await response.text()
      if (response.status === 404) {
        fail(
          'La base hospedada no conoce `public.schema_contract()`: está atrasada respecto de las\n' +
            '  migraciones del repositorio. Empujalas antes de publicar:\n\n' +
            '      pnpm db:push\n\n' +
            `  Respuesta: ${response.status} ${body}`,
        )
      }
      if (response.status >= 500) {
        lastError = `${response.status} ${body}`
      } else {
        fail(
          `La base rechazó el inventario con ${response.status}.\n  ${body}\n\n` +
            '  Con 401/403 el problema es la clave: revisá el secreto VITE_SUPABASE_ANON_KEY.',
        )
      }
    } catch (error) {
      lastError = error.message
    }

    if (attempt < ATTEMPTS) {
      log(`  intento ${attempt} falló (${lastError}); reintento en ${RETRY_MS / 1000}s…`)
      await new Promise((done) => setTimeout(done, RETRY_MS))
    }
  }

  fail(`No pudimos leer el inventario de la base: ${lastError}`)
}

async function main() {
  const config = await readConfig()
  log(`Guardia de esquema · ${config.url}`)

  const [{ relations, functions }, contract] = await Promise.all([
    expectedObjects(),
    fetchContract(config),
  ])

  if (contract.length < MIN_CONTRACT_OBJECTS) {
    fail(
      `La base devolvió un inventario de ${contract.length} objetos, demasiado chico para ser real.\n` +
        '  Revisá que `pnpm db:push` haya aplicado las migraciones.',
    )
  }

  const available = new Set(
    contract
      .filter((row) => row.kind === 'table' || row.kind === 'view')
      .map((row) => row.name),
  )
  const callable = new Set(
    contract.filter((row) => row.kind === 'function').map((row) => row.name),
  )

  const missingRelations = [...relations].filter((name) => !available.has(name)).sort()
  const missingFunctions = [...functions].filter((name) => !callable.has(name)).sort()

  log(
    `  el frontend usa ${relations.size} tablas/vistas y ${functions.size} RPCs; ` +
      `la base expone ${available.size} y ${callable.size}`,
  )

  if (missingRelations.length === 0 && missingFunctions.length === 0) {
    log('✔ La base tiene todo lo que el frontend usa.')
    return
  }

  const missing = []
  if (missingRelations.length > 0) {
    missing.push(
      [
        `  Tablas y vistas que faltan (${missingRelations.length}):`,
        ...missingRelations.map((name) => `    · ${name}`),
      ].join('\n'),
    )
  }
  if (missingFunctions.length > 0) {
    missing.push(
      [
        `  RPCs que faltan (${missingFunctions.length}):`,
        ...missingFunctions.map((name) => `    · ${name}`),
      ].join('\n'),
    )
  }

  fail(
    [
      'La base hospedada está atrás del frontend. No se publica.',
      ...missing,
      '  Aplicá las migraciones pendientes y volvé a publicar:',
      '      pnpm db:push',
    ].join('\n\n'),
  )
}

await main()
