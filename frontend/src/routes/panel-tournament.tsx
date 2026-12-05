import { useEffect, useRef } from 'react'
import { useState } from 'react'
import { Link, useNavigate, useParams, useSearch } from '@tanstack/react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  CalendarRange,
  CalendarX,
  Eye,
  EyeOff,
  MapPin,
  Network,
  Pencil,
  SlidersHorizontal,
  TriangleAlert,
  Trophy,
  type LucideIcon,
} from 'lucide-react'
import { ActionFeedback, useFeedback } from '@/components/ActionFeedback'
import { ImageUpload } from '@/components/ImageUpload'
import { BannerHeader } from '@/components/BannerHeader'
import { MEDIA_BUCKETS } from '@/lib/media'
import { LoadingPanel, StatePanel } from '@/components/StatePanel'
import { BackToTournaments } from '@/features/tournaments/BackToTournaments'
import { setTournamentBanner } from '@/features/tournaments/media'
import { TournamentStatusLine } from '@/features/tournaments/TournamentStatusLine'
import { tournamentBySlugQuery } from '@/features/tournaments/tournamentDetail'
import { TournamentFixture } from '@/features/tournaments/TournamentFixture'
import { TournamentEditDialog } from '@/features/tournaments/TournamentEditDialog'
import { TournamentMatches } from '@/features/tournaments/TournamentMatches'
import { TournamentPlayers } from '@/features/tournaments/TournamentPlayers'
import { TournamentStandings } from '@/features/tournaments/TournamentStandings'
import { TournamentStats } from '@/features/tournaments/TournamentStats'
import { TournamentSections } from '@/features/tournaments/TournamentSections'
import { type TournamentTab } from '@/features/tournaments/TournamentTabs'
import { TournamentTeams } from '@/features/tournaments/TournamentTeams'
import { categoryLabel, dateRangeLabel, formatLabel } from '@/lib/labels'
import { visibilityHint, visibilityWord } from '@/features/tournaments/status'

/**
 * `?created=true` es la confirmación del alta: la pantalla de destino la anuncia en vez de que el
 * formulario grite un mensaje que se desmonta al navegar. Cualquier otro valor se ignora, y el
 * parámetro se puede cerrar recargando sin él.
 *
 * `?seccion=` es la pestaña abierta del torneo. Vive en la URL y no en el estado del componente
 * porque es el único lugar donde sobrevive a irse y volver: abrir la ficha de un deportista y
 * retroceder tenía que devolver a *Deportistas*, no al principio del torneo.
 *
 * `?estadistica=` es la sub-sección de *Estadísticas* (goleadores, faltas, expulsiones o valla).
 * Es el mismo criterio: la estadística se comparte por enlace y sobrevive al retroceso. Si la
 * pestaña del torneo cambia, la sub-sección se descarta.
 *
 * El router lee los valores como JSON: `?created=true` llega como booleano y un `?created=1`
 * escrito a mano llega como número. Las dos formas valen; cualquier otro valor se ignora.
 */
