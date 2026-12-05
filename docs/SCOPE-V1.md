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
- **Estado y visibilidad son dos ejes distintos.**

  El **estado** recorre el ciclo de vida y no es una etiqueta que se elija: la base valida la tabla
  de transiciones y rechaza cualquier otro paso (`KR016`).

  | Estado | Qué significa |
  | --- | --- |
  | `draft` | En preparación. No anunciado: solo lo ven el organizador, el staff y quienes participan. |
  | `published` | Anunciado. La visibilidad elegida ya es efectiva; la inscripción tiene su propia ventana. |
  | `in_progress` | Se está jugando. El primer partido de un torneo publicado lo pone solo. |
  | `finished` | Terminado. No se edita; se puede reabrir a `in_progress` para corregir. |
  | `cancelled` | Cancelado. No se edita; se puede reactivar en `draft`. |

  | Desde | Hacia |
  | --- | --- |
  | `draft` | `published`, `cancelled` |
  | `published` | `draft` (solo sin partidos jugados), `in_progress`, `cancelled` |
  | `in_progress` | `finished`, `cancelled` |
  | `finished` | `in_progress` |
  | `cancelled` | `draft` |

  Retirar a borrador un torneo con partidos jugados se rechaza (`KR017`): escondería resultados.
  Repetir el estado actual es un no-op.

  La **visibilidad** decide quién lo ve y se configura aparte: **público** lo ve cualquiera,
  incluso sin cuenta; **privado** lo ven solo el organizador, el staff y las personas invitadas
  que aceptaron (jugadoras y delegadas), con el torneo completo: fixture, equipos y planteles. Una
  invitación pendiente se ve en la bandeja, no en el torneo. La visibilidad se vuelve efectiva
  cuando el torneo deja de ser borrador; en la pantalla, un borrador dice *"Será público"* o
  *"Será privado"*.
- El dueño invita staff (anotador, registrador) con permisos acotados al torneo.
- **Los roles de una persona en el torneo son acumulables** (decisión del usuario, 5/12):
  jugador, capitán, vicecapitán, administración, anotador y registrador. Todo el mundo empieza
  como **jugador**, el mínimo privilegio; el organizador (o la administración de plataforma) suma
  y quita roles desde *Editar deportista* en la pestaña *Deportistas*. Cada rol abre solo lo suyo:
  administración administra el torneo, anotador programa y opera la mesa, registrador inscribe, y
  el jugador ve su información. Una persona puede ser capitana y anotadora a la vez; los roles de
  staff exigen cuenta vinculada (KR101) y siempre queda al menos un rol (KR102). Quien deja de ser
  jugador deja el equipo y el gorro: un staff puro no participa del torneo (KR103).

### 2. Equipos y planteles

- Equipo con nombre y delegado de contacto. (El club se retiró del alcance: no se usa.)
- **El deportista se registra en el torneo antes de que existan los equipos**: nombre y categoría.
  El equipo y el gorro se asignan cuando se arman los equipos, a partir de esa lista; sin equipo no
  hay gorro ni capitanía. La categoría es **obligatoria en el plantel del torneo** (Sub 19/24,
  Elite, Hockey Adultos, Ascenso adultos…): es una división del torneo, no una regla CMAS.
- Plantel con número de gorro **opcional pero único** dentro del equipo cuando existe —el equipo se
  arma antes de saber los números—, rol (jugador, capitán, vicecapitán) y estado (habilitado,
  suspendido, dado de baja).
- Límites y requisitos de plantel según el reglamento; los valores viven en
  [`rules-cmas.md`](rules-cmas.md), no dispersos en el código.
- **Inscripción por dos vías**: autoservicio del delegado desde la página, o carga manual del
  organizador. El organizador habilita o deshabilita el autoservicio por torneo y aprueba las
  solicitudes que lleguen por esa vía.

### 3. Fixture

