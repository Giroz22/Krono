# Reglas CMAS que codifica Krono

Especificación de referencia del dominio de hockey subacuático. **Esta es la fuente de verdad
normativa del proyecto**: si el código y este documento discrepan, el documento gana y el código
es el bug.

Procedencia: derivado del reglamento codificado del proyecto hermano UWHub (misma fuente CMAS
v13.0). Se mantiene como copia propia de Krono; si el reglamento cambia, se actualizan ambos.

- Fuente: *International Rules for Underwater Hockey — Rules of Play*, 13th edition,
  version 13.0, aprobado por BoD 234 el 8 de febrero de 2025.
- Cambiar de edición del reglamento es un cambio de datos y de fixtures de test, no una
  reescritura de lógica.

---

## 1. Principio general

El sistema **muestra, no arbitra**.

| El sistema hace | El sistema no hace |
| --- | --- |
| Registra lo que la mesa decide | Decidir si hubo falta |
| Sugiere la sanción según la tabla 17.7.1 y el historial de reincidencia | Aplicar la sanción sin confirmación |
| Deriva el reloj del servidor | Detener el reloj por su cuenta (regla 15.3.3) |
| Publica lo registrado | Corregir en silencio: toda corrección es una anulación visible |

---

## 2. Composición del equipo

| Regla | Contenido |
| --- | --- |
| 3.1.1 | Plantel del torneo: hasta **12** jugadores por división, designados el día previo al primer partido |
| 3.1.1 | Convocados a un partido: hasta **10**, repartidos en máximo **6** en el agua y **4** relevos |
| 15.2.1.12 | Se pueden sustituir 1, 2, 3 o 4 jugadores a la vez |
| 15.2 | Tres métodos: sustitución desde el borde (deck side), en el agua (in-water) o desde la línea de fondo (end-line). **Uno solo por torneo** |
| 15.2.1.14 | Si el árbitro no identifica al infractor, el **capitán o el vicecapitán** tienen 5 segundos para designarlo; si no lo hacen, el capitán va al banco de penales |

**Modelo:** `players` global con `cap_number` por equipo. `is_captain` e `is_vice_captain`
son marcas del plantel, no cargos de escritorio, porque son convocados.

---

## 3. Tiempo

### 3.1 Partido regular

| Regla | Contenido |
| --- | --- |
| 14.2 | Dos períodos de **15 minutos** |
| 14.2 | Entretiempo de **3 minutos** |
| 14.2.6 | **Un tiempo muerto por equipo y por período**, de **60 segundos**, con aviso audible a los 45 s |
| 14.2.6.3 | No se permite tiempo muerto en el alargue ni en la muerte súbita |
| 15.1.5 | Aviso audible **30 s** antes de cada período |
| 15.1.6 | El juego se reanuda 30 s después de un gol, o antes si el equipo que convirtió está listo |
| 15.3.3 | *"The clock is not stopped unless otherwise indicated by the Chief Referee"* — la detención es **discrecional del árbitro**, no automática |

**Modelo:** el reloj es del servidor y su estado es función del tiempo, no de una secuencia de
botones. El período se cierra solo al cumplirse `period_minutes` y el partido termina al cumplirse
el segundo, con la **duración** sellada en ese instante (tiempo de pared desde el arranque, con
entretiempo y pausas adentro). La detención discrecional del árbitro (15.3.3) se ejerce pausando:
un partido pausado no avanza solo. El alargue y la muerte súbita (14.2.4–14.2.5) todavía no están
implementados: hoy el reloj tiene techo de dos períodos regulares.

### 3.2 Empate y definición

| Regla | Contenido |
| --- | --- |
| 14.2.4 | Si hace falta ganador: **11 minutos** adicionales, con 3 min desde el final del partido |
| 14.2.4.1 | El alargue son **dos períodos de 5 minutos** |
| 14.2.4.2 | Cambio de lado al terminar el primero; intervalo de **1 minuto** |
| 14.2.4.3 | Solo pueden jugar los convocados declarados al inicio del partido |
| 14.2.5 | Si persiste el empate: 1 minuto sin cambio de lado y luego **muerte súbita**, sin límite de tiempo, hasta que entre un gol |