export function parseTournamentDetailSearch(search: Record<string, unknown>): {
  created?: true
  updated?: true
  seccion?: string
  estadistica?: string
} {
  const flag = (value: unknown) => value === true || value === 'true' || value === 1 || value === '1'
  const text = (value: unknown) =>
    typeof value === 'string' && value.trim() !== '' ? value : undefined
  return {
    created: flag(search.created) || undefined,
    updated: flag(search.updated) || undefined,
    seccion: text(search.seccion),
    estadistica: text(search.estadistica),
  }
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
  const { created, updated, seccion, estadistica } = useSearch({ from: '/panel/torneos/$slug' })
  const navigate = useNavigate({ from: '/panel/torneos/$slug' })
  const query = useQuery(tournamentBySlugQuery(slug))
  const headingRef = useRef<HTMLHeadingElement>(null)
  const queryClient = useQueryClient()
  const imageNotice = useFeedback()
  const [editing, setEditing] = useState(false)

  // Al llegar desde el alta, el foco entra en el nombre del torneo recién creado: en una SPA el
  // cambio de pantalla no se anuncia solo, y la persona necesita saber que la acción funcionó.
  useEffect(() => {
    if (!created && !updated) return
    if (!query.data) return
    headingRef.current?.focus()
  }, [created, updated, query.data])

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
                Volver a torneos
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

  /**
   * El torneo se lee en una línea de datos, no en una ficha de cinco renglones: cada dato es un
   * icono y su valor. Lo que no está definido se dice con la misma pieza (`Sin sede`), sin
   * huecos que parezcan un error de carga.
   */
  // Los datos del torneo, sin el rol: el rol es de quien mira, no del torneo, y su lugar lo ocupa
  // la acción de ajuste cuando corresponde.
  const facts: { icon: LucideIcon; text: string }[] = [
    { icon: Trophy, text: categoryLabel(tournament.category) },
    { icon: Network, text: formatLabel(tournament.format) },
    { icon: CalendarRange, text: dateRangeLabel(tournament.starts_on, tournament.ends_on) },
    { icon: MapPin, text: tournament.venue ?? 'Sin sede' },
  ]

  // Editar es de quien administra: dueño, staff con rol admin o administrador de plataforma (que
  // manda sobre cualquier torneo). La base lo vuelve a decidir.
  const canEdit =
    tournament.my_role === 'owner' ||
    tournament.my_role === 'admin' ||
    tournament.my_role === 'platform_admin'

  // El plantel tiene además el techo del torneo: un torneo terminado no se edita (SCOPE-V1 §10) y
  // la base rechaza el alta, la corrección y la baja con `KR098`.
  const canManageRoster = canEdit && tournament.status !== 'finished'

  // **Visibilidad y estado son dos cosas**: el ojo dice si el torneo se configura público o
  // privado —un borrador puede estar preparado para ser público— y el chip de estado vive con los
  // demás datos. El nombre accesible del icono completa la idea para quien no lo ve.
  const isPublic = tournament.is_public
  const VisibilityIcon = isPublic ? Eye : EyeOff
  const visibilityText = visibilityWord(tournament.status, isPublic)
  const visibilityLabel = visibilityHint(tournament.status, isPublic)

  // El orden de lectura del torneo: primero lo que se juega, después quiénes juegan, cómo rinde
  // cada uno, cómo se cruzan y por último la tabla.
  const tabs: TournamentTab[] = [
    {
      id: 'partidos',
      label: 'Partidos',
      content: (
        <TournamentMatches
          tournamentId={tournament.id}
          slug={tournament.slug}
          custom={tournament.format === 'custom'}
          canManage={canEdit}
        />
      ),
    },
    {
      id: 'equipos',
      label: 'Equipos',
      content: (
        <TournamentTeams
          tournamentId={tournament.id}
          slug={tournament.slug}
          scope="panel"
          canManage={canEdit}
        />
      ),
    },
    {
      id: 'deportistas',
      label: 'Deportistas',
      content: (
        <TournamentPlayers
          tournamentId={tournament.id}
          slug={tournament.slug}
          canManage={canManageRoster}
          canAssignRoles={
            canManageRoster &&
            (tournament.my_role === 'owner' || tournament.my_role === 'platform_admin')
          }
        />
      ),
    },
    {
      id: 'estadisticas',
      label: 'Estadísticas',
      content: (
        <TournamentStats
          tournamentId={tournament.id}
          slug={tournament.slug}
          section={estadistica}
          onSection={(id) =>
            void navigate({
              search: { seccion: 'estadisticas', estadistica: id },
              replace: true,
              resetScroll: false,
            })
          }
        />
      ),
    },
    {
      id: 'fixture',
      label: 'Fixture',
      content: (
        <TournamentFixture
          tournamentId={tournament.id}
          canManage={canEdit}
          format={tournament.format}
        />
      ),
    },
    {
      id: 'posiciones',
      label: 'Posiciones',
      content: (
        <TournamentStandings
          tournamentId={tournament.id}
          order={tournament.standings_order}
          points={tournament}
        />
      ),
    },
  ]
  // La pestaña vive en la URL: es el único lugar donde sobrevive a irse y volver.
  const active = tabs.some((tab) => tab.id === seccion) ? seccion! : tabs[0]!.id
  const tabBaseId = `torneo-tabs-${tournament.id}`

  return (
    <div>
      {/* Con banner, la vuelta va en el borde superior de la foto y el aviso sobre el degradado;
          sin banner, todo ocupa el lugar de siempre. */}
      <BannerHeader
        bucket={MEDIA_BUCKETS.tournamentBanner}
        path={tournament.banner_path}
        top={back}
        topEnd={
          canEdit ? (
            /* Sólo la imagen del torneo: los ajustes tienen su propia entrada en la línea de datos. */
            <ImageUpload
              compact
              icon={Pencil}
              bucket={MEDIA_BUCKETS.tournamentBanner}
              ownerId={tournament.id}
              label="Cambiar la imagen del torneo"
              actionLabel="Imagen"
              onUploaded={async (path) => {
                await setTournamentBanner(tournament.id, path)
                void queryClient.invalidateQueries({ queryKey: ['panel', 'tournament'] })
                void queryClient.invalidateQueries({ queryKey: ['panel', 'my-tournaments'] })
                imageNotice.announce({ tone: 'success', message: 'Imagen actualizada.' })
              }}
              onError={(message) => imageNotice.announce({ tone: 'error', message })}
            />
          ) : null
        }
      >
      {created || updated ? (
        <div className="mt-4">
          <ActionFeedback
            feedback={{
              tone: 'success',
              message: updated ? 'Guardamos los cambios.' : 'Creamos el torneo.',
            }}
          />
        </div>
      ) : null}

      <div className="mt-4 flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <h1
          ref={headingRef}
          tabIndex={-1}
          className="screen-title rise max-w-[38ch] outline-none"
        >
          {tournament.name}
        </h1>
        {/* Visibilidad al lado del nombre: icono y palabra. El estado va con los datos. */}
        <span
          className="rise ms-auto inline-flex items-center gap-2 text-sm text-frost-dim"
          style={{ animationDelay: '90ms' }}
          title={visibilityLabel}
        >
          <VisibilityIcon
            aria-hidden
            className={isPublic ? 'icon text-emerald' : 'icon text-frost-dim'}
            size={16}
          />
          {visibilityText}
        </span>
      </div>

      {/* Línea de datos del torneo y, al final, la puerta de ajuste para quien administra. */}
      <ul className="rise mt-5 flex flex-wrap items-center gap-x-6 gap-y-2">
        {facts.map(({ icon: Icon, text }) => (
          <li key={text} className="flex items-center gap-2 text-sm text-frost-dim">
            <Icon aria-hidden className="icon shrink-0" size={16} />
            {text}
          </li>
        ))}
        <li className="flex items-center gap-2 text-sm text-frost-dim">
          <TournamentStatusLine status={tournament.status} />
        </li>
        {canEdit ? (
          <li>
            {/* Misma pieza que el resto de la línea: icono y texto, sin borde ni caja. */}
            <button
              type="button"
              className="inline-flex items-center gap-2 text-sm text-frost-dim transition-colors hover:text-frost"
              onClick={() => setEditing(true)}
            >
              <SlidersHorizontal aria-hidden className="icon shrink-0" size={16} />
              Ajustar
            </button>
          </li>
        ) : null}
      </ul>

      <div className="mt-3">
        <ActionFeedback feedback={imageNotice.feedback} onDismiss={imageNotice.clear} />
      </div>
      </BannerHeader>

      {/* La barra va debajo de la foto, sobre la página: centrada y sin pisar el degradado. */}
      <TournamentSections
        tabs={tabs}
        active={active}
        // `resetScroll: false`: cambiar de sección no toca el scroll —la vista se queda donde
        // estaba—; sin esto el router sube la página al principio.
        onSelect={(id) =>
          void navigate({ search: { seccion: id }, replace: true, resetScroll: false })
        }
        baseId={tabBaseId}
      />

      {editing ? (
        <TournamentEditDialog tournament={tournament} onClose={() => setEditing(false)} />
      ) : null}

    </div>
  )
}
