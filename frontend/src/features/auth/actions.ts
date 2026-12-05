import { getSupabase } from '@/lib/supabase'
import { AUTH_MESSAGES, classifyAuthError } from './authErrors'

/**
 * OAuth con Google.
 *
 * Supabase Auth no devuelve error cuando el proveedor no está habilitado: arma la URL de
 * autorización y el navegador termina en un JSON 400 del servidor de Auth. Para fallar con
 * una frase legible se comprueba la URL antes de salir del sitio, y solo se navega si el
 * proveedor responde. Es la única razón por la que esta pieza usa `window.location`: la
 * URL de OAuth es absoluta por definición.
 */

/** Portada absoluta, respetando el base path con el que se compiló el sitio. */
export function absoluteHomeUrl(): string {
  return new URL(import.meta.env.BASE_URL || '/', window.location.origin).toString()
}

async function isProviderEnabled(authorizeUrl: string): Promise<boolean> {
  try {
    const response = await fetch(authorizeUrl, {
      method: 'GET',
      credentials: 'omit',
      redirect: 'manual',
    })
    // Un 302 hacia Google no se puede leer cross-origin: llega como redirect opaco.
    return response.ok || response.type === 'opaqueredirect'
  } catch {
    // Sin CORS no hay forma de comprobarlo: se deja que Auth decida antes que bloquear
    // una vía que en otros entornos sí funciona.
    return true
  }
}

export type GoogleSignInResult = { error?: string }

export async function startGoogleSignIn(): Promise<GoogleSignInResult> {
  const { data, error } = await getSupabase().auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: absoluteHomeUrl(), skipBrowserRedirect: true },
  })

  if (error) return { error: classifyAuthError(error).message }
  if (!data.url) return { error: AUTH_MESSAGES.providerUnavailable }
  if (!(await isProviderEnabled(data.url))) return { error: AUTH_MESSAGES.providerUnavailable }

  window.location.assign(data.url)
  return {}
}

/** Vuelve a mandar el correo de confirmación de la cuenta. */
export async function resendConfirmationEmail(email: string): Promise<{ error?: string }> {
  const { error } = await getSupabase().auth.resend({
    type: 'signup',
    email,
    options: { emailRedirectTo: absoluteHomeUrl() },
  })

  if (!error) return {}

  const failure = classifyAuthError(error)
  return {
    error: failure.kind === 'rate_limit' ? AUTH_MESSAGES.mailRateLimit : AUTH_MESSAGES.resendUnavailable,
  }
}

/**
 * Cambia la contraseña de la sesión actual y apaga el aviso de contraseña provisoria.
 *
 * Las dos cosas van en **una** llamada: si se hicieran en dos, una cuenta podría quedar con la
 * contraseña nueva y el aviso encendido (o al revés) si la red se corta en el medio. La política de
 * longitud la decide Supabase Auth; el formulario pide lo mismo de este lado para no viajar.
 */
export async function changePassword(password: string): Promise<{ error?: string }> {
  const { error } = await getSupabase().auth.updateUser({
    password,
    data: { must_change_password: false },
  })

  if (!error) return {}
  return { error: classifyAuthError(error).message }
}