**Modelo:** plantilla de períodos configurable por torneo. Los tipos son `regular`,
`overtime`, `sudden_death` e `intermission`. Muerte súbita = período sin duración, con reloj
ascendente. El alargue se habilita por torneo y por etapa (`result_rule`,
`result_rule_scope`).

---

## 4. Goles

| Regla | Contenido |
| --- | --- |
| 15.4.1 | Gol válido: el puck entra **completo** en el volumen del arco y toca el fondo o la parte trasera, impulsado por un stick |
| 15.4.2 | Volumen: 120 mm desde la línea de fondo, 180 mm de alto, 3 m de largo |

**Modelo:** evento `goal` con jugador, equipo, período y `clock_ms`. La asistencia es opcional.
El marcador es un contador denormalizado que se actualiza en la misma transacción.

---

## 5. Faltas y sanciones

### 5.1 Cursos de acción del árbitro (regla 17.1.1)

**Sobre el jugador:**

| Sanción | Regla | Efecto |
| --- | --- | --- |
| Amonestación | 17.2 | Verbal, sin tiempo |
| Penal de tiempo de **1**, **2** o **5** minutos | 17.3 | El jugador va al banco; el equipo juega con uno menos |
| Expulsión del partido | 17.4 | No puede ser reemplazado; incluye el alargue |

**Sobre el equipo** (independiente o simultánea con la del jugador):

| Sanción | Regla |
| --- | --- |
| Puck igualado | 17.5 |
| Puck de ventaja | 17.6 |
| Penal (*penalty shot*) | 17.8 |
| Gol de penal (*penalty goal*) | 17.9 |

**Consecuencia de diseño:** una falta registra **dos sanciones independientes** —de jugador y
de equipo— y no un único campo `exclusion_seconds`.

### 5.2 Mecánica del reloj de penal (crítico)

| Regla | Contenido |
| --- | --- |
| 17.3.1.1.1 | El tiempo **no empieza** hasta que el jugador está en el banco **y** el juego se reanudó |
| 17.3.1.1.2 | Un jugador cumpliendo penal **no puede ser reemplazado** por un relevo |
| 17.3.1.1.3 | Durante un tiempo muerto o el entretiempo, el penalizado **puede volver al agua** con su equipo |
| 17.3.1.2 | El cronometraje de los penalizados es responsabilidad del **cronometrista** (Timekeeper) |
| 17.3.1.2.1 | Debe esperar la señal de vencimiento antes de reingresar por la línea central |
| 17.3.1.2.3 | Si el penal vence con el juego detenido, el jugador no entra hasta que un equipo toque el puck |
| 17.8.7 | Al señalarse un penal **se detienen todos los relojes**, incluidos los de penalización |

**Modelo:** reloj de penal propio, anclado al tiempo acumulado de juego
(`match_elapsed_at_start_ms`). Restante = `duration_ms − (elapsed_actual − ancla)`. Hereda
automáticamente la pausa del partido, el tiempo muerto, el entretiempo y el penal.

### 5.3 Penal y gol de penal

| Regla | Contenido |
| --- | --- |
| 17.8.1 | Se otorga si una infracción dentro del área de 3 m impide un gol probable. Se detiene el reloj |
| 17.8.2.1.1 | El capitán del equipo ofendido elige **2 atacantes** |
| 17.8.2.2 | El capitán del equipo infractor elige **1 defensor** |
| 17.8.2.3 | Un jugador en el banco de penales o expulsado **no participa** |
| 17.8.4.1 | El atacante debe tomar el puck en **5 segundos** o el penal se considera defendido |
| 17.8.4.3.1 | Si el puck sale del área de penal completo, el penal se considera defendido |
| 17.8.5 | Terminado el penal, el partido se reinicia según 15.1 |
| 17.8.6 | **Un penal otorgado debe jugarse aunque el reloj del partido haya expirado** |
| 17.9 | El gol de penal se otorga por infracción grave que impide un gol casi seguro, y exime de jugar el penal |

