/**
 * Buscar dentro de una lista ya cargada: comparar lo que la persona escribe contra el texto de la
 * fila.
 *
 * Se compara **sin mayúsculas y sin acentos** —quien escribe «munoz» encuentra a Muñoz, y «PEREZ»
 * a Pérez—, porque en castellano nadie tipea tildes al buscar. Los espacios de los extremos se
 * ignoran; los del medio, no: «ana mar» no debe encontrar «Ana María» por accidente... salvo que
 * efectivamente esté escrito así, que es lo que la comparación literal resuelve.
 *
 * No hay coincidencias difusas ni puntajes: si el texto no contiene lo escrito, la fila no entra.
 * Una búsqueda que adivina esconde filas sin que nadie sepa por qué.
 */
export function normalizeSearch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

/**
 * ¿Alguno de los textos contiene la búsqueda? Sin búsqueda, todo entra. Un campo nulo se saltea:
 * la fila que no tiene equipo se busca por lo que sí tiene.
 */
export function matchesSearch(
  search: string,
  ...fields: readonly (string | null | undefined)[]
): boolean {
  const term = normalizeSearch(search)
  if (term === '') return true
  return fields.some((field) => field != null && normalizeSearch(field).includes(term))
}
