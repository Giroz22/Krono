# Product

<!-- impeccable:product-schema 1 -->

> Estado: **definiciones tomadas** por el usuario el 2026-11-28. Lo marcado *(por confirmar)*
> sigue abierto.

## Platform

web (SPA estática, responsive, sin app nativa)

## Stack

Decidido por el usuario: frontend React desplegado en GitHub Pages, Supabase como plataforma de
datos y autenticación. No hay servidor propio: GitHub Pages solo sirve archivos estáticos.

| Capa | Tecnología |
| --- | --- |
| Frontend | React 19 · TypeScript · Vite · Tailwind CSS v4 · TanStack Router/Query |
| Autenticación | Supabase Auth — email y contraseña (Google OAuth pendiente) |
| Base de datos | Supabase Postgres (con RLS) |
| Lógica de dominio | Funciones Postgres expuestas por RPC + Edge Functions cuando hace falta secreto |
| Hosting | GitHub Pages (build estático) |
| Tests | pgTAP / tests SQL sobre Supabase local · Vitest · Playwright |
| Idiomas | Español e inglés |

Contexto de la decisión: Krono es un producto **nuevo** que reescribe la misma idea del proyecto
UWHub anterior, no una extensión suya. Se empieza de cero, con lo aprendido.

## Users

Usuarios preliminares *(por confirmar con el usuario)*. Ninguno de estos perfiles debe tratarse
como validado: describen el torneo de hockey subacuático tal como se organiza hoy en planillas.

**Organizador — dueño del torneo.** Dirige el torneo completo. Define formato, sedes, canchas,
calendario y reglamento aplicable (CMAS v13 o variante local). Trabaja desde una notebook antes
del torneo y desde el celular durante. Su unidad de trabajo es el torneo, no el partido.

**Mesa de control (staff).** Anotador y cronometrista designados por el organizador. Carga
resultados, sanciones y observaciones mientras el torneo corre. Trabaja de pie, en la pileta, con
el partido en curso dictándole datos por voz. Tolerancia al error baja; costo de un toque de más
alto.

**Registrador / delegado de equipo.** Inscribe equipos y planteles con el número de gorro de cada
jugador, casi siempre desde el celular durante la inscripción, con gente esperando. Puede
inscribir su equipo por su cuenta desde la página cuando el organizador lo permite; si no, lo
hace el propio organizador por él.

**Capitán de equipo.** Consulta y confirma su plantel, revisa fixture, sanciones acumuladas y
posición. No administra el torneo.

**Público.** Dos audiencias: el familiar que está en la pileta y quiere el resultado de ahora, y
el jugador o el club que revisa fixture, tabla y sanciones después. No tiene cuenta.

## Product Purpose

Que un torneo de hockey subacuático se organice, se juegue y se consulte desde un solo lugar,
sin planillas de papel paralelas y sin que dos personas tengan versiones distintas de la tabla.

Cualquier persona registrada puede crear un torneo; no hace falta ser un organizador habilitado.

Éxito de la v1 significa: un organizador arma un torneo completo (equipos, planteles, fixture,
resultados) y cualquier tercera persona encuentra la tabla y el fixture en su celular, sin
preguntarle nada a nadie.

## Positioning

Krono no compite por cantidad de disciplinas: en la v1 resuelve **un** deporte, bien. La
diferencia está en codificar el reglamento CMAS v13 como parte del producto —desempates, escalado
de sanciones por reincidencia, límites de plantel— en lugar de ofrecer un formulario genérico de
torneos donde cada organizador improvisa la lógica en su cabeza y en una planilla aparte.

La consecuencia visible: la tabla, el fixture y las sanciones son consistentes entre lo que
calcula el sistema y lo que espera un árbitro o un delegado que conoce el reglamento.

## Operating Context

- Torneos de fin de semana o de un día: entre 6 y 16 equipos, una o varias canchas simultáneas,
  partidos de 30 minutos con dos tiempos.
- La carga ocurre en el lugar, en movimiento, con conectividad irregular y la pantalla a pleno sol
  o en un vestuario oscuro.
- El organizador suele ser un voluntario del club, no personal administrativo. No lee manuales.
- Hoy el registro vive en planillas de cálculo y en papel; la tabla se recalcula a mano y los
  errores se descubren en la entrega de premios.

## Capabilities and Constraints

En alcance v1 (detalle en [`SCOPE-V1.md`](SCOPE-V1.md)):

- Torneo con formato configurable: round robin, eliminación directa y combinación de grupos más
  playoff. Cualquier persona registrada puede crear uno.