**Modelo:** el estado `pending_penalty_shot` bloquea el cierre del período hasta que el penal
se resuelva. El reloj de juego y todos los de penal quedan detenidos mientras dura.

### 5.4 Tabla de infracciones (17.7.1)

Las 24 infracciones con su escalado. `*` = el árbitro puede elegir entre las opciones
indicadas. Es un **dato**, no código: se carga como catálogo semilla y se testea como tabla.

| Código | Infracción | 1.ª accidental | 1.ª deliberada | 2.ª | 3.ª+ |
| --- | --- | --- | --- | --- | --- |
| 16.3.1/16.3.2 | Pararse o impulsarse del área de juego | amonestación | 1 min | 2 min | 2 min |
| 16.3.3 | Retrasar el juego | 1 min + amonestación de equipo | 1 min | 1 min | 1 min |
| 16.3.4 | Más de 6 en el agua / sustitución ilegal | 1 min | 2 o 5 min* | 2 o 5 min* | 2 o 5 min* |
| 16.3.5 | Avanzar el puck ilegalmente | amonestación | amonestación | 1 min / amonestación de equipo | 2 min |
| 16.3.6 | Manipular el puck con la mano | amonestación | 2 o 5 min* | 2 o 5 min* | 2 o 5 min* |
| 16.3.7 | Levantar o llevar el puck | amonestación | 2 min | 2 min | 2 min |
| 16.3.8 | Obstrucción (barging, shepherding, defensa) | amonestación | 1 min | 2 min | 2 min |
| 16.3.9 | Conducta antideportiva | — | 2 o 5 min o expulsión* | 2 o 5 min o expulsión* | 2 o 5 min o expulsión* |
| 16.3.10 | Detener ilegalmente un gol | amonestación + penal o gol de penal | 2 min + penal o gol de penal | 2 o 5 min* + penal o gol de penal | igual |
| 16.3.11 | Cubrir u obstruir el puck | amonestación | amonestación o 1 min* | 2 min | 2 min |
| 16.3.12 | Obtener el puck obstruyendo | amonestación | amonestación o 1 min* | 2 min | 2 min |
| 16.3.13 | Sujetar a un rival | amonestación | 2 min | 2 min | 2 o 5 min* |
| 16.3.14 | Quitarse el equipamiento | amonestación | 5 min | 5 min | expulsión |
| 16.3.15 | Insultos | — | 2 o 5 min* | 5 min o expulsión* | 5 min o expulsión* |
| 16.3.16 | Rechazar la decisión del árbitro | — | 2 o 5 min* | 5 min | 5 min o expulsión |
| 16.3.17 | Agresión | — | expulsión | expulsión | expulsión |
| 16.3.18 | Agarrarse de barreras o arcos | amonestación | 1 min | 1 min | 2 min |
| 16.3.19 | Uso ilegal del brazo libre | amonestación | 1 min | 2 min | 2 o 5 min* |
| 16.3.20 | Sacar el puck del arco a propósito | — | 5 min | 5 min | expulsión |
| 16.3.21 | Juego peligroso (incluye golpes en la cabeza) | amonestación de equipo + 2 min | amonestación de equipo + 5 min | 2 o 5 min* | expulsión |
| 16.3.22 | Salir mal del banco de penales | — | 1 min | 1 min | 1 min |
| 16.3.23 | Infracciones de stick | amonestación | 1 min | 2 min | 2 o 5 min* |
| 16.3.24 | Sacar el puck fuera de la cancha | amonestación de equipo | 1 min | 1 min | 1 min |

Notas del reglamento: un puck desviado que produce un golpe en la cabeza **no** es juego
peligroso (16.3.21). Las infracciones 16.3.17, 16.3.20 y 16.3.21 tienen consecuencias
deportivas adicionales que el Jury del torneo decide por separado (17.4.4).