- Generación automática del calendario según el formato elegido.
- Asignación de cancha y horario, con detección de solapamientos.
- Cruces de playoff derivados de la posición final de grupos.
- **Quién programa** (decisión del usuario, 5/12): el dueño del torneo, el staff con rol `admin`,
  el staff con rol `anotador` y el administrador de plataforma. Un capitán, un vicecapitán, un
  delegado de equipo o cualquier jugador **no** mueven la fecha, la hora ni la cancha de un
  partido. Mover el partido es lo único del fixture que el `anotador` comparte con quien administra
  el torneo: el resto de la grilla, los cruces y el alta de partidos piden `admin`.
- **Cada partido tiene un lado blanco y un lado negro** (pedido del usuario, 5/12): son los gorros
  que viste cada equipo, no una propiedad del equipo. El color pertenece al cruce (`matches.white_side`,
  `home` o `away`), así que un mismo equipo puede jugar de blanco un partido y de negro el
  siguiente. `home`/`away` siguen siendo los lados del marcador y del orden de lectura; el color es
  un atributo aparte. Lo muestra el fixture, el cronograma y el tablero del partido.
  - **El generador reparte los colores**: recorre los cruces en orden estable y le da blanco al
    equipo que menos veces vistió de blanco hasta ese momento (empate: `home`), para que nadie
    juegue siempre del mismo color. Un lado todavía sin resolver queda blanco en `home`.
  - **El organizador lo corrige** antes de que el partido arranque o después de que termine, desde
    el fixture o el cronograma (`set_match_white_side`). Mover un equipo de casilla no mueve el
    color: el color es de la casilla, y si el intercambio dejó un color incómodo se cambia a mano.
    Un cruce personalizado nace con `home` de blanco salvo que se elija lo contrario al armarlo.
  - **Se corrige antes de jugar o después de terminar**: mientras el partido está en juego
    (`running`/`paused`) el color es el que se está usando en la cancha y cambiarlo se rechaza
    (`KR051`); en `idle` se arma y en `finished` se corrige, igual que las jugadas que faltaron.

### 4.0 Operación en vivo del partido (**reabierto por decisión del usuario**)

Estaba fuera de alcance y se reabre para la v2. El partido se opera desde la mesa mientras se
juega:

- **Reloj autoritativo en la base**: el tiempo transcurrido se calcula con `running_since` +
  `elapsed_ms`; el cliente muestra, nunca decide. Si la persona que opera se cae, el reloj sigue.
- **Control por período**: iniciar, pausar y reanudar. El fin de período, el entretiempo, el
  período siguiente y el final del partido **no dependen de un botón ni de una pantalla abierta**:
  cumplido el tiempo reglamentario (dos períodos, regla 14.2) el reloj se detiene y el partido
  termina, con la duración sellada en ese instante. Pausar sigue siendo decisión del árbitro
  (15.3.3): un partido pausado no avanza solo.
- **La mesa puede terminar el partido antes del tiempo** (pedido del usuario, 5/12): una vez
  iniciado —corriendo o pausado— el partido se cierra desde la mesa sin esperar los dos períodos,
  porque hay cortes que el reloj no puede adivinar (lluvia, abandono, decisión del árbitro). El
  cierre no inventa un resultado: liquida el reloj con lo jugado y **sella el marcador con los goles
  no anulados**, igual que el cierre automático, así que la tabla y el cuadro lo toman como
  cualquier partido terminado. Se confirma en dos pasos en la misma fila porque desde la interfaz
  no se reabre; el estado `idle` no ofrece el control (no hay nada que cerrar).
- **Eventos durante el juego**: gol, penal (con su duración según 17.3) y expulsión, con jugador y
  equipo, sellados con el tiempo de partido del momento.
- **Nada se edita en silencio**: los eventos son de solo agregado; corregir es **anular** con
  motivo, y la anulación queda visible con quién y cuándo. Un evento anulado no cuenta para el
  marcador ni para la tabla.
