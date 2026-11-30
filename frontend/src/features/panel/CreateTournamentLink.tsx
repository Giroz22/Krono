import { Link } from '@tanstack/react-router'

/**
 * La acción dominante de *Mis torneos*: crear un torneo.
 *
 * Vive en un solo componente porque aparece en dos estados de la misma pantalla —la cabecera
 * cuando ya hay torneos, el vacío cuando no hay ninguno— y nunca en los dos a la vez. Copiar el
 * botón en tres lugares es cómo una pantalla empieza a tener tres acciones principales.
 */
export function CreateTournamentLink() {
  return (
    <Link to="/panel/torneos/nuevo" className="control-primary w-full sm:w-auto">
      Crear torneo
    </Link>
  )
}
