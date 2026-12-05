---
name: Krono
description: Gestión de torneos de hockey subacuático — DARK NEON PREMIUM
colors:
  void: "#050908"
  carbon: "#101714"
  carbon-raised: "#16211d"
  petrol: "#063c40"
  neon: "#00ff55"
  lime: "#7cfc00"
  emerald: "#00a84f"
  turquoise: "#00cfcb"
  frost: "#f5f7f5"
  frost-dim: "#b4c7bf"
  gold: "#d9a52e"
  violet: "#b45bff"
  outdoor-surface: "#f3f6f3"
  outdoor-raised: "#ffffff"
  outdoor-text: "#07100c"
  outdoor-text-dim: "#3a4a43"
  outdoor-accent: "#00723a"
  outdoor-line: "#ccd8d1"
  outdoor-detail: "#7a5710"
typography:
  display:
    fontFamily: "Space Grotesk Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "clamp(2.125rem, 4.8vw, 4.25rem)"
    fontWeight: 700
    lineHeight: 0.94
    letterSpacing: "-0.02em"
  headline:
    fontFamily: "Space Grotesk Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 600
    lineHeight: 1.15
    letterSpacing: "-0.01em"
  body:
    fontFamily: "Inter Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.65
    letterSpacing: "0em"
  label:
    fontFamily: "Space Grotesk Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.6875rem"
    fontWeight: 500
    lineHeight: 1.4
    letterSpacing: "0.18em"
rounded:
  panel: "14px"
  control: "10px"
  hairline: "2px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
  xl: "40px"
  section: "64px"
components:
  panel:
    backgroundColor: "{colors.carbon}"
    textColor: "{colors.frost}"
    rounded: "{rounded.panel}"
    padding: "20px 28px"
  control:
    backgroundColor: "{colors.carbon}"
    textColor: "{colors.frost}"
    rounded: "{rounded.control}"
    height: "44px"
    padding: "0 20px"
  control-hover:
    backgroundColor: "{colors.emerald}"
    textColor: "{colors.void}"
    rounded: "{rounded.control}"
---

# Krono — DARK NEON PREMIUM

## Overview

Krono se ve como una **pileta iluminada de noche**: la oscuridad del agua, la estructura de la
pileta y las líneas de calle encendidas bajo los reflectores. De ahí sale el mundo, no del
cyberpunk genérico: el neón no decora, marca el recorrido. Esa es la metáfora que ordena cada
decisión visual de acá en adelante.

La estética es editorial y premium: titulares grandes en mayúsculas, jerarquía tipográfica
marcada, líneas divisorias finas, bloques de información delimitados y mucho espacio negativo.
El contraste es alto y deliberado. El verde neón es el protagonista cromático y aparece en dosis
pequeñas y precisas: una palabra del titular, un borde encendido, un foco. El resto del sistema
vive en negro profundo, carbón y blanco frío.

El sistema tiene **dos superficies** y una sola identidad. La **noche** es la apariencia por
defecto y la que se ve en la portada. La **exterior** (día) es la misma grilla, la misma
tipografía y el mismo verde, con alto contraste y sin glow, para operar bajo el sol de la pileta
donde el negro con neón es ilegible. El usuario elige la apariencia dentro del menú de cuenta y la
preferencia se recuerda.

La dirección fue fijada por el usuario (brief *DARK NEON PREMIUM*) antes de escribir la primera
pantalla. Este documento la traduce a tokens y reglas para que cualquier pantalla nueva —de
frontend, de mesa de control o de consulta pública— pertenezca al mismo sistema en lugar de
parecer otro producto.

## Identidad (normativa)

Lo que sigue no es una preferencia de estilo: es **la identidad de Krono** y toda pantalla nueva
se mide contra esto antes de darse por terminada.

**1. Menos, mejor.** Se dibuja únicamente lo esencial. Si una frase se puede quitar sin que la
pantalla mienta o deje de explicarse, se quita. El espacio negativo es parte del diseño, no un
hueco a rellenar.

**2. El icono dice, la palabra confirma.** Un dato con forma conocida —fecha, sede, formato,
categoría, rol, visibilidad— se expresa con su icono y su valor, no con un rótulo y una oración.
El icono siempre lleva nombre accesible; nunca reemplaza información que solo el texto puede dar.

**3. Una sola pieza por función.** Una entrada de cuenta (con sesión y sin ella), una acción
dominante por pantalla, una sola navegación —el riel— y un solo lugar para cada cosa. Si dos
controles llevan al mismo destino, uno sobra.

**4. El producto no se presenta a sí mismo.** Adentro del área privada no hay encabezado
institucional ni pie de sitio. Hay **una barra** con la persona a la derecha y, en pantalla
angosta, el control del riel y la marca a la izquierda. En escritorio esa izquierda está vacía
mientras el riel muestra la marca; minimizado, el riel es solo el control y la marca pasa a la
barra. La marca se dibuja **una sola vez**: está en el riel o está en la barra, nunca en las dos.
La barra no navega ni se presenta: la navegación es el riel, y la pantalla termina en su contenido.
El encabezado con marca y la navegación de torneos pertenecen a la portada y al acceso.

**5. El estado se dice con forma.** Chip, icono, tinte o línea; la prosa explica el porqué, no
repite el qué. Nunca un párrafo para decir «esto está en borrador».

**6. Nada que no exista.** No se anuncian secciones futuras, ni se dibujan tarjetas vacías, ni se
promete lo que la entrega no hace. Lo que falta, falta.

**7. Grilla única.** Todo cuelga del mismo borde de 24 px; los renglones operativos miden 44 px y
respiran con 8 px de sangrado. Alinear es más barato que separar con adornos.

**8. La prueba de la limpieza.** Antes de cerrar una pantalla: contar sus palabras visibles,
preguntar qué se puede quitar, y verificar que ningún dato se diga dos veces —ni en el control, ni
en el rótulo, ni en la ayuda del campo—.

## Colors

**Primario — verde neón `#00ff55`.** El acento. Texto de énfasis, estados activos, focos, bordes
encendidos. Nunca como fondo de áreas grandes ni como color de texto corrido: en masa satura y
pierde el efecto.

**Secundarios.** `emerald #00a84f` para líneas, bordes y detalles estructurales (es el neón en
reposo). `lime #7cfc00` para destacados puntuales dentro de un mismo bloque. `turquoise #00cfcb`
para luz ambiental y anillo de foco. `petrol #063c40` para profundidad de fondo.