- **Un partido terminado se puede completar** (pedido del usuario, 5/12): la mesa agrega desde su
  página los goles, faltas y expulsiones que faltaron registrar, aunque el reloj ya esté cerrado.
  Cada jugada declara el **período y el minuto** en que pasó —no se sella con la hora del cierre— y
  el servidor la acota al tiempo jugado (`elapsed_ms`): un partido cortado a los 10 minutos no
  admite una jugada a los 25. El marcador sellado y la tabla se recalculan; el reloj no se reabre y
  el cuadro automático no se repinta solo. Sigue rigiendo la misma regla: lo agregado por error se
  anula con motivo, no se edita.
- **Quién opera**: staff del torneo con rol `anotador` o `administrador`; el resto mira. La
  consulta pública del partido en vivo se suma con la consulta pública (§6).
- **Un reloj por cancha, no uno por torneo** (pedido del usuario, 5/12): la mesa lleva en paralelo
  los partidos que hagan falta, uno por cancha; dos relojes corriendo en la misma cancha son un
  error de operación (`KR071`) y ese partido tiene que terminar antes de arrancar el siguiente. Un
  partido sin cancha asignada comparte el lugar «sin cancha» con los demás, así que tampoco corre
  junto a otro sin cancha. Un torneo sin canchas declaradas se comporta como antes: de a un partido.
- **Sincronización**: la lectura en vivo va por Realtime sobre `matches` y `match_events`; el
  cliente no calcula el reloj a partir de su propio reloj de pared.
- **La mesa no pierde jugadas cuando se cae el wifi** (pedido del usuario, 4/12): goles, faltas,
  penales y expulsiones se guardan en el navegador y se envían solos al volver la conexión. Cada
  jugada viaja con el `id` que propuso el navegador —reenviar no duplica el gol— y con la **hora de
  partido que la mesa estaba viendo**, acotada a los dos períodos: el reloj del servidor siguió
  corriendo durante el corte y la jugada no puede quedar sellada en el minuto en que volvió la red.
  Mientras tanto la mesa ve el marcador con esas jugadas y una marca de «sin enviar». Los controles
  del reloj —iniciar, pausar, tiempos— **sí piden conexión**: reenviarlos minutos después no
  reconstruye lo que pasó y podría reabrir un partido terminado.
- **El estado del cronograma se deduce del reloj** (pedido del usuario, 4/12): un partido con hora
  está **programado**, pasa a **próximo a iniciar** 15 minutos antes y a **retrasado** 5 minutos
  después de la hora si nadie lo arrancó. No lo cambia nadie a mano ni se guarda en una columna:
  sale de comparar el reloj con la hora del partido, así que cambia solo mientras la pantalla está
  abierta (mismo criterio que el reloj de juego). Iniciar no se bloquea: la mesa puede adelantar un
  partido. El calendario es **hora de pared de la sede** y el torneo declara su huso IANA
  (`tournaments.time_zone`): la base convierte la hora en instante, y dos personas en husos
  distintos ven el mismo estado.



- Carga de resultado por parte de la mesa, con validación de marcador.
- Tabla de posiciones por grupo, con **criterios de desempate configurables por torneo** en orden
  de prioridad. No hay un orden fijo en el código: es configuración del torneo.
- Criterios disponibles en la v1: puntos, diferencia de goles, goles a favor, goles en contra,
  resultado entre los equipos empatados (head-to-head), y sorteo como último recurso. El
  organizador elige y ordena.
- El **puntaje** de la tabla (victoria, empate, derrota) también es configuración del torneo: el
  reglamento CMAS codificado regula el juego, no la clasificación. Por defecto 3–1–0.
- El `sorteo` se declara como criterio pero **el sistema no sortea**: si los criterios no alcanzan,
  el empate queda como empate. Resolverlo es la pregunta abierta 5.
- Clasificados al playoff calculados, no cargados a mano.

### 4.1 Reglas de resultado de un partido

También configurables por torneo y por etapa, porque no todos los torneos definen un empate igual:

