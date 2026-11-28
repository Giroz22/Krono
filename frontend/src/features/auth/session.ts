import { useSyncExternalStore } from 'react'
import type { Session } from '@supabase/supabase-js'
import { getSupabase, isSupabaseConfigured } from '@/lib/supabase'

/**
 * Estado de sesión de toda la app: una sola suscripción a Supabase Auth y N lectores.
 *
 * El encabezado, las pantallas de acceso y cualquier componente futuro leen de acá.
 * Nunca se registra un `onAuthStateChange` por componente: dos listeners con el mismo
 * evento terminan en dos verdades distintas sobre quién está adentro.
 */

export type SessionUser = {
  id: string
  email: string | null
  /** `profiles.display_name`: es público y es el nombre con el que se ve al organizador. */
  displayName: string | null
}

export type SessionState =
  | { status: 'unconfigured' }
  | { status: 'loading' }
  | { status: 'anonymous' }
  | { status: 'authenticated'; user: SessionUser }

const initialState: SessionState = isSupabaseConfigured
  ? { status: 'loading' }
  : { status: 'unconfigured' }

let snapshot: SessionState = initialState
const listeners = new Set<() => void>()
let started = false

function emit(next: SessionState) {
  snapshot = next
  for (const listener of listeners) listener()
}

function displayNameFromSession(session: Session): string | null {
  const metadata = (session.user.user_metadata ?? {}) as { full_name?: unknown; name?: unknown }
  for (const candidate of [metadata.full_name, metadata.name]) {
    if (typeof candidate === 'string' && candidate.trim() !== '') return candidate.trim()
  }
  const email = session.user.email
  return email ? (email.split('@')[0] ?? null) : null
}

async function applySession(session: Session | null) {
  if (!session) {
    emit({ status: 'anonymous' })
    return
  }

  const user: SessionUser = {
    id: session.user.id,
    email: session.user.email ?? null,
    displayName: displayNameFromSession(session),
  }
  emit({ status: 'authenticated', user })

  // El perfil vive en `profiles`; el nombre del metadato solo cubre el rato hasta que llega.
  try {
    const { data } = await getSupabase()
      .from('profiles')
      .select('display_name')
      .eq('id', user.id)
      .maybeSingle()

    const name = data?.display_name?.trim()
    const current = snapshot
    if (
      name &&
      current.status === 'authenticated' &&
      current.user.id === user.id &&
      current.user.displayName !== name
    ) {
      emit({ status: 'authenticated', user: { ...current.user, displayName: name } })
    }
  } catch {
    // Si el perfil no se puede leer, queda el nombre derivado del email: no es un error de acceso.
  }
}

function start() {
  if (started || !isSupabaseConfigured) return
  started = true

  const supabase = getSupabase()

  // La llamada se difiere: resolver consultas dentro del callback de Auth puede bloquear
  // el lock interno de supabase-js.
  supabase.auth.onAuthStateChange((_event, session) => {
    setTimeout(() => void applySession(session), 0)
  })

  void supabase.auth.getSession().then(({ data }) => {
    if (snapshot.status === 'loading') void applySession(data.session)
  })
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  start()
  return () => {
    listeners.delete(listener)
  }
}

function getSnapshot(): SessionState {
  return snapshot
}

export function useSession(): SessionState {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
}

/** Cierra la sesión en Supabase; el estado se actualiza solo cuando Auth lo confirma. */
export async function signOutCurrentUser(): Promise<void> {
  await getSupabase().auth.signOut()
}

/**
 * Vuelve a leer `profiles.display_name` para el encabezado después de editarlo en el panel.
 * No toca la sesión: solo el nombre visible, que es el único dato del perfil que se muestra
 * fuera de la pantalla de perfil.
 */
export async function refreshProfile(): Promise<void> {
  const current = snapshot
  if (!isSupabaseConfigured || current.status !== 'authenticated') return

  try {
    const { data } = await getSupabase()
      .from('profiles')
      .select('display_name')
      .eq('id', current.user.id)
      .maybeSingle()

    const name = data?.display_name?.trim()
    const latest = snapshot
    if (
      name &&
      latest.status === 'authenticated' &&
      latest.user.id === current.user.id &&
      latest.user.displayName !== name
    ) {
      emit({ status: 'authenticated', user: { ...latest.user, displayName: name } })
    }
  } catch {
    // El nombre del encabezado no es crítico: la próxima recarga lo vuelve a intentar.
  }
}
