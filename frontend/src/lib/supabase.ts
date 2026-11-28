import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Database } from './database.types'

const url = (import.meta.env.VITE_SUPABASE_URL ?? '').trim()
const anonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY ?? '').trim()

/**
 * Un build sin credenciales no es un error de programación: es el estado del deploy
 * cuando todavía no se configuraron los secretos. La interfaz lo muestra como aviso,
 * no como pantalla en blanco.
 */
export const isSupabaseConfigured = url.length > 0 && anonKey.length > 0

let client: SupabaseClient<Database> | null = null

export function getSupabase(): SupabaseClient<Database> {
  if (!isSupabaseConfigured) {
    throw new Error('Supabase no está configurado en este build.')
  }
  client ??= createClient<Database>(url, anonKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  })
  return client
}