**Neutrales.** `void #050908` es el fondo del documento. `carbon #101714` es la superficie de
paneles y controles. `carbon-raised #16211d` es el segundo nivel de superficie. `frost #f5f7f5`
es texto principal; `frost-dim #b4c7bf` es texto secundario, siempre con tinte verde para no
caer en gris neutro.

**Detalles premium.** `gold #d9a52e` para un detalle por pantalla como máximo: un contador, un
punto, una marca. `violet #b45bff` para acentos secundarios y selección de texto. Si una pantalla
necesita los dos en el mismo bloque, hay uno de más.

**Error.** Un estado inválido necesita un color propio que ningún otro rol ocupa. `danger` es
`#ff8a75` de noche (9.6:1 sobre carbón) y `#a01a10` de día (7.9:1 sobre blanco). Nunca informa
solo: siempre va con icono y frase, y en los campos el borde y el fondo cambian junto con el texto.
No se usa como decoración ni como acento de marca.

### Superficie exterior (día)

Mismos roles, valores distintos. El token cambia de valor, nunca de nombre: `frost` sigue siendo
"texto principal".

| Rol | Noche | Exterior |
| --- | --- | --- |
| Fondo de página | `void #050908` | `#f3f6f3` (verde muy claro, no blanco puro: menos brillo al sol) |
| Superficie | `carbon #101714` | `#ffffff` |
| Texto principal | `frost #f5f7f5` | `#07100c` |
| Texto secundario | `frost-dim #b4c7bf` | `#3a4a43` |
| Acento de texto | `neon #00ff55` | `#00723a` (verde de tinta: 4.5:1 sobre el fondo claro) |
| Línea estructural | `emerald #00a84f` | `#ccd8d1` |
| Detalle premium | `gold #d9a52e` | `#7a5710` |
| Error | `danger #ff8a75` | `#a01a10` |

El `#00ff55` sigue existiendo de día, pero nunca como texto: aparece como punto de marca junto al
logotipo y como relleno de estados activos pequeños. Es la firma cromática que sobrevive a la luz.

Reglas duras: nada de pasteles. Ningún texto pierde el contraste mínimo (4.5:1 en cuerpo, 3:1 en
texto grande) por conseguir un efecto. El color nunca es la única señal de un estado.

## Typography

**Display — Space Grotesk Variable 700, mayúsculas, `line-height` 0.94, tracking `-0.02em`.**
Solo titulares de portada y de sección. Máximo 6rem; en Krono se trabaja entre 2.1rem y 4.25rem.
El titular se compone en bloques de línea controlados: la palabra en neón va sola en su renglón.

**Headline — Space Grotesk 600**, 1.25rem, para títulos de tarjeta y de panel.

**Body — Inter 400**, 1rem/1.65, medida de 56–62 caracteres. Es la voz del texto informativo, y
la única familia que se usa para párrafos largos.

**Label — Space Grotesk 500, 0.6875rem, tracking 0.18em, mayúsculas.** Rotula bloques y columnas
(tipo "DEPORTE", "SIN ACTIVIDAD"). No se usa como *kicker* decorativo encima de un titular: es
una etiqueta de dato, no un adorno.

Ambas familias se auto-hospedan (`@fontsource-variable`), sin llamadas a CDNs externos. Cursivas
solo para dinamismo puntual, nunca para énfasis estructural.

**Escala auxiliar.** Además de los cuatro papeles anteriores, el sistema tiene dos pasos de texto de
apoyo que ya usan todas las pantallas y no son titulares: **0.8125rem/1.45** para lo que acompaña a
un dato (pistas de campo, notas dentro de un panel, texto secundario de una fila) y **0.875rem/1.5**
para el cuerpo de la tabla densa y de los avisos de acción. Ninguno de los dos se usa como titular ni
se mezcla con `label`: son lectura continua a tamaño reducido, siempre en `frost-dim` sobre superficie.

## Layout

Grilla editorial de 12 columnas con contenedor máximo de 72rem. En escritorio el titular ocupa
7 columnas y la ficha de datos 5, separadas por una línea vertical fina. En móvil todo se apila en
una columna con padding de 20px.

El ritmo vertical es explícito: 40px entre titular y deck, 64px entre secciones, 24px entre el
encabezado de sección y su contenido. Siempre hay más aire arriba de un título que abajo.

Las líneas divisorias son parte de la estructura, no decoración: una regla bajo el encabezado y
otra antes del pie, con un degradado que se apaga en los bordes. Las cuadrículas geométricas
aparecen como separadores de ficha y columnas de texto, nunca como overlay sobre toda la página.

**Área privada.** Las tres pantallas de la sesión (`/panel`, `/panel/ajustes`, `/admin`) comparten
un **riel de navegación de alto completo**: pegado al borde izquierdo de la ventana, desde el borde
superior del viewport hasta el inferior (`100dvh`), con superficie propia —el carbón del sistema,
blanco de día— y una línea vertical de 1 px en `emerald` al 20 % con los extremos apagados como
separador. En escritorio mide 232 px **expandido** y 72 px **minimizado** (solo iconos); nunca
desaparece, así que el control que alterna entre las dos formas vive dentro del propio riel, a la
izquierda de la marca —KRONO con el punto dorado— que encabeza la columna y es el camino de vuelta
a la portada. **Minimizado el riel es solo el control** (es lo único que entra en 72 px): la marca
se muda a la izquierda de la barra de arriba y vuelve al riel al expandirlo, así se dibuja una sola
vez en cada estado. En pantalla angosta el control vuelve a la barra de arriba, que ahí sí lleva la
marca.
**No es una columna dentro del ancho de contenido**: el contenido se corre con
`padding-inline-start` con el ancho de la forma actual, así el riel no lo tapa y no hace falta
apilar con `z-index`; el cambio de ancho se anima en 200 ms `ease`, con la misma curva que el
resto. Arriba del contenido va **una sola barra** —la cuenta a la derecha; el control del riel y la
marca a la izquierda, solo en pantalla angosta—: la persona no vive al pie de la columna, porque
ahí queda lejos del contenido y desaparece al minimizar. El riel conserva la navegación de trabajo
y, al pie, el atajo a los ajustes.
Abajo de 1024 px no hay ancho que descontar sin dejar el contenido sin sitio: el mismo riel
pasa a **overlay** de `min(280px, 86vw)` sobre un scrim oscuro, con el scroll del fondo bloqueado,
el foco atrapado y el cierre por scrim, botón o `Escape`; ahí sí se oculta del todo y el control
está en la barra, igual que la marca. Como el riel deja menos ancho, las tablas densas se apilan por el ancho de
**su panel**, no por el de la ventana.

