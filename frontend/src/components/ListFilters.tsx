import { Search, X } from 'lucide-react'

/**
 * Barra de búsqueda y filtros de una lista: la misma pieza en partidos, equipos y deportistas.
 *
 * Es un renglón de 44 px —el alto de todos los controles— que se envuelve cuando no entra: la
 * búsqueda se queda con el ancho que sobra y los filtros van a la derecha. No tiene botón
 * «Buscar»: la lista se filtra mientras se escribe, que es más rápido y no obliga a confirmar.
 *
 * La barra **no filtra nada**: recibe los valores y avisa los cambios. Quien la usa decide qué
 * campos mira cada filtro y qué hacer con lo que no coincide. Por eso sirve igual para una tabla
 * de partidos, de equipos o de deportistas.
 *
 * Accesibilidad: el campo lleva nombre (`label`) aunque no se vea, el filtro lleva el suyo, y el
 * resumen «3 de 24» se anuncia en una región en vivo mientras se escribe.
 */
export type ListFilterOption = { value: string; label: string }

export type ListFilter = {
  /** Nombre del filtro: «Equipo», «Estado». Se lee, no se dibuja: el valor ya dice qué es. */
  label: string
  value: string
  /** La opción que no filtra: «Todos los equipos». */
  emptyLabel: string
  options: readonly ListFilterOption[]
  onChange: (value: string) => void
}

export function ListFilters({
  search,
  onSearch,
  /** Marcador del campo y nombre accesible: «Buscar deportista». */
  label,
  filters = [],
  results,
  total,
}: {
  search: string
  onSearch: (value: string) => void
  label: string
  filters?: readonly ListFilter[]
  /** Cuántas filas quedaron, de cuántas. Se anuncia cuando cambia. */
  results: number
  total: number
}) {
  return (
    <div className="list-filters">
      <div className="list-filters__search">
        <Search aria-hidden className="icon" size={16} />
        <input
          type="search"
          className="field-input list-filters__input"
          value={search}
          onChange={(event) => onSearch(event.target.value)}
          placeholder={`${label}…`}
          aria-label={label}
        />
        {search ? (
          <button
            type="button"
            className="list-filters__clear"
            aria-label="Limpiar la búsqueda"
            title="Limpiar la búsqueda"
            onClick={() => onSearch('')}
          >
            <X aria-hidden className="icon" size={14} />
          </button>
        ) : null}
      </div>

      {filters.map((filter) => (
        <select
          key={filter.label}
          className="field-input list-filters__select"
          value={filter.value}
          aria-label={filter.label}
          onChange={(event) => filter.onChange(event.target.value)}
        >
          <option value="">{filter.emptyLabel}</option>
          {filter.options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      ))}

      {/* El número no se dibuja: el título de la sección ya cuenta lo que se ve. Acá se anuncia,
          para quien no ve la tabla achicarse. */}
      <span role="status" aria-live="polite" className="sr-only">
        {results} de {total}
      </span>
    </div>
  )
}