| Regla | Qué hace |
| --- | --- |
| `draw_allowed` | El empate es un resultado válido (fase de grupos). |
| `overtime_then_sudden_death` | Alargue de 2 × 5 min y luego muerte súbita, según regla 14.2.4–14.2.5. |
| `golden_goal` | Muerte súbita directa: el primer gol gana, sin límite de tiempo. |
| `draw_then_extra` | Empate válido en la tabla, pero se define un ganador para el cruce. |

La regla se elige por etapa (grupos, cuartos, semifinal, final) y queda persistida con el partido:
un resultado se puede recalcular años después sin adivinar qué regla regía.

Cualquier variante que el reglamento no cubra (por ejemplo, penales australianos o definición por
puntos) no se inventa: se agrega como decisión de producto explícita.

### 5. Sanciones

- Registro de sanciones por jugador y por equipo, con duración y motivo según la tabla del
  reglamento.
- Escalado por reincidencia.
- Impacto visible en el plantel disponible de un partido.

### 6. Consulta pública

- Fixture, resultados, tabla y sanciones consultables sin cuenta.
- El organizador decide si el torneo es público.
- La ficha pública del torneo muestra **todo lo que muestra la mesa, en modo lectura**: datos,
  canchas y días, equipos, fixture, partidos, planteles, posiciones y estadísticas. Un partido en
  curso se sigue en tiempo real (marcador, reloj, período, goles y faltas), con el mismo tablero que
  ve la mesa sin sus controles.
- La navegación del sitio —entre la marca y la cuenta— lista los torneos publicados para elegir
  cuál mirar sin volver a la portada.
- Sin cuenta no hay ninguna acción: operar un partido, editar el torneo o un plantel vive en el
  panel detrás de la sesión, y la RLS es el límite real.

### 7. Idioma

- Español e inglés en toda la interfaz pública y de operación.

### 8. Cuenta y permisos

- Autenticación con **Supabase Auth**, con **email y contraseña** como única vía habilitada.
  **Google OAuth queda pendiente** (decisión del usuario, 5/12): el proveedor no está configurado
  y la opción **no se muestra** en la interfaz, para no ofrecer una puerta que no abre. Cuando se
  habilite, la identidad se une a la misma cuenta por el email verificado.
- Alcance de permisos por torneo: dueño, staff (administración, anotador, registrador),
  delegado de equipo, público anónimo. Una misma persona puede sumar varios roles de participación
  y de staff; la base decide por cada capacidad, no por una etiqueta única.
- La autorización se hace cumplir en la base de datos con RLS, no solo en la interfaz: la clave
  pública del cliente es visible para cualquiera.
- **Contraseña provisoria** (pedido del usuario, 5/12): las cuentas que crea la organización nacen
  con el número de documento como contraseña. Mientras el metadato `must_change_password` esté
  encendido, la sesión cae en `/panel/cambiar-contrasena` antes de cualquier otra pantalla; la misma
  página sirve para cambiarla cuando la persona quiera (Ajustes). El documento y el correo viven en
  `player_identity`, privada: la consulta pública no los expone (§6).

## Fuera de alcance (explícito)

Estas cosas **no** se implementan en la v1 aunque el pedido las mencione. Se registran como
candidatas a v2 y el orquestador decide si un pedido puntual reabre el alcance.

- Disciplinas distintas del hockey subacuático.
- Pagos, aranceles de inscripción, facturación.
- Aplicación móvil nativa.
- Estadísticas individuales avanzadas, scouting, video.
- Integraciones con federaciones o sistemas externos de ranking.

### 9. Paneles

- **Panel del usuario** (`/panel`): al entrar, cada persona ve los torneos que organiza y los que
  opera como staff, con estado y fechas, y accede al alta de un torneo nuevo y a su perfil.
- **Panel de plataforma** (`/admin`): exclusivo del rol de administrador de plataforma. La ruta no
  existe para quien no lo es (`404`), y no aparece en ningún menú.