### 5.5 Reglas específicas que afectan el conteo de reincidencia

| Regla | Contenido |
| --- | --- |
| 16.2.2.1 | Retener el puck en un córner: 1.ª vez amonestación; desde la 2.ª, **1 minuto** al segundo jugador |
| 16.2.3 | Sacar el puck fuera de la cancha a propósito: 1.ª vez amonestación; desde la 2.ª, **1 minuto** |
| 16.1.1–16.1.3 | Regla de la ventaja: el árbitro puede diferir la sanción al próximo detenimiento |

**Modelo:** el campo `recurrence` (`first`, `second`, `third_plus`) se calcula por equipo e
infracción dentro del partido, y el sistema **sugiere** la sanción correspondiente.

---

## 6. Reinicios del juego

| Regla | Contenido |
| --- | --- |
| 17.5 | Puck igualado: el puck se coloca en el punto de la infracción, nunca a menos de 2 m de una banda ni 5 m de una línea de fondo |
| 17.6 | Puck de ventaja: el equipo infractor retrocede 3 m; si no lo hace, el puck avanza 3 m más |
| 17.6.3 | El equipo ofendido debe tomar posesión en 5 segundos o pierde la ventaja |
| 17.10 | Puck fuera de la cancha: puck de ventaja al equipo contrario al último que lo tocó, con posible penal por retraso |
| 17.11 | Salidas en falso: puck de ventaja al equipo contrario |
| 17.12 | Obstrucción: bloquear la línea directa al puck |

Se registran como `team_sanction` del evento de falta. No generan reloj.

---

## 7. Sustituciones

| Regla | Contenido |
| --- | --- |
| 15.2.1.13 | Sustitución ilegal: 1 o 2 minutos; el equipo juega sin la cantidad de jugadores infractores |
| 15.2.1.9 | Tirarse de cabeza prohibido si hay jugadores o árbitros a menos de 3 m: penal de tiempo, sin amonestación |
| 15.2.1.7 | El que entra no puede hacerlo hasta que el que sale esté completamente fuera |
| 16.3.4 | Se penaliza tener más de 6 en el agua o reponer a un penalizado |

**Modelo:** el sistema controla el plantel y los convocados (máximo 6 + 4). **No** cronometra
sustituciones en vivo: sería otro reloj y no aporta al producto. Queda fuera de alcance
explícitamente.

---

## 8. Qué el sistema no codifica

| No se codifica | Por qué |
| --- | --- |
| Detención automática del reloj | Regla 15.3.3: es discrecional del árbitro |
| Sanciones disciplinarias más allá del partido | Regla 17.4.4: las decide el Jury del torneo |
| Cronometraje de sustituciones | Otro reloj en vivo, sin valor para el producto |
| Validación de medidas de pileta, puck y equipamiento | Fuera del alcance del software |
| Arbitraje asistido o video | Decisión de producto: el sistema muestra, no arbitra |

---

## 9. Trazabilidad

| Regla CMAS | Dónde vive en el sistema |
| --- | --- |
| 3.1.1, 15.2 | `tournaments.squad_max`, `lineup_max`, `players_in_water`, `substitution_method`; `roster_entries`; `lineups` |
| 14.2, 14.2.4–14.2.6 | `tournaments.period_template`, `result_rule`, `timeouts_per_team_per_period`; `match_periods` |
| 15.3.3 | `matches.clock_state` solo cambia por acción del staff |
| 15.4 | `match_events` kind `goal`; `matches.home_score` / `away_score` |
| 17.1.1 | `match_events.player_sanction` + `team_sanction` |
| 17.3 | `match_penalties` con ancla en tiempo acumulado de juego |
| 17.7.1 | `foul_types` sembrado; test de tabla |
| 17.8 | `matches.pending_penalty_shot` |
| 17.1–17.12 | `match_events.team_sanction`, `recurrence`, `intent` |
