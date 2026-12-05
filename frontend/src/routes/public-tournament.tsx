import { Link, useNavigate, useParams, useSearch } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import {
  CalendarDays,
  CalendarRange,
  ChevronLeft,
  LayoutGrid,
  MapPin,
  Network,
  SlidersHorizontal,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react'
import { AppShell } from '@/components/AppShell'
import { BannerHeader } from '@/components/BannerHeader'
import { LoadingPanel, StatePanel } from '@/components/StatePanel'
import { useSession } from '@/features/auth/session'
import { PublicLiveNow } from '@/features/tournaments/PublicLiveNow'
import { PublicTournamentsMenu } from '@/features/tournaments/PublicTournamentsMenu'
import { TournamentFixture } from '@/features/tournaments/TournamentFixture'
import { TournamentMatches } from '@/features/tournaments/TournamentMatches'
import { TournamentPlayers } from '@/features/tournaments/TournamentPlayers'
import { TournamentStandings } from '@/features/tournaments/TournamentStandings'
import { TournamentStats } from '@/features/tournaments/TournamentStats'
import { TournamentSections } from '@/features/tournaments/TournamentSections'
import { TournamentStatusLine } from '@/features/tournaments/TournamentStatusLine'
import { type TournamentTab } from '@/features/tournaments/TournamentTabs'
import { TournamentTeams } from '@/features/tournaments/TournamentTeams'
import {
  activeCourtNames,
  tournamentCourtsQuery,
  tournamentDaysQuery,
} from '@/features/tournaments/schedule'
import {
  publicTournamentBySlugQuery,
  type PublicTournament,
} from '@/features/tournaments/publicTournament'
import { tournamentBySlugQuery } from '@/features/tournaments/tournamentDetail'
import { MEDIA_BUCKETS } from '@/lib/media'
import { isSupabaseConfigured } from '@/lib/supabase'
import {
  categoryLabel,
  dateRangeLabel,
  formatLabel,
  scheduleDayLabel,
  wallClockDate,
} from '@/lib/labels'

/**
 * Ficha pública del torneo: lo que ve alguien que abre el link sin cuenta.
 *
 * Muestra **todo lo que la mesa ve** —datos, equipos, fixture, partidos, planteles, posiciones y
 * estadísticas— sin controles de operación: operar el torneo vive en el panel, detrás de la sesión.
 * Para quien administra el torneo (dueño, staff admin o administrador de plataforma), la cabecera
 * ofrece el enlace *Ajustar* al panel: la ficha pública también es una puerta de entrada. Las
 * piezas son las mismas del panel, montadas en modo lectura (`canManage={false}`), así que una
 * pantalla no dice una cosa y la otra dice otra.
 *
 * Arriba de las pestañas va lo que está pasando: si hay un partido corriendo, la franja *En vivo*
 * lleva el marcador y el reloj antes de que nadie elija nada. La pestaña inicial es *Partidos*
 * —es lo que se viene a ver— y el resto está a un clic.
 *
 * Los planteles son información del torneo por decisión de la RLS: nombre, gorro y capitanías,
 * nunca datos de contacto. Si el torneo no es público, esta pantalla dice que no lo encontró.
 */
export function PublicTournamentPage() {
  const { slug } = useParams({ from: '/torneos/$slug' })
  const { seccion, estadistica } = useSearch({ from: '/torneos/$slug' })
  const navigate = useNavigate({ from: '/torneos/$slug' })
  const tournament = useQuery(publicTournamentBySlugQuery(slug))

  // La ficha pública no inventa permisos: `my_tournaments` (detrás de la sesión) dice si esta
  // persona administra el torneo, con el mismo `my_role` que usa el panel.
  const session = useSession()
  const mine = useQuery({
    ...tournamentBySlugQuery(slug),
    enabled: session.status === 'authenticated',
  })
  const canManage =
    mine.data?.my_role === 'owner' ||
    mine.data?.my_role === 'admin' ||
    mine.data?.my_role === 'platform_admin'

  const back = (
    <Link to="/" className="link-quiet inline-flex items-center gap-1.5 text-sm">
      <ChevronLeft aria-hidden className="icon" size={14} />
      Volver al inicio
    </Link>
  )

  /**
   * `showBack` falso deja que la ficha dibuje la vuelta dentro de su cabecera: con banner, la foto
   * arranca en el borde de arriba y el enlace queda debajo, sobre la página.
   */
  const shell = (children: React.ReactNode, showBack = true) => (
    <AppShell headerNav={<PublicTournamentsMenu />}>
      <main className="mx-auto w-full max-w-5xl px-5 py-10 sm:px-8">
        {showBack ? back : null}
        <div className={showBack ? 'mt-4' : undefined}>{children}</div>
      </main>
    </AppShell>
  )

  if (!isSupabaseConfigured) {
    return shell(
      <StatePanel
        icon={TriangleAlert}
        label="Configuración"
        title="Este sitio todavía no está conectado a su base de datos."
      />,
    )
  }

  if (tournament.isPending) {
    return shell(<LoadingPanel label="Cargando el torneo…" />)
  }

  if (tournament.isError) {
    return shell(
      <StatePanel
        icon={TriangleAlert}
        label="Error"
        title="No pudimos cargar el torneo."
        action={
          <button type="button" className="control" onClick={() => void tournament.refetch()}>
            Reintentar
          </button>
        }
      />,
    )
  }

  if (!tournament.data) {
    return shell(
      <StatePanel
        icon={MapPin}
        label="Sin resultados"
        title="No encontramos ese torneo."
        action={
          <Link to="/" className="control">
            Ver los torneos publicados
          </Link>
        }
      />,
    )
  }

  const data = tournament.data

  // El mismo orden que el panel: lo que se juega, quiénes juegan, cómo rinden, cómo se cruzan y
  // la tabla. Una sola regla para las dos caras del torneo.
  const tabs: TournamentTab[] = [
    {
      id: 'partidos',
      label: 'Partidos',
      content: (
        <TournamentMatches
          tournamentId={data.id}
          slug={slug}
          scope="public"
          custom={data.format === 'custom'}
        />
      ),
    },
    {
      id: 'equipos',
      label: 'Equipos',
      content: (
        <TournamentTeams tournamentId={data.id} slug={slug} scope="public" canManage={false} />
      ),
    },
    {
      id: 'deportistas',
      label: 'Deportistas',
      content: (
      <TournamentPlayers
        tournamentId={data.id}
        slug={slug}
        canManage={false}
        canAssignRoles={false}
      />
    ),
    },
    {
      id: 'estadisticas',
      label: 'Estadísticas',
      content: (
        <TournamentStats
          tournamentId={data.id}
          slug={slug}
          scope="public"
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
      content: <TournamentFixture tournamentId={data.id} canManage={false} format={data.format} />,
    },
    {
      id: 'posiciones',
      label: 'Posiciones',
      content: (
        <TournamentStandings tournamentId={data.id} order={data.standings_order} points={data} />
      ),
    },
  ]
  const active = tabs.some((tab) => tab.id === seccion) ? seccion! : tabs[0]!.id
  const tabBaseId = `torneo-tabs-${data.id}`

  return shell(
    <>
      <PublicTournamentHeader
        tournament={data}
        back={back}
        manageTo={canManage ? slug : null}
      />
      <PublicLiveNow tournamentId={data.id} slug={slug} />

      {/* La barra va debajo de la foto, sobre la página: centrada y sin pisar el degradado. */}
      <TournamentSections
        tabs={tabs}
        active={active}
        // Igual que en el panel: la pestaña vive en la URL, así el link se puede compartir
        // abierto en la sección que importa.
        // `resetScroll: false`: cambiar de sección no toca el scroll —la vista se queda donde
        // estaba—; sin esto el router sube la página al principio.
        onSelect={(id) =>
          void navigate({ search: { seccion: id }, replace: true, resetScroll: false })
        }
        baseId={tabBaseId}
      />
    </>,
    false,
  )
}

function PublicTournamentHeader({
  tournament,
  back,
  manageTo,
}: {
  tournament: PublicTournament
  back: React.ReactNode
  manageTo: string | null
}) {
  return (
    <header>
      {/* Con banner, la foto abre la pantalla y la vuelta queda debajo; sin banner, la vuelta
          arriba (DESIGN.md § Cabecera con banner). */}
      <BannerHeader
        bucket={MEDIA_BUCKETS.tournamentBanner}
        path={tournament.banner_path}
        top={back}
      >
        <p className="label text-emerald">{categoryLabel(tournament.category)}</p>
        <h1 className="screen-title rise mt-1">{tournament.name}</h1>
        <ul className="rise mt-4 flex flex-wrap items-center gap-x-6 gap-y-2" style={{ animationDelay: '90ms' }}>
          <Fact icon={CalendarRange} text={dateRangeLabel(tournament.starts_on, tournament.ends_on)} />
          <Fact icon={Network} text={formatLabel(tournament.format)} />
          {tournament.venue ? <Fact icon={MapPin} text={tournament.venue} /> : null}
          <ScheduleFacts tournamentId={tournament.id} />
          {/* El estado con los datos del torneo: icono y texto, sin chip. */}
          <li className="flex items-center gap-2 text-sm text-frost-dim">
            <TournamentStatusLine status={tournament.status} />
          </li>
          {manageTo ? (
            <li>
              {/* Solo para quien administra: la ficha pública también lleva al panel. */}
              <Link
                to="/panel/torneos/$slug"
                params={{ slug: manageTo }}
                className="inline-flex items-center gap-2 text-sm text-frost-dim transition-colors hover:text-frost"
              >
                <SlidersHorizontal aria-hidden className="icon" size={16} />
                Ajustar
              </Link>
            </li>
          ) : null}
        </ul>
      </BannerHeader>
    </header>
  )
}

function Fact({ icon: Icon, text }: { icon: LucideIcon; text: string }) {
  return (
    <li className="flex items-center gap-2 text-sm text-frost-dim">
      <Icon aria-hidden className="icon shrink-0" size={16} />
      {text}
    </li>
  )
}

/**
 * Canchas y días de juego: la información que explica por qué el fixture está donde está.
 *
 * Se consultan aparte porque son tablas propias y un torneo puede no haberlas cargado todavía. Sin
 * filas no se dibuja nada: dos renglones vacíos es peor que no decir nada.
 */
function ScheduleFacts({ tournamentId }: { tournamentId: string }) {
  const courts = useQuery(tournamentCourtsQuery(tournamentId))
  const days = useQuery(tournamentDaysQuery(tournamentId))

  const courtNames = activeCourtNames(courts.data ?? [])
  const daysLabel = (days.data ?? [])
    .filter((day) => wallClockDate(day.day) !== null)
    .map((day) => scheduleDayLabel(day.day))
    .join(' · ')

  return (
    <>
      {courtNames.length > 0 ? (
        <Fact
          icon={LayoutGrid}
          text={`${courtNames.length === 1 ? 'Cancha' : 'Canchas'}: ${courtNames.join(' · ')}`}
        />
      ) : null}
      {daysLabel ? <Fact icon={CalendarDays} text={`Días: ${daysLabel}`} /> : null}
    </>
  )
}