- Capacidades del administrador de plataforma en la v1:
  - ver todos los torneos, incluidos borradores y privados;
  - despublicar un torneo (`status = draft`), sin borrarlo y sin cambiar la visibilidad que eligió
    el organizador;
  - **eliminar un torneo, con confirmación y auditoría**: se lleva el torneo y todo lo que cuelga
    de él (equipos, plantel, fixture, días, canchas, eventos, staff e invitaciones) y deja en
    `admin_audit_log` la instantánea del torneo borrado —nombre, slug, estado, visibilidad, dueño y
    los conteos de equipos, partidos y jugadores— para que el registro siga siendo legible. La vía
    auditada es `delete_tournament` y exige el rol de plataforma;
  - listar cuentas con nombre visible, email, estado de confirmación y fecha de alta;
  - otorgar y quitar el rol de administrador de plataforma;
  - borrar una cuenta, con la cuenta objetivo y el actor excluidos y con confirmación por email;
  - leer el registro de auditoría de esas acciones;
  - **administrar cualquier torneo como si fuera su dueño** (decisión del 4/12): datos, equipos,
    planteles, fixture, mesa, staff, invitaciones e imágenes entran por la misma puerta que el
    dueño (`app.can_manage_tournament`), y su lista de torneos muestra todos con el rol
    *Administración de plataforma*;
  - **editar el perfil de cualquier cuenta como la propia persona** (decisión del 4/12): nombre
    visible, idioma, foto y banner.
- Lo que el administrador **no** puede: impersonar usuarios (entrar como ellos), leer datos
  personales más allá del email ni cambiar el email o la contraseña de una cuenta. Las acciones
  del **panel de plataforma** quedan en `admin_audit_log`; las ediciones hechas **como dueño** no
  dejan fila propia (la base guarda quién y cuándo en la fila: `updated_at`), y eso es una
  consecuencia aceptada de la decisión del 4/12.
- El primer administrador se siembra por SQL (local y cloud), nunca desde la interfaz.

### 10. Autoservicio del equipo y del deportista

Aprobado por el usuario. El organizador deja de ser el único que carga datos: el equipo y la
persona también, con reglas acotadas y verificadas en la base.

- **Capitán y vicecapitán administran su equipo**, con cuenta vinculada a su fila del plantel:
  nombre del equipo, foto y banner del equipo, y **la información de sus jugadores** —nombre,
  apellido, gorro, categoría, apodo y capitanías—. **No** dan de alta ni de baja jugadores, no los
  mueven de equipo y no cambian su estado: eso sigue siendo de quien administra el torneo, y el
  organizador siempre conserva el control. El techo es el estado del torneo: un torneo `finished`
  ya no se edita.
- **El delegado del equipo** existía en el modelo y no en la pantalla; con esta entrega entra en
  `my_teams` con su propio rol.
- **Un equipo por torneo**: una cuenta no puede figurar en dos equipos del mismo torneo. Lo
  garantiza la base, no la pantalla.
- **Vínculo deportista ↔ cuenta**: el plantel se puede cargar con **invitados** (sin cuenta) o
  con **cuentas registradas**. Para vincular, quien administra el equipo pide el correo, el
  sistema busca la cuenta en la plataforma y la persona **decide en su bandeja** si quiere entrar
  al torneo. Nadie queda vinculado por decisión de otro.
- **El deportista vinculado edita su propia fila**: gorro, foto y **apodo**, en ese torneo.
- **Apodo del torneo**: cada fila del plantel puede declarar un apodo (`players.nickname`, opcional,
  1..30) que no reemplaza el nombre del acta. Lo edita la persona vinculada o quien administra el
  torneo; el capitán y el delegado no. El nombre público de la cuenta sigue siendo
  `profiles.display_name`.
- **La foto del torneo cae a la de la cuenta**: si la fila del plantel no tiene foto propia y está
  vinculada a un perfil, se muestra la foto de perfil (`profiles.avatar_path`). No se copia la ruta:
  se resuelve al leer, así sigue a la persona cuando la cambia.