## Elevation & Depth

La profundidad viene de la luz, no de la sombra dura. Se declara una sola vez por superficie:

- **Panel:** fondo carbón al 92 %, borde de 1px en `emerald` al 32 %, brillo interior superior de
  1px en neón al 12 % y derrame exterior suave (`0 22px 60px -52px` en esmeralda). El borde y el
  derrame son el mismo gesto: una línea encendida que ilumina lo que tiene cerca.
- **Fondo:** tres radiales de baja opacidad (turquesa arriba, esmeralda abajo, petróleo al costado)
  sobre el negro. Profundidad ambiental, sin texturas ruidosas ni grano.
- **Foco:** anillo de 2px en `turquoise` con 3px de separación, siempre visible por teclado.
- **Scrim del overlay:** velo del fondo de la página al 72 % de noche y tinta al 42 % de día, con el
  mismo desenfoque del panel. Aparece en 180 ms y es la única capa que se apila sobre el contenido.

**De día no hay sombras ni desenfoques.** La profundidad se declara con bordes sólidos de 1px y
fondo blanco sobre el gris verdoso de la página. El glow se apaga por completo: al sol no se ve y
ensucia el contraste. `backdrop-filter` también se apaga.

Prohibido: sombras duras de offset sin desenfoque, halos sin desplazamiento usados como adorno, y
más de un nivel de sombra en la misma pantalla.

## Shapes

Radios contenidos: 14px en paneles, 10px en controles, 2px en elementos inline. Nada de píldoras
salvo controles pequeños. Bordes siempre completos: no se usa una barra de color en un solo lado
de una caja.

Los controles heredan la forma del panel con menos radio. Los iconos, cuando existan, se dibujan
en SVG con un solo grosor de trazo; no se usan emojis ni glifos Unicode como iconografía.

## Components

**Panel.** La unidad de contenido: carbón, borde luminoso, padding 20/28px. Agrupa datos o
estados. Un panel dentro de otro panel nunca es correcto.

**Cabecera con banner.** La parte de arriba de una pantalla de torneo, equipo, deportista o
perfil cuando hay imagen: la foto ocupa **todo el ancho disponible** —en la ficha pública, el
ancho de la ventana; en el panel, el ancho menos el riel— y se muestra **completa**, con su propia
proporción (`object-fit: contain`, anclada arriba) sobre una franja del alto de la foto. Arranca en
el borde de arriba: se descuenta el aire que la página ya puso (`--page-block-start`). La
información —nombre, estado, línea de datos— va **dentro de la franja**, apoyada en su borde
inferior, en pantallas de 640 px o más; en el teléfono va debajo de la foto, sobre la página,
alineada a la grilla de 24 px. **La visibilidad —el ojo y su palabra— va a la derecha del
nombre**, y el **estado** (borrador, publicado, en curso, finalizado, cancelado) va con la línea de
datos como un dato más: icono y texto, sin chip. Son dos cosas distintas y no se mezclan. La
visibilidad se nombra según el estado: en borrador todavía no es efectiva y se dice *Será público*
o *Será privado*; publicada, se dice *Público* o *Privado*. El selector de estado ofrece los cinco
estados, pero sólo deja elegir un paso válido del ciclo de vida. La línea entera usa la misma pieza —icono + texto, sin
cajas ni bordes—, incluida la acción **Ajustar**; el control sobre la foto es **solo la imagen**. La vuelta va en el
**borde superior** de la foto, con el control de la imagen en el extremo opuesto, y los dos sobre
un velo corto que los hace legibles sobre cualquier foto. **La vuelta es una flecha sola**
—44 px de objetivo, `aria-label` *Volver*, sin texto visible—: retrocede en el historial y, cuando
no lo hay (enlace compartido, pestaña nueva), va al destino de respaldo que declara cada pantalla.
Cada identidad tiene un **banner por defecto** —torneo, equipo, deportista y perfil—: una pieza
propia, abstracta y **sin texto**, que se dibuja cuando la fila no tiene banner. Así la cabecera
siempre existe y la vuelta y el control de la imagen viven sobre la franja; solo un bucket sin
banner por defecto cae al renglón en el flujo. **La foto no se funde con un color**: se desvanece con una máscara de
opacidad, así el fondo real de la página —con su luz de pileta— se ve a través del borde inferior
y no queda una costura ni un choque de azules al scrollear. `--banner-tail` (36 px) deja aire
debajo y el texto lleva una sombra suave de refuerzo. La barra de
secciones del torneo **no vive sobre la imagen**: va debajo, centrada y sobre la página. La línea
de datos no lleva el rol de quien mira: en su lugar va la acción **Ajustar** (quien administra).
El banner propio reemplaza al por defecto; no se quita, se cambia por otro. **El banner es una
foto, no una pieza gráfica**: el nombre del torneo lo escribe la interfaz encima, así que una
imagen con su propio texto se cruza con él. **La subida achica la imagen en el navegador**: se
limita el lado mayor (2048 px un banner, 1024 px una foto) y se recodifica en JPEG hasta entrar en
el límite del bucket (4 MB o 2 MB), así una foto de teléfono de 15 MB no falla.

**Portada del sitio (`.home-hero`).** La portada no abre con un titular al lado de una foto: abre
con **la foto de fondo**, que ocupa el 80 % del alto de la pantalla (`min(80dvh, 46rem)`, 70 % en el
teléfono), y el **titular de portada encima**, apoyado abajo y contra la grilla. La imagen es la
superficie, no una pieza al costado: así entra grande sin empujar el texto, que la pisa en lugar de
correrse debajo. No lleva marco ni borde: se apaga con la misma máscara de opacidad que la cabecera
con banner y suma un velo corto en la base —el color de la página, no un gris— que sostiene el
titular sobre cualquier foto; el titular lleva además una sombra suave de refuerzo. La foto es
`object-fit: cover` con el foco un poco arriba del centro, para no cortar la acción cuando la
pantalla se angosta.

