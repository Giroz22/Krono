import { useEffect, useRef } from 'react'
import { Link, useParams, useSearch } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { CalendarX, TriangleAlert } from 'lucide-react'
import { ActionFeedback } from '@/components/ActionFeedback'
import { LoadingPanel, StatePanel } from '@/components/StatePanel'
import { StatusChip } from '@/components/StatusChip'
import { BackToTournaments } from '@/features/tournaments/BackToTournaments'
import { tournamentBySlugQuery } from '@/features/tournaments/tournamentDetail'
import { categoryLabel, dateRangeLabel, formatLabel, myRoleLabel } from '@/lib/labels'

/**
 * `?created=true` es la confirmación del alta: la pantalla de destino la anuncia en vez de que el
 * formulario grite un mensaje que se desmonta al navegar. Cualquier otro valor se ignora, y el
 * parámetro se puede cerrar recargando sin él.
 *
 * El router lee los valores como JSON: `?created=true` llega como booleano y un `?created=1`
 * escrito a mano llega como número. Las dos formas valen; cualquier otro valor se ignora.
 */
export function parseTournamentDetailSearch(search: Record<string, unknown>): {
  created?: true
} {
  const value = search.created
  return { created: value === true || value === 'true' || value === 1 || value === '1' || undefined }
}

/**
 * Detalle mínimo de un torneo (`/panel/torneos/$slug`).
 *
 * Muestra lo que la vista `my_tournaments` ya trae —nombre, estado, categoría, formato, fechas,
 * sede y el rol de quien mira— y nada más: canchas, equipos y fixture todavía no existen en el
 * producto, así que no se dibujan tarjetas vacías para ellos, solo una frase que lo dice.
 *
 * La fila sale de la vista con `security_invoker`: si el torneo es un borrador ajeno, la
 * consulta no devuelve nada y la pantalla responde "no encontramos ese torneo". No se distingue
 * "no existe" de "no podés verlo", porque esa diferencia revelaría que existe.
 */
export function PanelTournamentPage() {
  const { slug } = useParams({ from: '/panel/torneos/$slug' })
  const { created } = useSearch({ from: '/panel/torneos/$slug' })
  const query = useQuery(tournamentBySlugQuery(slug))
  const headingRef = useRef<HTMLHeadingElement>(null)

  // Al llegar desde el alta, el foco entra en el nombre del torneo recién creado: en una SPA el
  // cambio de pantalla no se anuncia solo, y la persona necesita saber que la acción funcionó.
  useEffect(() => {
    if (!created || !query.data) return
    headingRef.current?.focus()
  }, [created, query.data])

  // La vuelta al apartado se dibuja en todos los estados, también mientras carga o falla: en
  // pantalla angosta el riel está cerrado y una pantalla a medio cargar no puede dejar sin salida.
  const back = <BackToTournaments />

  if (query.isPending) {
    return (
      <div>
        {back}
        <div className="mt-4">
          <LoadingPanel label="Cargando el torneo…" />
        </div>
      </div>
    )
  }

  if (query.isError) {
    return (
      <div>
        {back}
        <div className="mt-4">
          <StatePanel
            icon={TriangleAlert}
            label="Error de conexión"
            title="No pudimos cargar el torneo."
            action={
              <button type="button" className="control" onClick={() => void query.refetch()}>
                Reintentar
              </button>
            }
          >
            La consulta a la base falló. El torneo sigue guardado: esto es un problema de conexión,
            no una pérdida de datos.
          </StatePanel>
        </div>
      </div>
    )
  }

  const tournament = query.data
  if (!tournament) {
    return (
      <div>
        {back}
        <div className="mt-4">
          <StatePanel
            icon={CalendarX}
            label="Torneo no disponible"
            title="No encontramos ese torneo."
            action={
              <Link to="/panel" className="control-quiet">
                Volver a mis torneos
              </Link>
            }
          >
            Puede que se haya borrado o que esta cuenta no tenga acceso. Un torneo en borrador
            solo lo ven su organizador y el staff que lo opera.
          </StatePanel>
        </div>
      </div>
    )
  }

  const visibility =
    tournament.status === 'draft'
      ? 'En borrador: todavía no es visible al público.'
      : tournament.is_public
        ? 'Visible al público.'
        : 'No es visible al público.'

  const facts = [
    { term: 'Categoría', value: categoryLabel(tournament.category) },
    { term: 'Formato', value: formatLabel(tournament.format) },
    { term: 'Fechas', value: dateRangeLabel(tournament.starts_on, tournament.ends_on) },
    { term: 'Sede', value: tournament.venue ?? 'Sin definir' },
    { term: 'Tu rol', value: myRoleLabel(tournament.my_role) },
  ]

  return (
    <div>
      {back}

      {created ? (
        <div className="mt-4">
          <ActionFeedback
            feedback={{ tone: 'success', message: 'Creamos el torneo. Queda en borrador.' }}
          />
        </div>
      ) : null}

      <div className="mt-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <h1
          ref={headingRef}
          tabIndex={-1}
          className="screen-title rise max-w-[38ch] outline-none"
        >
          {tournament.name}
        </h1>
        <StatusChip status={tournament.status} />
      </div>

      <p className="note mt-3">{visibility}</p>

      <hr className="rule mt-8" />

      <dl className="panel mt-6 max-w-3xl divide-y divide-emerald/15 overflow-hidden">
        {facts.map((fact) => (
          <div
            key={fact.term}
            className="grid gap-1 px-5 py-4 sm:grid-cols-[9rem_minmax(0,1fr)] sm:items-baseline sm:gap-6"
          >
            <dt className="label">{fact.term}</dt>
            <dd className="text-sm leading-relaxed break-words text-frost">{fact.value}</dd>
          </div>
        ))}
      </dl>

      <section aria-labelledby="torneo-lo-que-sigue" className="mt-12">
        <h2 id="torneo-lo-que-sigue" className="label">
          Lo que sigue
        </h2>
        <hr className="rule mt-3" />
        <p className="mt-4 max-w-[60ch] text-sm leading-relaxed text-frost-dim">
          Canchas, equipos, fixture y tabla todavía no se cargan desde acá: no están disponibles
          en esta entrega. Cuando lo estén, este torneo va a ser el punto de partida.
        </p>
      </section>
    </div>
  )
}