- **La categoría del perfil es opcional**: el perfil de la persona puede declarar la categoría en
  la que juega. Al aceptar una invitación, si el perfil no la tenía, se completa con la del torneo.
- **Imágenes de identidad**: banner para torneo, equipo, deportista y perfil de usuario; cada
  identidad tiene un **banner por defecto** propio (abstracto, sin texto) cuando la fila no tiene
  uno. La **foto del equipo se puede quitar** y vuelve al marco vacío. El banner es la cabecera de
  la pantalla (ver `DESIGN.md`).
- **Las imágenes se achican en el navegador antes de subir**: lado mayor máximo de 2048 px para un
  banner y 1024 px para una foto, recodificadas en JPEG hasta entrar en el límite del bucket
  (4 MB/2 MB). Un formato que el navegador no puede abrir (HEIC en algunos casos) se explica con
  una salida concreta, no con un error genérico.
- **Página del equipo**: propia pantalla en el panel para quien participa de él, y pública cuando
  el torneo es público. Sin sesión es de solo lectura; con sesión muestra los controles que la
  base permite, también en la ficha pública, para no obligar a adivinar que el equipo se edita
  entrando por el panel.
- **Una sola lista de torneos**: el apartado *Torneos* del panel reúne los que la persona organiza,
  los que opera como staff y **aquellos en los que participa** (delegada, capitana, vice o
  jugadora), con su rol. Ver un equipo y no su torneo era una incoherencia del panel, no una regla.

### 11. Fixture personalizado

Aprobado por el usuario. Además de los tres formatos automáticos (round robin, eliminación
simple, grupos + playoff), el organizador puede elegir **formato personalizado** y armar el
cuadro a mano: nodos con nombre, cruces entre equipos y rondas según lo que decida el torneo.
Un torneo personalizado no valida el cuadro contra un algoritmo: lo dibuja quien lo organiza.

Contrato de implementación (5/12):

- `tournament_format` suma `custom`, ofrecido en el alta y en el editor de formato. En ese
  formato `generate_fixture` no genera: rechaza con `KR043` y el cuadro se arma a mano.
- Un partido personalizado es **un partido real**: fase `custom`, fecha (`round`), número estable
  por torneo (`#47`), nombre opcional, cancha y horario opcionales. Comparte con el resto la mesa,
  el reloj, la programación y la tabla: no es una capa aparte. La tabla de posiciones lo cuenta
  en una sola tabla, sin grupo.
- **Lados sin definir**: cada lado elige un equipo **o** un origen —`Ganador de un partido`,
  `Perdedor de un partido` o `1º/2º/… de un grupo`— y puede quedar en «Por definir». El origen se
  conserva cuando después se resuelve el equipo, así la línea del cuadro no desaparece. Crear una
  semifinal con los dos lados vacíos es válido.
- **El ganador y el perdedor son el mismo origen con desempate** (pedido del usuario, 5/12): el
  tercer puesto de cualquier cuadro sale del perdedor de las dos semifinales y se arma igual que la
  final, con las líneas del mapa. El desempate vive en la base (`home_source_outcome` /
  `away_source_outcome`, `winner` por defecto) y **un perdedor exige partido de origen** (`KR088`):
  un perdedor de la nada, o el de una posición de grupo, no existe.
- **Agrupadores**: el organizador crea grupos con nombre (Grupo A, Copa de plata…) y les asigna
  partidos. El agrupador es un nodo del canva que muestra sus partidos y del que salen las líneas
  hacia los cruces que consumen una posición (`1º Grupo A`).
- **Quién arma**: dueño, staff `admin` y administración de plataforma (`app.can_manage_tournament`),
  por las RPCs `create_custom_match`, `update_custom_match`, `delete_custom_match`,
  `create_custom_group`, `update_custom_group` y `delete_custom_group`. El resto lee el mapa.