**Portada de un torneo en la portada del sitio.** La lista pública sí es una grilla de cuadros:
cada torneo es una tarjeta (`.panel`) con **su banner de fondo**, cubriendo la tarjeta entera con
`object-fit: cover` y las esquinas redondeadas, y el texto —categoría, nombre y fechas con sede—
apoyado sobre el borde inferior, encima de la foto. La imagen **no empuja el contenido**: la
tarjeta fija el alto (256 px, 288 px desde 640) y la foto se recorta a ese marco. El velo que va de
la superficie del panel hacia arriba es lo que mantiene el texto legible sobre cualquier foto —el
mismo recurso de la cabecera con banner—, y como es un degradado y no un color plano, la mitad
superior de la imagen se ve entera. Sin banner quedan el velo y el alto mínimo fuera: la tarjeta es
solo el texto, sin hueco gris ni cuadro estirado.

**Scroll.** Cada pantalla nueva arranca arriba: la posición no se recuerda entre navegaciones
(no hay memoria por URL). Dentro de un torneo, cambiar de sección **no mueve la página**: la
vista se queda donde estaba la persona —mirar el final de la tabla de un grupo y saltar a *Equipos*
no devuelve la vista al encabezado—, y la barra de secciones se queda donde vive. El panel de la
sección conserva el alto mínimo de una pantalla para que una sección corta no acorte la página y
el navegador recorte el scroll de golpe.

**Línea de datos.** La forma corta de la ficha: una fila de pares icono + valor —categoría,
formato, fechas, sede, rol— separados por aire y no por hairlines. El icono dice qué es el dato y
la palabra queda para el valor; sin rótulos repetidos, sin tarjetas y sin una lista que ocupe
media pantalla para cinco campos. Envolver siempre: en 390 se reparte en dos o tres renglones.
Un dato que todavía no existe se escribe (`Sin sede`, `Fecha a confirmar`), nunca se inventa ni se
deja un hueco que parezca un error de carga.

**Ficha de datos (`.panel` + hairlines).** La forma larga, para cuando hay que leer y no comparar:
términos en `label` y valores al lado, separados por hairlines al 15 %. No se usa en el detalle de
un torneo: cinco campos no justifican cinco renglones.

**Control.** Alto mínimo 44px, borde neón al 45 %, fondo neón al 8 %, texto Space Grotesk 600 en
mayúsculas con tracking 0.12em. Hover: borde neón pleno, fondo al 16 % y halo suave. Activo: fondo
al 24 %. Deshabilitado: borde y texto en `frost-dim` al 40 %, sin halo.

**Control primario.** La acción dominante de una pantalla, una sola por vista. Bloque sólido, sin
neón: de noche claro sobre oscuro (`frost` sobre `void`), de día tinta sobre claro (`#07100c` sobre
`#f3f6f3`). Alto 48px. Hover: se enciende a `neon` de noche y a verde de tinta de día, con el texto
en el color del fondo de página. Deshabilitado: relleno `frost-dim` al 16 % y sin halo. No lleva
icono salvo que la acción lo necesite para nombrarse.

**Acción secundaria.** Mismo alto táctil y misma tipografía que el primario, solo línea (`panel-border`)
y sin relleno. Es la vía alternativa de una pantalla que ya tiene su acción dominante: si el titular
ya usa neón, este botón no vuelve a encenderse.

**Campo de formulario.** Etiqueta arriba en `label`, control de 44px con borde `emerald` al 70 % de
noche (`#7d9089` de día, 3.4:1) y superficie hundida (`--field-bg`), texto en `body` a 1rem (menos
de 16px hace que iOS acerque la página al enfocar). El borde es la única frontera visible del campo:
se mide contra el fondo hundido y **nunca baja de 3:1** (WCAG 1.4.11), porque al 52 % quedaba en
2.6:1 y desaparecía al sol. Debajo del control va **un solo** mensaje: la pista en `frost-dim` o, si el
valor es inválido, el error en `danger` con icono. Un campo inválido cambia borde, fondo y texto, y
se anuncia por `aria-describedby`. Foco: anillo turquesa de 2px con 3px de separación, además del
borde encendido. Dos controles que forman **un solo dato** —fecha de inicio y fecha de fin— se
agrupan en un `fieldset` con su `legend`, y el error se escribe una vez debajo del par, apuntado por
`aria-describedby` en los dos: la regla es del par, no de un campo suelto.

**Título de pantalla operativa.** `.screen-title`: la misma tipografía de titular, en escala de
trabajo (1.5–2rem) y **sin glow ni barra**. Un panel se usa de pie y con prisa: el dato va primero y
el titular no compite con la tabla. Puede llevar una palabra en `--accent` plano, sin `text-shadow`.
El `display-title` de 68px queda reservado para portada y pantallas de acceso.

**Aviso de estado.** Bloque dentro del panel para el resultado de un envío: borde y fondo del rol
correspondiente (error en `danger`, confirmación en `emerald`, información en `turquesa`), icono a
16px, frase a 14px y una acción de recuperación cuando existe. Se puede enfocar después de un fallo
para que el teclado y el lector de pantalla lo encuentren.

**Enlace discreto.** Texto `frost-dim` con subrayado esmeralda a 4px; hover en neón con subrayado
neón. Es el único lugar donde el subrayado aparece.

**Regla.** Línea de 1px con degradado que se apaga en los extremos.

**Selector de apariencia (segmented).** Dos opciones, `Noche` y `Día`, dentro de un contenedor de
borde fino. Cada opción es un cuadrado de 44px con su icono a 16px: **no lleva texto visible**, el
nombre accesible viaja en texto oculto (`sr-only`) para que un lector de pantalla siga anunciando
`Noche` y `Día`, y el `title` da la frase de ayuda al mouse. El estado activo **no** se llena de neón
de noche: se tiñe al 18% con el icono en neón, porque el titular ya es dueño del acento. De día el
activo es verde de tinta con icono blanco. La preferencia se guarda y también se puede forzar con
`?theme=light`. Fuera del encabezado de acceso —donde va suelto— el control es una **fila del
menú de cuenta**: rótulo *Apariencia* a la izquierda y el par de iconos a la derecha, con el activo
marcado por el tinte de control y el texto en primer plano, sin relleno sólido: dentro de un menú un
bloque macizo pesaría más que todo lo demás.

**Pestañas del torneo (`.tournament-tabs`).** El torneo se lee en capas —*Equipos*, *Fixture* y,
cuando exista el plantel, *Jugadores*— y esta barra dice en qué capa estás sin agregar un nivel al
menú lateral. Misma tipografía de rótulo que el resto, con la línea `emerald` de 2 px bajo la
pestaña activa. No son rutas: es la misma pantalla con otra vista.

