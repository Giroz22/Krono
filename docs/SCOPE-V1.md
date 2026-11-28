# Alcance de la v1

Registro vivo de qué entra en Krono v1 y qué espera. El orquestador es el dueño de este
documento; backend y frontend lo consultan antes de aceptar una tarea.

## En alcance

### 1. Torneo

- Crear un torneo con nombre, fechas, sede y categoría (masculino, femenino, mixto, master).
- Elegir formato: round robin, eliminación directa, o grupos + playoff.
- Definir canchas y franjas horarias.
- Estados del torneo: `draft` → `published` → `in_progress` → `finished`. Un torneo publicado se
  puede operar; uno en borrador no es visible públicamente.

### 2. Equipos y planteles

- Equipo con nombre, club, categoría y delegado de contacto.
- Plantel con número de gorro único dentro del equipo, rol (jugador, capitán, vicecapitán) y
  estado (habilitado, suspendido, dado de baja).
- Límites y requisitos de plantel según el reglamento; los valores viven en
  [`rules-cmas.md`](rules-cmas.md), no dispersos en el código.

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

1. **Relación con la operación en vivo.** ¿Krono cubre solo la gestión del torneo y deja el
   partido en vivo para otra herramienta, o la v1 debe incluir la operación de mesa?
2. **Quién puede crear un torneo.** ¿Cualquier usuario registrado, o solo organizadores
   habilitados por un administrador?
3. **Autenticación.** Email y contraseña, magic link, o proveedor externo. Impacta el alta de
   delegados y capitanes.
4. **Autoservicio de inscripción.** ¿El delegado carga su plantel solo, o todo pasa por el
   organizador? Define cuánta superficie de permisos necesita la v1.
5. **Multi-sede y multi-categoría simultánea.** ¿Un torneo puede tener varias sedes y categorías
   con tablas independientes?
6. **Exportación.** ¿Hace falta exportar planilla (CSV/PDF) para el club, o alcanza con la
   consulta web?
