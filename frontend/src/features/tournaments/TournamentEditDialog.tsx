import { useState } from 'react'
import { Dialog } from '@/components/Dialog'
import { TournamentForm, type EditableTournament } from './TournamentForm'
import { TournamentStaff } from './TournamentStaff'
import {
  TournamentFixtureGeneration,
  TournamentFormat,
  TournamentSchedule,
  TournamentStandingsRules,
  TournamentTeamMode,
  TournamentTimes,
  TournamentInvites,
  TournamentRegistrationSettings,
  TournamentBanner,
} from './TournamentSettings'
import type { TournamentDetail } from './tournamentDetail'

type Section = 'data' | 'access' | 'fixture'

const SECTIONS: { id: Section; label: string }[] = [
  { id: 'data', label: 'Datos' },
  // «Accesos» y no «Links»: en la misma sección se ve quién opera el torneo y cómo se suma más gente.
  { id: 'access', label: 'Accesos' },
  { id: 'fixture', label: 'Fixture' },
]

/**
 * Ventana de edición del torneo.
 *
 * Es la misma pantalla del torneo, no una página aparte: se abre sobre el detalle y no se pierde el
 * contexto. Adentro hay **secciones** con su barra arriba —datos, inscripción, links y fixture—,
 * porque mezclar el formulario con la publicación y los enlaces en una sola columna era un muro.
 */
export function TournamentEditDialog({
  tournament,
  onClose,
}: {
  tournament: TournamentDetail
  onClose: () => void
}) {
  const [section, setSection] = useState<Section>('data')

  return (
    <Dialog title="Editar torneo" size="lg" onClose={onClose}>
      <div role="tablist" aria-label="Secciones de la edición" className="dialog-tabs">
        {SECTIONS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            id={`edit-tab-${item.id}`}
            aria-selected={section === item.id}
            aria-controls={`edit-panel-${item.id}`}
            className="dialog-tabs__tab"
            onClick={() => setSection(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div
        role="tabpanel"
        id={`edit-panel-${section}`}
        aria-labelledby={`edit-tab-${section}`}
        className="mt-5"
      >
        {section === 'data' ? (
          <div className="flex flex-col gap-6">
            <TournamentForm
              mode="edit"
              framed={false}
              tournament={tournament as unknown as EditableTournament}
              onCancel={onClose}
              onDone={onClose}
            />
            <hr className="rule" />
            {/* La imagen de cabecera es un dato del torneo: se carga donde se cargan los datos. */}
            <TournamentBanner tournament={tournament} />
            <hr className="rule" />
            {/* Publicación y ventana de inscripción: son datos del torneo, no una sección aparte. */}
            <TournamentRegistrationSettings tournament={tournament} />
          </div>
        ) : null}

        {section === 'access' ? (
          <div className="flex flex-col gap-6">
            {/* Primero quién está, después cómo se suma: el estado y su acción, en ese orden. */}
            <TournamentStaff tournamentId={tournament.id} />
            <hr className="rule" />
            <TournamentInvites tournament={tournament} />
          </div>
        ) : null}
        {section === 'fixture' ? (
          <div className="flex flex-col gap-6">
            {/* El formato arma el cuadro: va primero, porque todo lo de abajo depende de él. */}
            <TournamentFormat tournament={tournament} />
            {/* Los tiempos son el corazón del fixture: definen el hueco de cada partido y por lo
                tanto cuántos entran por día. */}
            <TournamentTimes tournament={tournament} />
            {/* Con los tiempos y las fechas, el calendario decide cuándo se juega cada cruce. */}
            <TournamentSchedule tournament={tournament} />
            {/* Con los cruces programados, cómo se ordena la tabla de cada grupo. */}
            <TournamentStandingsRules tournament={tournament} />
            {/* Regenerar va último: es la opción que descarta el cuadro y sus resultados. */}
            <hr className="rule" />
            <TournamentTeamMode tournament={tournament} />
            <hr className="rule" />
            <TournamentFixtureGeneration tournament={tournament} />
          </div>
        ) : null}
      </div>
    </Dialog>
  )
}