**Sub-barra de una sección (`.segmented` con `role="tablist"`).** Cuando una capa tiene apartados
propios —hoy, *Estadísticas*: goleadores, faltas, expulsiones y valla menos vencida—, la segunda
navegación usa el segmentado que ya existe en el producto: pastillas de 44 px con el fondo
`--segment-active-bg` en la elegida. La forma cambia para que no se lea como una segunda cabecera;
la pieza de código es la misma (`TournamentTabList` con `variant="segmented"`), así que el estado
sigue viajando en la URL. Una sola tabla por apartado, en un `.panel`, como el resto del torneo.

**Mapa del torneo (`.board`, `.node`, `.stage`).** El fixture es un espacio físico, no una tabla:
sobre una grilla de puntos, los **grupos son una tarjeta** con su lista de partidos —una fila por
cruce, con la fecha al costado— y el **playoff son nodos** con su cabecera y sus dos lados. De la
tarjeta de cada grupo salen las flechas hacia los cruces del playoff que consumen sus clasificados:
así el cuadro se lee de izquierda a derecha y no como un ovillo de líneas. Las flechas entre nodos
salen de los vínculos guardados (`home_source_match_id` / `away_source_match_id`), no de un cálculo
del cliente.

Cada caja —tarjeta de grupo o nodo del playoff— lleva **un tono propio** en el borde de arranque y
en su cabecera, y **las flechas que salen de ella usan ese mismo tono**: el flujo se sigue por color
y no solo por posición. La paleta es la del sistema en dosis mínimas —`accent-line`, `accent-focus`,
`detail`, `detail-alt`, `accent-soft`— y se repite en orden de lectura cuando hay más cajas que
tonos.

El lienzo **no tiene barras de scroll**: se recorre arrastrando el fondo, y en la esquina superior
derecha hay un control de **pantalla completa** que lo lleva a ocupar todo el viewport (opaco,
`Escape` para salir, scroll del fondo bloqueado). Se puede hacer tres cosas, y cada una empieza en
un lugar distinto para que no se pisen: **recorrer** (fondo), **mover un nodo** del playoff
(cabecera; la posición se guarda en el torneo y la ven todos) y **mover un equipo** (arrastrar su
casilla a otra, o tocar dos casillas, que es lo que funciona con teclado y en el teléfono). Un lado
derivado —siembra o ganador de otro partido— no se mueve: se resuelve con resultados. Las tarjetas
de grupo quedan fijas a la izquierda: son la entrada del cuadro, no una pieza que se acomoda.

**Fila que abre una ventana (`.row-button`, `.dialog`).** Las listas de equipos y de deportistas
muestran solo lo que sirve para reconocer la fila —el nombre y, cuando ayuda, el equipo—. Tocar
cualquier parte de la fila abre una **ventana centrada** con el resto: club, plantel, gorro, rol,
estado, y las acciones de editar o eliminar, que piden confirmación adentro. La lista se lee de
corrido; el detalle aparece solo cuando se pide. La ventana es `role="dialog"` con `aria-modal`,
`Escape`, salida visible, scroll del fondo bloqueado y foco que entra y vuelve a la fila.

**Aviso flotante (`.toast`).** El resultado de una acción —guardado, alta, baja, publicación— aparece
como una ventanita sobre el borde superior, centrada y por encima del contenido: un aviso que se
dibuja abajo del pliegue no lo lee nadie. La confirmación se va sola a los cinco segundos; el error
espera a que la persona lo cierre y por eso lleva su botón. Se apilan si hay más de uno, nunca más
de lo que entra en dos renglones. El error **de un campo** sigue al lado del campo: lo que se avisa
arriba es el resultado de la acción, no la validación de un formulario.

**Estado vacío.** Nunca un espacio en blanco, pero tampoco un párrafo: un renglón con icono,
frase corta y la acción. Lo que va a aparecer ahí se entiende por el contexto; explicarlo con tres
líneas es relleno. Cuando el vacío **es** la pantalla, el vacío lleva la acción dominante (crear el
primer registro); cuando ya hay datos, esa misma acción vive en la cabecera del apartado. Una y
otra vez, nunca las dos en la misma vista: duplicar la acción principal es cómo una pantalla
empieza a tener tres. El contador del apartado, en dorado, dice el sustantivo —`1 torneo`,
`3 torneos`— porque un numeral suelto junto a un titular se lee como una nota al pie; en cero no se
dibuja, el vacío ya lo dijo con palabras. Los estados de error y de «no configurado» sí conservan
el rótulo y una línea: ahí la persona necesita saber qué falló, no solo que hay un problema.

**Tabla densa (`.data-table`).** La superficie de los datos que se comparan: torneos propios,
cuentas de la plataforma, registro de auditoría. Encabezado en `label` sobre una hairline
`--panel-border`, filas separadas por `emerald` al 15 %, cifras tabulares en las columnas de fecha y
número, y hover apenas teñido al 4 %. `th scope="row"` lleva el dato principal de la fila (nombre,
fecha) y el resto son `td` con su `data-label` para la versión apilada. Un nombre o un email nunca
empujan la tabla: la celda corta la palabra antes que desbordar. Las celdas llevan 10 px de aire
lateral y el rótulo de columna puede bajar a dos renglones: una tabla de seis columnas no puede
permitirse rótulos que la desborden. El dato principal de la fila puede ser el enlace a su detalle:
se subraya al pasar, sin cambiar de color ni de peso, y conserva el alto táctil de 44 px. Así cada
fila tiene una sola salida y no una acción por columna. **Esa salida ocupa la fila entera:** el
enlace del dato principal se estira con un `::after` que cubre la fila (`.row-link`, sobre la fila
en `position: relative`), de modo que se toca en cualquier parte y no solo en el nombre —en el
teléfono es la diferencia entre acertar y no acertar—. Los controles propios de la fila —el lápiz
del plantel, el botón de despublicar— suben por encima con `.row-link-raise`: si no, tocarlos
abriría el detalle en vez de hacer lo que dicen. Una fila sin destino no se estira.

**Tabla centrada (`.data-table--center`).** Variante de la tabla densa para las secciones del
torneo —partidos, equipos y deportistas—: encabezados y celdas se centran en su columna porque
ahí la tabla se lee como una ficha, no como una comparación alineada al ras. La versión apilada
no cambia: conserva el rótulo a la izquierda y el valor a su lado, que es lo que la hace legible
en el teléfono.

