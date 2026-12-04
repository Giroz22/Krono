import { BackButton } from '@/components/BackButton'

/**
 * Vuelta al apartado de torneos desde una pantalla hija (alta o detalle).
 *
 * El riel ya lleva a `Torneos`, pero en pantalla angosta está cerrado y en el detalle hace
 * falta una salida visible: es la flecha del sistema —icono solo, 44 px, nombre accesible—, no un
 * botón de texto que compita con la acción dominante de la pantalla. Vuelve a la página anterior
 * y, sin historial, al listado de torneos.
 *
 * El nombre del archivo y del componente se mantienen: las pantallas del torneo lo importan así.
 */
export function BackToTournaments() {
  return <BackButton fallback={{ to: '/panel' }} />
}
