# Alcance de la v1

Registro vivo de qué entra en Krono v1 y qué espera. El orquestador es el dueño de este
documento; backend y frontend lo consultan antes de aceptar una tarea.

## En alcance

### 1. Torneo

- Crear un torneo con nombre, fechas, sede y categoría (masculino, femenino, mixto, master).
  **Cualquier persona registrada puede crear un torneo**; no hay habilitación previa de un
  administrador.
- Elegir formato: round robin, eliminación directa, o grupos + playoff.
- Definir canchas y franjas horarias.
- Estados del torneo: `draft` → `published` → `in_progress` → `finished`. Un torneo publicado se
  puede operar; uno en borrador no es visible públicamente.
- El dueño invita staff (anotador, registrador) con permisos acotados al torneo.

### 2. Equipos y planteles

- Equipo con nombre, club, categoría y delegado de contacto.
- Plantel con número de gorro único dentro del equipo, rol (jugador, capitán, vicecapitán) y
  estado (habilitado, suspendido, dado de baja).
- Límites y requisitos de plantel según el reglamento; los valores viven en
  [`rules-cmas.md`](rules-cmas.md), no dispersos en el código.
- **Inscripción por dos vías**: autoservicio del delegado desde la página, o carga manual del
  organizador. El organizador habilita o deshabilita el autoservicio por torneo y aprueba las
  solicitudes que lleguen por esa vía.

### 3. Fixture

- Generación automática del calendario según el formato elegido.
- Asignación de cancha y horario, con detección de solapamientos.
- Cruces de playoff derivados de la posición final de grupos.

### 4. Resultados y tabla

- Carga de resultado por parte de la mesa, con validación de marcador.
- Tabla de posiciones por grupo con puntos, diferencia de goles y criterios de desempate del
  reglamento, aplicados en orden.
- Clasificados al playoff calculados, no cargados a mano.

### 5. Sanciones

- Registro de sanciones por jugador y por equipo, con duración y motivo según la tabla del
  reglamento.
- Escalado por reincidencia.
- Impacto visible en el plantel disponible de un partido.

### 6. Consulta pública

- Fixture, resultados, tabla y sanciones consultables sin cuenta.
- El organizador decide si el torneo es público.

### 7. Idioma

- Español e inglés en toda la interfaz pública y de operación.

### 8. Cuenta y permisos

- Autenticación con **Supabase Auth**. Alcance de permisos por torneo: dueño, staff (anotador,
  registrador), delegado de equipo, público anónimo.
- La autorización se hace cumplir en la base de datos con RLS, no solo en la interfaz: la clave
  pública del cliente es visible para cualquiera.

## Fuera de alcance (explícito)

Estas cosas **no** se implementan en la v1 aunque el pedido las mencione. Se registran como
candidatas a v2 y el orquestador decide si un pedido puntual reabre el alcance.

- Cronometraje y operación en vivo de partidos (reloj, goles en tiempo real, streaming).
- Disciplinas distintas del hockey subacuático.
- Pagos, aranceles de inscripción, facturación.
- Aplicación móvil nativa.
- Estadísticas individuales avanzadas, scouting, video.
- Integraciones con federaciones o sistemas externos de ranking.

## Preguntas abiertas

Estas bloquean decisiones de diseño y de modelo. Ninguna se resuelve por suposición.

1. **Método de autenticación.** Supabase Auth está decidido, pero no el método: email y contraseña,
   magic link, o proveedor social (Google). Impacta el alta de delegados y capitanes, que son
   usuarios ocasionales y no quieren recordar otra contraseña.
2. **Criterios de desempate de la tabla.** El reglamento de juego CMAS no define el orden de la
   tabla; eso vive en el reglamento de competencia. ¿Puntos → diferencia de goles → goles a favor,
   u otro orden? ¿Es configurable por torneo o fijo en la v1?
3. **Multi-sede y multi-categoría simultánea.** ¿Un torneo puede tener varias sedes y categorías
   con tablas independientes?
4. **Exportación.** ¿Hace falta exportar planilla (CSV/PDF) para el club, o alcanza con la
   consulta web?
5. **Visibilidad por defecto.** ¿Un torneo nace público al publicarse, o el organizador tiene que
   habilitarlo explícitamente?
6. **Datos personales de menores.** Las categorías formativas incluyen jugadores menores.
   ¿Qué datos se piden en el plantel y cuáles se evitan?

## Decisiones ya tomadas

- Krono es un producto nuevo, no una extensión de UWHub. La misma idea, empezada de cero.
- Stack: React + Vite + Tailwind sobre GitHub Pages, con Supabase para auth, datos y lógica
  (ver [`ARCHITECTURE.md`](ARCHITECTURE.md)). No hay servidor propio en la v1.
- Cualquier persona registrada puede crear un torneo.
- La inscripción de equipos tiene autoservicio desde la página **y** carga por el organizador.
- La operación de partido en vivo queda para una fase posterior; la v1 gestiona el torneo.
