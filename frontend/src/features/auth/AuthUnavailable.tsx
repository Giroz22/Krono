import { PlugZap } from 'lucide-react'

/**
 * Estado honesto cuando el build no tiene credenciales de Supabase: no se muestra un
 * formulario que no puede funcionar, se explica qué falta y de quién es la tarea.
 */
export function AuthUnavailable() {
  return (
    <div className="panel px-5 py-6 sm:px-7 sm:py-7">
      <p className="label flex items-center gap-2">
        <PlugZap aria-hidden className="icon" size={14} />
        Configuración
      </p>
      <h2 className="mt-3 font-display text-xl font-semibold leading-tight text-frost">
        Este entorno todavía no está conectado a Supabase.
      </h2>
      <p className="mt-3 text-sm leading-relaxed text-frost-dim">
        Faltan la URL y la clave pública en el build, así que no se pueden crear cuentas ni
        iniciar sesión. Es un paso de despliegue, no un problema de tu conexión.
      </p>
    </div>
  )
}