**Tabla apilada (`.data-table--stack`).** Cuando el panel que la contiene baja de 820 px —el panel
es el contenedor de la consulta, no la ventana— cada fila pasa a ser un bloque: el dato principal
arriba y debajo cada valor con su rótulo (`::before` con `attr(data-label)`), en una columna de
7 rem con tracking reducido a 0.1em. El `thead` queda visualmente oculto pero sigue en el árbol de
accesibilidad. **No hay scroll horizontal**: en una tablet en la pileta, arrastrar de costado
esconde justo la columna de estado o la acción, que es lo que se vino a ver. La acción de la fila
queda siempre visible, alineada al ras del valor. El umbral se mide contra el panel porque en el
área privada la barra lateral deja una columna más angosta a la misma ventana. **El hover va en el
bloque, no en las celdas**: apilada, la fila se pinta entera —borde a borde del panel— porque las
celdas están separadas por el aire de la grilla y teñirlas una por una deja el fondo en franjas
rectangulares, como si la fila estuviera rota.

**Chip de estado (`.chip`).** Estado de un torneo en una línea: palabra + marca. Cuatro marcas
distintas para cuatro estados — anillo `draft`, círculo lleno `published`, cuadrado lleno
`in_progress`, cuadrado hueco `finished` — de modo que el color nunca es la única señal. El texto
manda; el tono solo acompaña (`frost-dim` para lo inactivo, `neon`/tinta para lo publicado,
`lime` para lo que está en curso).

**Fila de acción (`.row-action`).** Acción dentro de una fila de tabla: mismo alto táctil de 44 px y
misma tipografía que un control, sin borde hasta el hover, para que una lista de veinte cuentas no
sea una pared de botones. `data-tone="danger"` la tiñe de `danger` para la acción destructiva, que
siempre se nombra con palabras ("Borrar cuenta") y nunca se apoya solo en el color.

**Confirmación en línea (`.confirm-inline`).** Reemplaza a `window.confirm`. Abre en su propia fila
de la tabla, debajo del registro que va a cambiar, con borde `emerald` al 45 % y fondo hundido: la
persona sigue viendo qué fila está por tocar mientras decide. La acción destructiva pide escribir el
email exacto de la cuenta objetivo antes de habilitarse, y el foco entra en la confirmación al
abrirse y vuelve al disparador al cancelar.

**Aviso de acción (`.feedback`).** Resultado de un envío, dentro del bloque donde ocurrió: error en
`danger`, confirmación en `emerald`, información en `turquesa`, con icono de 16 px y frase de 14 px.
La confirmación se anuncia con `role="status"` y se va sola; el error usa `role="alert"` y se queda
hasta la acción siguiente. Es el mismo bloque que `.auth-alert` usa en las pantallas de acceso.

**Encabezado (`.site-header`).** Uno solo para el sitio público —portada, torneo y partido—: el
área privada no lo usa, trae su propia barra (`.panel-topbar`), y la portada lo cambia por esa
barra en cuanto hay sesión (ver *Barra del área privada*). Tres zonas: a la izquierda la marca
(KRONO con el punto dorado, como enlace a la portada); en el medio la navegación de torneos
publicados; a la derecha **una sola pieza**, la entrada de cuenta con o sin sesión. La apariencia
no es un control suelto del encabezado: vive dentro de esa entrada. Una sola fila de 72 px de
alto: la marca no se comprime y el resto sí. La navegación del encabezado es **de sitios, no de
secciones**: solo existe sin sesión o con ella, en las rutas públicas, y nunca aparece en el área
privada —ahí el apartado activo se marca en el riel y en el contenido— ni lleva rótulos de
disciplina. A 390 la fila entra con las dos píldoras apretadas (padding y gaps menores): la marca
no se toca y ningún nombre se corta.

**Barra del área privada (`.panel-topbar`).** Una sola franja arriba del contenido, **más baja que
el encabezado del sitio** —56 px contra 72—: adentro de Krono la barra no presenta nada y la persona
no necesita el mismo aire que en la portada. Lleva **la superficie del riel** —fondo, brillo y luz interior, los mismos tokens— y su separador es **el hairline del riel girado**: 1 px
`emerald` al 20 % que se apaga en los extremos, no el borde de un panel. Así la barra y la columna se
leen como un solo marco y no como una fila de texto suelta. **Cruza todo el ancho disponible** —el
del cuerpo, que ya descuenta el riel—, no el de la columna de contenido: la barra vive fuera de
`.mx-auto.max-w-6xl` y el margen de la página (20 px, 32 px desde 640) lo lleva ella misma, así el
fondo y el hairline llegan de borde a borde. A la derecha, **la persona**: la entrada de
cuenta del panel, con la apariencia, *Ajustes* y la salida adentro; su disparador baja a 44 px
dentro de la barra —el mínimo del sistema— para no fijar el alto. Inmediatamente a su izquierda va
**la bandeja de invitaciones**: un icono solo (`Inbox`, 44 px, `aria-label` *Invitaciones*) que se
tinta con `accent-line` al 13 % cuando la ruta es la suya. No es una sección de trabajo —no tiene
cuerpo de datos propio, es una decisión de la persona— y por eso no compite con los destinos del
riel: acá se ve sin abrir el riel, también en pantalla angosta, donde el riel es un overlay. A la
izquierda, en pantalla
angosta, el control del riel (`.nav-toggle`) antes de la marca, porque el riel está fuera de
pantalla y es lo único que puede abrirlo; en escritorio **esa izquierda no se dibuja**, porque la
marca vive en el riel. No lleva destinos de navegación —la navegación es una sola y está en el
riel— ni texto propio. **Es fija**: se queda en el borde superior del viewport mientras el contenido
scrollea, porque la persona y la bandeja de invitaciones se preguntan desde cualquier altura —y en
pantalla angosta es la única puerta al riel—; por eso su fondo es opaco y sin desenfoque: el
contenido pasa por debajo y no puede leerse a través de ella. **La portada también la lleva
cuando hay sesión**: `HomePage` dibuja `PanelFrame` si la sesión está abierta y el `AppShell`
público si no, así que el marco cambia con la persona y no con la ruta —quien ya está adentro no
aterriza en una portada con otra navegación—. El contenido es el mismo en los dos casos: los
torneos publicados, con su titular. Y el encabezado público **no se suma** al riel: la barra ya
lleva cuenta y bandeja, y la navegación de torneos es el destino *Torneos* del riel. A 390 queda el
avatar y el nombre completo vive en el menú: tres piezas —control, marca y cuenta— no dejan sitio
para un nombre recortado.

