/**
 * Categorías (divisiones) en las que compite un deportista.
 *
 * Es **texto controlado**: las ocho divisiones que usa la ciudad, ofrecidas como opciones para que
 * nadie tenga que escribirlas a mano. Viven acá y no en la base porque no son reglas del juego
 * (CMAS no las define) y un torneo nuevo puede necesitar una sin una migración. El plantel las
 * exige al registrar; el perfil de la cuenta las guarda como dato opcional.
 *
 * El orden es el de la edad y la rama: Sub 19, Sub 24, Elite y las dos de adultos.
 */
export const PLAYER_CATEGORIES = [
  'Sub 19 Femenina',
  'Sub 19 Masculina',
  'Sub 24 Femenina',
  'Sub 24 Masculina',
  'Elite Femenina',
  'Elite Masculina',
  'Hockey Adultos',
  'Ascenso adultos',
] as const

export type PlayerCategory = (typeof PLAYER_CATEGORIES)[number]