- **Las opciones viven en el canva**: agregar partido, agregar grupo, editar el cruce con sus
  orígenes, cancha y horario, y borrarlo. Los nodos y los agrupadores se arrastran; los equipos se
  intercambian entre cruces como en cualquier otro partido.
- **Invariantes en la base**: cuando hay equipo, pertenece al torneo; un equipo no se enfrenta a
  sí mismo ni juega dos partidos a la misma hora; una cancha no se pisa; un equipo y una cancha de
  origen pertenecen al torneo; un cruce no puede salir de sí mismo ni de un ciclo de ganadores; un
  partido con el reloj andando no se edita ni se borra (`KR051`).
- **Un partido jugado se borra, pero solo quien administra** (pedido del usuario, 5/12): los cruces
  de prueba de una cancha quedaban en el mapa para siempre porque el borrado rechazaba cualquier
  partido con marcador. Ahora `delete_custom_match` deja borrar un cruce **terminado** —el reloj
  efectivo lo cerró— con el mismo permiso de siempre (dueño, staff `admin`, administración de
  plataforma, `KR013`), y se lleva sus jugadas. En juego sigue negándose (`KR051`). Un cruce que ya
  alimentó, como ganador, perdedor o posición de su agrupador, a otro que **ya arrancó** no se
  borra (`KR089`): ese resultado quedaría sin origen. Al borrar, los lados que salían de él vuelven
  a «Por definir» y el cuadro se vuelve a resolver con los partidos que quedan, así que el ganador
  de un partido que ya no existe no sobrevive en la llave. **Editar** un cruce jugado sigue
  prohibido: corregir se hace agregando jugadas, no cambiando el cruce.
- **Pasar a personalizado convierte el cuadro** (decisión del usuario, 5/12): los cruces existentes
  se vuelven nodos editables y conservan equipos, fecha, cancha, horario, marcador y reloj; las
  siembras y los derivados sin los dos equipos se descartan si no tienen historia (`KR049` si la
  tienen). Las rondas de grupo se fusionan en una fecha por ronda.
- **Salir del personalizado exige vaciarlo** (`KR048`): no hay motor que reemplace cruces armados a
  mano. Entre formatos automáticos el cambio sigue permitido: el generador reemplaza el cuadro y se
  niega si hay resultados (`KR042`).
- **El cuadro se resuelve solo cuando el resultado existe** (pedido del usuario, 5/12; reemplaza la
  resolución manual de la entrega anterior). Al terminar un partido, la base completa los lados
  vacíos cuyo origen ya se sabe: el ganador o el perdedor del cruce terminado, y la posición de un
  agrupador **cuando terminaron todos sus partidos**. La tabla de cada agrupador se calcula con los
  mismos criterios del torneo que la pantalla.
  Tres reglas que no se rompen: **lo elegido a mano no se sobreescribe** (el sistema completa, no
  corrige), **un empate no se inventa** (sin marcador distinto no hay ganador que propagar y el lado
  queda «Por definir»), y **un puesto que los criterios no separan tampoco se llena** (el sistema no
  sortea). Corregir un lado ya resuelto es vaciarlo desde el canva y pedir la resolución de nuevo.
  La tabla de posiciones de la pantalla sigue siendo la general: la del agrupador se calcula para
  resolver el cuadro, no se muestra aparte.
  - **El cierre lo dice el reloj, no la fila** (defecto de producción, 5/12): un partido que cumplió su
    tiempo puede quedar guardado como `running` si nadie de la mesa lo volvió a tocar. El cuadro lo
    cuenta como terminado igual, porque usa el reloj efectivo como la ficha y la tabla. Al abrir el
    fixture con permiso de administración se materializa ese cierre (`settle_match_clock`) y se vuelve
    a resolver: el mapa no queda con clasificados viejos. Un empate o un puesto que los criterios no
    separan siguen sin inventarse.

## Preguntas abiertas