**Navegación de torneos (`.site-nav`, `.site-nav__trigger`, `.site-nav__menu`).** La misma píldora
que la entrada de cuenta —icono de copa, la palabra *Torneos*, chevron de 16 px— porque son las dos
piezas de una misma fila, y su menú es la lista de torneos publicados: nombre, categoría y fechas,
un enlace real por torneo. El que se está mirando se marca con el punto neón, el nombre en `accent`
y `aria-current="page"`; los demás reservan el punto vacío para que la lista no cambie de ancho. No
hay un destino «todos los torneos» aparte: la portada ya los muestra y duplicarlo sería dos piezas
para la misma función. `aria-haspopup`/`aria-expanded`, foco al primer destino, Escape, clic afuera
y vuelta al disparador —igual que la entrada de cuenta—; no es `role="menu"` porque no promete el
patrón completo. El menú cuelga del disparador a 22 rem y a 390 se ancla a la ventana (izquierda y
derecha de 20 px) para no salirse por la derecha. Sin torneos publicados lo dice en una frase; no
hay lista vacía ni esqueletos.

**Franja en vivo (`.panel` + fila).** En la ficha pública del torneo, arriba de las pestañas: una
franja por partido en juego —nunca una caja vacía— con el rótulo *En vivo* en `neon`, los equipos,
el marcador, el reloj y la cancha, y toda la fila como enlace a la pantalla del partido. El reloj
**interpola** entre muestras del servidor igual que el tablero, y la misma regla vale para la fila de
la lista de partidos: dos relojes del mismo partido no pueden discrepar en la misma pantalla.

**Entrada de cuenta (`.account-trigger`, `.account-menu`).** Único control de la persona, igual con
sesión y sin ella: el disparador es una píldora con avatar de 32 px, nombre visible y chevron; sin
sesión lleva un icono de persona, el texto *Tu cuenta* y el mismo chevron, y su menú abre con el
bloque de identidad vacío —*Sin sesión* y la frase que explica para qué sirve una cuenta—. En los
dos estados el menú arranca con la fila *Apariencia*.

Con sesión, lo que sigue depende del lugar: en la **barra del área privada** el menú no repite
destinos —el riel ya los tiene a pocos px— y suma *Ajustes* (configuración de la persona, no un
apartado de trabajo) y *Salir*; en el **encabezado** suma además los destinos que ahí no existen
—*Mis torneos* y *Administración* si la sesión es administradora—, porque el encabezado aparece
en las pantallas que no tienen riel y sin ellos no habría puerta al panel. Sin sesión, debajo de
la regla van las dos puertas: *Entrar* y *Crear cuenta*. Duplicar un destino no es una
comodidad: es una decisión que
nadie tomó. `aria-haspopup` y `aria-expanded` en el disparador; el foco entra en el primer
destino, vuelve al disparador con Escape y el menú se cierra al tabular afuera o al hacer clic en otra
parte. La lista es un `ul` de enlaces y botones reales: sin `role="menu"` no se promete el patrón
completo de menús. El nombre del disparador se trunca con elipsis —el completo vive en el `title` y en
el menú— así un nombre largo nunca ensancha la fila. En el área privada el disparador vive al
extremo derecho de la barra, con la píldora de siempre y el desplegable colgando hacia abajo. A 390
la barra lleva control, marca y cuenta: se queda el avatar y el nombre no se dibuja —el completo
sigue en el menú y en el nombre accesible—, la misma decisión que toma el encabezado del sitio.

**Avatar (`.avatar`).** Foto de perfil recortada en círculo, con borde `panel-border` y, cuando no hay
foto, las iniciales del nombre visible sobre el petróleo del sistema: 32 px en el encabezado, 96 px en
el perfil, siempre al doble de densidad. Es decorativo cuando el nombre está al lado (`alt` vacío) y
lleva nombre accesible cuando está solo. La URL se arma al leer desde `profiles.avatar_path`; si la
imagen falla, las iniciales quedan en su lugar sin romper la pantalla.

**Navegación de sección (`.nav-link`).** Destinos dentro de una pantalla —los bloques del panel de
plataforma— en `label` con 44 px de alto. La sección actual no vuelve a encender el neón —el titular
ya es dueño del acento—: se marca con el texto en primer plano y una línea `emerald` de 2 px debajo.

**Riel de navegación (`.panel-rail`, `.panel-nav`).** Una sola navegación para `/panel`,
`/panel/ajustes` y `/admin`: `<nav aria-label>` con una lista real de enlaces, **sin rótulo
visible**: la columna se lee como navegación por su forma y por la marca que la encabeza, y el
`aria-label` del `nav` es lo que la nombra para lectores de pantalla.

Arriba, el **masthead**: la marca —KRONO con el punto dorado, enlace a la portada— en el borde de
la grilla y el control del riel en el extremo derecho del mismo renglón, como el control de una
ventana. La marca nunca se indenta para dejarle lugar al control.

Cada destino es un **renglón completo**, no una palabra suelta: 44 px de alto, icono Lucide de
16 px con `aria-hidden`, sangrado de 8 px hacia cada lado para que el icono caiga en la grilla de
24 px y el fondo llegue hasta el borde. Hover: lavado neutro del 6 % del texto en primer plano.
El apartado actual usa `aria-current="page"`, texto en primer plano, tinte de acento al 13 % y el
icono encendido: en una columna el estado se marca como fila, no con la línea de 2 px que sirve en
una fila horizontal. El neón queda para el titular; el icono activo usa `--rail-active-ink`
(`accent-line` de noche, el verde de tinta de día).