- Reglas de resultado y desempate configurables por torneo: si un empate vale, si se juega
  alargue, si se define por gol de oro, y en qué orden se ordena la tabla.
- Equipos y planteles con número de gorro, capitán y vicecapitán.
- Inscripción por dos vías: el delegado inscribe su equipo desde la página, o el organizador lo
  carga por él. El organizador decide qué vía habilita.
- Fixture con canchas, horarios y cruces.
- Resultados, tabla de posiciones y criterios de desempate del reglamento.
- Registro de sanciones y su escalado por reincidencia.
- Consulta pública del torneo cuando el organizador la habilita.
- Español e inglés.

Fuera de alcance v1 *(propuesto, a confirmar)*:

- Cronometraje y operación en vivo partido a partido. Es el objetivo de una fase posterior: el
  producto final cubre lo que hoy cubre UWHub, pero la v1 se limita a gestión del torneo.
- Múltiples disciplinas subacuáticas.
- Pagos, inscripciones aranceladas, facturación.
- Aplicación móvil nativa (la web es responsive).
- Streaming, estadísticas avanzadas por jugador, scouting.

## Brand Commitments

Dirección visual **decidida**: **DARK NEON PREMIUM**, con el mundo *Pileta iluminada* (agua y
estructura de pileta de noche bajo reflectores, con las líneas de calle marcadas en neón). El
sistema completo —tokens, tipografía, profundidad, componentes y reglas— vive en
[`../DESIGN.md`](../DESIGN.md), y es normativo para toda pantalla nueva.

Lo que eso fija de acá en adelante:

- Fondo negro profundo, acento verde neón en dosis precisas, blanco frío para texto, dorado para
  un solo detalle premium por pantalla.
- Titulares grandes en mayúsculas, jerarquía tipográfica muy marcada, composición editorial con
  líneas finas y bloques delimitados.
- La legibilidad gana siempre: nada de efectos que cuesten contraste, nada de saturación.
- El neón marca el recorrido, no decora: una palabra, un borde, un foco.

La identidad es **minimalista**: se dibuja solo lo esencial y se prefiere el icono a la frase. Las
reglas vinculantes están en [`../DESIGN.md`](../DESIGN.md) § *Identidad (normativa)* —menos, mejor;
el icono dice y la palabra confirma; una sola pieza por función; el producto no se presenta a sí
mismo adentro del área privada; nada que no exista—. Una pantalla que las contradice no está
terminada, por más que compile.

Restricciones que siguen vigentes:

- Nada de emblemas, banderas ni insignias con carga militar o política.
- El deporte no se cosplayea: sin peces decorativos, sin burbujas genéricas, sin iconografía de
  buceo turístico como tema visual.
- Nada de pasteles, caricaturas ni resultados infantiles.
- Las familias tipográficas se auto-hospedan; no hay dependencia de una CDN de fuentes.

## Evidence on Hand

- Reglamento codificado: [`rules-cmas.md`](rules-cmas.md), CMAS Rules of Play 13.ª edición
  (v13.0, febrero 2025). Es la única fuente normativa actual.
- No hay datos reales de torneos, equipos, jugadores ni resultados. Todo dato de demostración es
  sintético y debe ir marcado como tal.
- No hay logo, tipografía, paleta ni capturas de producto previo.
- No hay testimonios, métricas de uso ni compromisos comerciales con terceros.

## Product Principles

1. **El sistema registra, no arbitra.** Muestra y calcula lo que la mesa decide; no falla sobre
   jugadas.
2. **Una sola verdad por dato.** Una tabla, un fixture, una sanción. Nada que se recalcule en dos
   lugares con reglas distintas.
3. **El reglamento es código, no texto de ayuda.** Si el sistema no puede explicar por qué un
   equipo quedó tercero, no está terminado.
4. **Se usa de pie y con una mano.** Cada pantalla se diseña para el peor momento de uso, no para
   la demo en el escritorio.
5. **Escribir pocos datos.** La inscripción pide lo mínimo indispensable; el resto se completa
   después.

## Accessibility & Inclusion

- Objetivo WCAG 2.2 AA en todas las superficies: contraste real, foco visible, etiquetas
  asociadas, navegación completa por teclado en formularios de carga.
- Objetivos táctiles de 44 px como mínimo en las superficies que se usan de pie.
- La información nunca depende solo del color (estado de un partido, sanción activa, equipo
  clasificado).
- Textos en español e inglés; el contenido de usuario no se incrusta en el código.
- Dos apariencias del mismo sistema: **noche** (por defecto) y **exterior** (alto contraste, sin
  glow) para operar bajo el sol de la pileta. La persona elige, y la preferencia se recuerda.