Estas bloquean decisiones de diseño y de modelo. Ninguna se resuelve por suposición.

1. **Multi-sede y multi-categoría simultánea.** ¿Un torneo puede tener varias sedes y categorías
   con tablas independientes?
2. **Exportación.** ¿Hace falta exportar planilla (CSV/PDF) para el club, o alcanza con la
   consulta web?
4. **Datos personales de menores.** Las categorías formativas incluyen jugadores menores.
   ¿Qué datos se piden en el plantel y cuáles se evitan?
5. **Desempate por sorteo.** Cuando todo lo anterior empata, ¿sortea el sistema (con semilla
   persistida y auditable) o decide el organizador a mano?

## Decisiones ya tomadas

- **La operación en vivo del partido entra en la v2** (reabierta desde «fuera de alcance»): reloj
  autoritativo en la base, eventos de solo agregado con anulación visible, y lectura en vivo por
  Realtime. Ver §4.0. Implica aceptar que el reloj es del servidor y que corregir es anular.

- Krono es un producto nuevo, no una extensión de UWHub. La misma idea, empezada de cero.
- Stack: React + Vite + Tailwind sobre GitHub Pages, con Supabase para auth, datos y lógica
  (ver [`ARCHITECTURE.md`](ARCHITECTURE.md)). No hay servidor propio en la v1.
- Cualquier persona registrada puede crear un torneo.
- La inscripción de equipos tiene autoservicio desde la página **y** carga por el organizador.
- Auth con Supabase: email y contraseña (Google OAuth pendiente, fuera de la v1).
- Los criterios de desempate de la tabla son configurables por torneo, en orden de prioridad.
- Existe un rol de **administrador de plataforma**, separado de los permisos por torneo. Vive en
  `platform_admins` (con quién lo otorgó y cuándo), y todas sus facultades pasan por RLS o RPC
  `security definer`; esconder el panel en el cliente no cuenta como protección.
- Las reglas de resultado de un partido (empate válido, alargue, muerte súbita / gol de oro) se
  configuran por torneo y por etapa.
- **La visibilidad la decide el organizador, no el default, y es independiente del estado.** El
  torneo nace en borrador; el organizador decide cuándo publicarlo y cuándo abrir inscripciones,
  con fecha límite propia. Público lo ve cualquiera; privado, solo el organizador, el staff y las
  personas invitadas que aceptaron. La fecha límite frena a quien llega por el link; el
  organizador sigue cargando equipos y jugadores cuando lo necesite.
- **Un partido terminado se puede completar** (pedido del usuario, 5/12): goles, faltas y
  expulsiones faltantes se agregan con período y minuto, acotados al tiempo jugado; el marcador
  sellado y la tabla se recalculan. No se reabre el reloj ni se edita un evento: se agrega o se
  anula. Ver §4.0.
- **Cada partido declara un lado blanco y un lado negro** (pedido del usuario, 5/12): el color es
  del cruce, no del equipo; el generador lo reparte equilibrado y el organizador lo corrige antes de
  que el partido arranque. Ver §3.
- **Dos vías de inscripción conviven, y el organizador elige cuál rige en su torneo:** puede
  repartir él a los jugadores en equipos, o dejar que una persona registre su equipo y sus
  jugadores. En los dos casos conserva el control para corregir a mano.
- **Dos links de invitación por torneo**, cada uno con su token: uno de *staff* (sumar anotador o
  registrador con permisos acotados) y otro de *inscripción* (equipos, cuando el torneo es
  privado o la inscripción está abierta por link).
- **Quiénes operan el torneo se ven en la misma sección de accesos**: cada miembro del staff con su
  nombre visible y sus roles, arriba de los links. Los roles se administran desde *Deportistas*
  (ventana *Editar deportista*) o con el link de staff; solo el dueño y la administración de
  plataforma reparten roles (KR100) y un torneo terminado no se edita (KR098).
- La operación de partido en vivo queda para una fase posterior; la v1 gestiona el torneo.