El riel es **solo navegación de trabajo**: *Torneos*, *Equipos* y, si la sesión es
administradora, *Administración*. Nada más cuelga de la columna. *Invitaciones* **no está acá**
—es una bandeja, no una sección con su propio cuerpo de datos—: vive en la barra de arriba, pegada
a la cuenta (ver *Barra del área privada*). Al pie, separada por la regla, va
una sola pieza: ***Ajustes***, con **el mismo tratamiento que los destinos** —`.panel-nav__link`,
`Settings` de Lucide, 44 px, icono y palabra— porque es una fila de la columna, no un botón suelto:
un engranaje solo al pie no se leía como un destino. Minimizado conserva la fila y el texto pasa a
`sr-only`, igual que *Torneos* y *Equipos*, así el nombre accesible no depende del estado del riel.
Es el atajo a la configuración de la
persona —se usa seguido y no merece abrir un menú— y no la reemplaza: la entrada de cuenta de la
barra conserva el suyo, con la apariencia y la salida, porque esos son de la persona y no de la
pantalla. Duplicar el destino es a propósito; duplicar la navegación de trabajo, no. El regreso a la
portada sigue sin ocupar un renglón: lo hace la marca.

En escritorio el riel tiene **dos formas visibles**: expandido (232 px) y **minimizado** (72 px,
solo iconos). Minimizado no es oculto: el riel sigue en el DOM, en el árbol accesible y tabulable,
y las etiquetas se ocultan con `.sr-only`, así el nombre de cada enlace no cambia con el estado; el
`title` da la misma palabra al mouse. En esa forma la marca no entra en 72 px y queda solo el
control, centrado: el regreso a la portada vuelve con el riel expandido. Los renglones se vuelven
cuadrados de 44 px centrados y el apartado actual se marca con el mismo tinte y el icono encendido.
El pie minimizado también entra: el engranaje se centra sobre la columna de iconos y conserva su
regla y sus 44 px.
El ancho que descuenta el contenido cambia con la forma (`--rail-width` / `--rail-compact-width`) y
el cambio de ancho se anima con la misma curva que el resto de las transiciones.

Cerrado —solo en pantalla angosta— el riel sigue en el DOM (`aria-controls` tiene que resolver)
pero sale del árbol accesible y del orden de tabulación (`aria-hidden` + `inert`). Ahí el mismo
riel es `role="dialog"` con `aria-modal="true"` y nombre *Navegación*: el foco entra en el primer
destino, no escapa del overlay y vuelve al botón de la barra al cerrar.

**Control del riel (`.nav-toggle`).** Botón de 44 px con `aria-expanded`, `aria-controls` al `nav`
y el nombre accesible en el `aria-label`, en las rutas con sesión: no está en la portada ni en el
acceso. **Vive dentro del riel**, a la izquierda de la marca en el renglón superior: en escritorio
alterna expandido y minimizado —*Minimizar navegación* / *Expandir navegación*— y cuando el riel
está minimizado es lo único que queda en ese renglón; en pantalla angosta cierra el overlay
—*Ocultar navegación* / *Mostrar navegación*— y, como el riel cerrado no tiene dónde ponerlo, ahí
el botón vuelve a la barra de arriba, a la izquierda de la marca. El icono cambia entre `PanelLeftClose` y
`PanelLeftOpen`, un solo trazo y `aria-hidden`, y se tiñe de `emerald` cuando el riel está
expandido. Sin caja hasta el hover: una caja alrededor del control competiría con los destinos. La
preferencia de escritorio se guarda
(`localStorage`, `expanded` / `compact`, con `open` / `closed` del esquema anterior leídos como los
mismos dos estados) y se lee antes del primer render, así cambiar de apartado no muestra el riel
en una forma para cambiarla después. **Sin preferencia arranca minimizado**: es el estado que deja
el ancho para el trabajo —un plantel o un cuadro de playoff no caben al lado de 232 px de riel— y
las etiquetas quedan a un clic, con el `title` y el nombre accesible intactos. El overlay de
pantalla angosta no se persiste y arranca cerrado, porque un diálogo que se abre solo tapa lo que
la persona vino a ver.

**Iconografía.** [Lucide](https://lucide.dev) (`lucide-react`, licencia ISC). Un solo trazo de
1.5px y `currentColor`, sin excepción. Tamaños: 14px junto a texto de etiqueta, 16px en enlaces y
controles, 20px cuando un icono encabeza un bloque. Los iconos acompañan una palabra, no la
reemplazan: un icono sin etiqueta visible solo se acepta en un control cuyo nombre accesible siga
existiendo (texto oculto o `aria-label`). Nunca emojis,
glifos Unicode ni iconos de dos familias distintas en la misma pantalla. Todo icono puramente
decorativo lleva `aria-hidden`.

## Do's and Don'ts

**Do**

- Componer el titular en bloques de línea y reservar el neón para una sola palabra.
- Rotular un bloque de datos cuando el dato no se explica solo; si el icono y el valor alcanzan,
  alcanzan. El lector tiene que saber qué está mirando en dos segundos, no leer una explicación.
- Usar el dorado una vez por pantalla como detalle premium.
- Verificar cada superficie renderizada a 1440 y a 390 antes de darla por terminada.
- Mantener el foco por teclado y los objetivos táctiles de 44px en toda superficie operativa.
- Decir con un icono lo que una frase explica: si el dato tiene forma conocida (fecha, sede,
  formato, visibilidad), va el icono y el valor, no el rótulo y la oración.
- Escribir la frase más corta que sigue siendo cierta; si se puede quitar, se quita.

**Don't**

- No usar verde neón como fondo extenso, ni texto degradado, ni halos sin dirección.
- No usar `#00ff55` como color de texto sobre fondo claro: ahí el acento es tinta verde y el neón
  queda para la barra, el punto o el relleno.
- No encender el mismo elemento dos veces por superficie: si el titular tiene neón, el control
  activo se atenúa.
- No saturar: si una pantalla ya tiene neón en el titular y en el borde del panel, el botón no
  vuelve a encenderse.
- No reemplazar información por decoración. La legibilidad gana siempre. Un icono sin palabra
  solo cuando su significado es unívoco y el nombre accesible existe.
- No explicar en la pantalla lo que la pantalla ya muestra: si el chip dice *Borrador* y el ojo
  cerrado dice que no es público, no hace falta la oración que lo repite.
- No introducir ilustraciones infantiles, caricaturas, emojis ni iconografía temática ajena al
  hockey subacuático.
- No inventar textos, marcas, cifras ni testimonios. Los datos de demostración se marcan como
  sintéticos.
- No usar una cara del sistema como voz display: las familias se auto-hospedan y son parte del
  sistema.
- No romper la identidad al cambiar de pantalla ni de superficie: verde protagonista, alto
  contraste, tipografía contundente y acabados premium se mantienen siempre; lo que cambia entre
  noche y día es la luz, no el sistema.
