import { getSupabase } from '@/lib/supabase'
import { AUTH_MESSAGES, classifyAuthError } from './authErrors'

/**
 * Portada absoluta, respetando el base path con el que se compiló el sitio.
 *
 * Es el destino de los enlaces que vuelven por correo (`emailRedirectTo`): tienen que ser
 * absolutos y apuntar a la portada publicada, no a la ruta donde se pidió el alta.
 */
export function absoluteHomeUrl(): string {
  return new URL(import.meta.env.BASE_URL || '/', window.location.origin).toString()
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
