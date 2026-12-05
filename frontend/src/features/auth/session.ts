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
  /** `profiles.avatar_path`: la **ruta** dentro del bucket `avatars`, nunca una URL. */
  avatarPath: string | null
  /**
   * La cuenta entró con una contraseña provisoria (el número de documento que cargó la
   * organización) y tiene que cambiarla antes de usar el panel.
   */
  mustChangePassword: boolean
}

/** Lo que se lee de `profiles` para el encabezado: nombre visible y foto. */
type ProfileSnapshot = {
  display_name: string | null
  avatar_path: string | null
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

async function readProfile(userId: string): Promise<ProfileSnapshot | null> {
  try {
    const { data } = await getSupabase()
      .from('profiles')
      .select('display_name, avatar_path')
      .eq('id', userId)
      .maybeSingle()

    return data ? { display_name: data.display_name, avatar_path: data.avatar_path } : null
  } catch {
    // Si el perfil no se puede leer, queda lo derivado de la sesión: no es un error de acceso.
    return null
  }
}

/**
 * Aplica lo leído de `profiles` sobre la sesión vigente, si sigue siendo la misma persona.
 * Nombre y foto se emiten juntos: el encabezado cambia con una sola notificación.
 */
function mergeProfile(userId: string, profile: ProfileSnapshot): void {
  const current = snapshot
  if (current.status !== 'authenticated' || current.user.id !== userId) return

  const displayName = profile.display_name?.trim() || current.user.displayName
  const avatarPath = profile.avatar_path

  if (displayName === current.user.displayName && avatarPath === current.user.avatarPath) return

  emit({ status: 'authenticated', user: { ...current.user, displayName, avatarPath } })
}

async function applySession(session: Session | null) {
  if (!session) {
    emit({ status: 'anonymous' })
    return
  }

  // El metadato de Auth viaja con la sesión: es el aviso de contraseña provisoria y se apaga en
  // la misma llamada que cambia la contraseña, así que la pantalla se destraba sin recargar.
  const metadata = (session.user.user_metadata ?? {}) as { must_change_password?: unknown }

  const user: SessionUser = {
    id: session.user.id,
    email: session.user.email ?? null,
    displayName: displayNameFromSession(session),
    avatarPath: null,
    mustChangePassword: metadata.must_change_password === true,
  }
  emit({ status: 'authenticated', user })

  // El perfil vive en `profiles`; el metadato de Auth solo cubre el rato hasta que llega.
  const profile = await readProfile(user.id)
  if (profile) mergeProfile(user.id, profile)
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
 * Vuelve a leer nombre visible y foto para el encabezado después de editarlos en el panel.
 * No toca la sesión: los dos datos del perfil que se ven fuera de `/panel` cambian sin
 * recargar la página ni volver a entrar.
 */
export async function refreshProfile(): Promise<void> {
  const current = snapshot
  if (!isSupabaseConfigured || current.status !== 'authenticated') return

  const profile = await readProfile(current.user.id)
  if (profile) mergeProfile(current.user.id, profile)
}
