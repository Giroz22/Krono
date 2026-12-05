# Krono — instrucciones del repositorio

Krono es una plataforma de **gestión de torneos**. La primera versión cubre únicamente
**hockey subacuático (UWH)**. Este archivo lo leen todos los agentes que trabajan en el repo.

Krono es un producto **nuevo** que reescribe la misma idea del proyecto UWHub anterior. Se empieza
de cero: no se copia código de allá ni se hereda su arquitectura.

## Idioma

- Documentación, producto y mensajes al usuario: **español** (rioplatense neutro, sin voseo
  forzado en textos de producto).
- Código, identificadores, nombres de tablas, endpoints, commits y ramas: **inglés**.
- El contenido que ve el usuario final vive en los catálogos de i18n, no incrustado en el código.

## Fuente de verdad del dominio

[`docs/rules-cmas.md`](docs/rules-cmas.md) codifica el reglamento **CMAS Rules of Play v13.0
(febrero 2025)**. Es normativo: si el código y ese documento discrepan, gana el documento y el
código es el bug. Ningún agente inventa reglas de juego, sanciones ni escalados por
reincidencia: se leen de ahí y, cuando el documento no alcanza, se pregunta.

## Mapa del repositorio

| Ruta | Qué contiene |
| --- | --- |
| `docs/PRODUCT.md` | Registro de producto (usuarios, propósito, límites, principios). Lo leen Impeccable e Intent. |
| `DESIGN.md` | Sistema visual DARK NEON PREMIUM: tokens normativos, reglas e **identidad minimalista** (§ *Identidad*). Toda pantalla nueva lo respeta. |
| `docs/SCOPE-V1.md` | Alcance de la primera versión y preguntas abiertas. |
| `docs/rules-cmas.md` | Reglamento CMAS v13 codificado. Normativo. |
| `docs/ARCHITECTURE.md` | Stack, dónde vive cada cosa, modelo de datos y deploy. |
| `.pi/agents/` | Definición de los tres agentes del equipo. |
| `.pi/mcp.json` | Servidor MCP de Supabase. Exclusivo del agente backend. |
| `.agents/skills/` | Skills de diseño: Impeccable e Intent. Solo las usa el agente frontend. |
| `frontend/` | SPA de React (Vite + Tailwind + TanStack). Se publica en GitHub Pages. |
| `backend/` | Backend: `supabase/` con migraciones, políticas RLS, funciones RPC, tests y seed. |
| `.github/workflows/` | Build y deploy a Pages. |

## Convención de carpetas

Cada pieza del producto ocupa su propia carpeta de primer nivel: `frontend/`, `backend/` y, cuando
exista, `mcp/` para un servidor MCP, `cli/` para una herramienta de línea de comandos, etc. Nada
de mezclar capas en una carpeta compartida. Un paquete nuevo se declara en `pnpm-workspace.yaml`
y se vincula con `pnpm --filter`.

## Comandos

| Comando | Qué hace |
| --- | --- |
| `pnpm install` | Instala todo el workspace |
| `pnpm db:start` / `pnpm db:stop` | Levanta o baja el Supabase local (Docker) |
| `pnpm db:reset` | Aplica migraciones + seed desde cero |
| `pnpm db:types` | Regenera `frontend/src/lib/database.types.ts` |
| `pnpm db:test` | Corre los tests pgTAP del backend |
| `pnpm db:push` | Aplica las migraciones pendientes al Supabase **hospedado** (producción) |
| `pnpm schema:check` | Compara lo que el frontend usa contra el Supabase hospedado; falla si falta algo |
| `pnpm db:demo` | Carga cuentas, torneos y equipos sintéticos para mirar la plataforma con datos |
| `pnpm roles:check` | Recorre las cuentas del demo (una por rol, más el anónimo) contra la base y falla si algún rol puede de más o de menos. Requiere `pnpm db:demo` |
| `pnpm dev` | SPA en <http://localhost:5173> |
| `pnpm build` | Build de producción |

## Restricciones innegociables del despliegue

- GitHub Pages sirve **solo estáticos**: no hay servidor, no hay proceso propio, no hay FastAPI.
- Supabase es el backend: Postgres con RLS, auth, RPC y Edge Functions.
- La única clave en el cliente es la `anon`, que es pública. **RLS es el único límite real de
  seguridad**: una tabla nueva sin políticas es un defecto bloqueante, no una tarea pendiente.
- La `service_role` y cualquier secreto viven en Edge Functions o en el entorno local. Nunca en el
  repo, nunca en el build de Pages.
- **Las migraciones no viajan con el deploy de Pages.** Publicar el frontend no toca la base
  hospedada: después de cada migración nueva va `pnpm db:push`. Si la base queda atrás, el sitio
  publicado carga y igual falla al leer perfil, torneos y equipos (`PGRST205` de tablas que no
  existen).
- **El guardia de esquema frena el deploy.** `.github/workflows/deploy-frontend.yml` corre
  `scripts/check-schema-contract.mjs` antes de compilar: el frontend declara lo que necesita con
  sus `.from('…')` y `.rpc('…')`, la base contesta su inventario con `public.schema_contract()` y
  el deploy falla si falta un objeto. Si el guardia se queja, la respuesta es `pnpm db:push`, no
  desactivar el paso.

## Equipo de agentes

Tres roles, un solo dueño del alcance: el orquestador.

| Agente | Archivo | Autoridad |
| --- | --- | --- |
| `krono-orchestrator` | [`.pi/agents/krono-orchestrator.md`](.pi/agents/krono-orchestrator.md) | Alcance, contratos, prioridades, aceptación final. Delega en los otros dos. |
| `krono-backend-dev` | [`.pi/agents/krono-backend-dev.md`](.pi/agents/krono-backend-dev.md) | Dominio, API, persistencia, migraciones, tests de backend. |
| `krono-frontend-dev` | [`.pi/agents/krono-frontend-dev.md`](.pi/agents/krono-frontend-dev.md) | Interfaz, dirección visual, estrategia UX, tests de frontend. |

Reglas de convivencia:

- **Un escritor por directorio.** Backend y frontend nunca editan el mismo árbol a la vez.
- **El contrato va primero.** Esquema, políticas y firmas RPC se acuerdan con el orquestador; los
  tipos generados (`frontend/src/lib/database.types.ts`) son la forma visible del contrato.
- **Nadie cambia el alcance solo.** Si un pedido excede `docs/SCOPE-V1.md`, el agente lo señala
  en vez de implementarlo.
- **Diseño solo en frontend.** Impeccable e Intent están cargados únicamente en
  `krono-frontend-dev`; el backend no opina sobre estética ni el frontend sobre esquema de datos.
- **La identidad manda.** Minimalismo, iconos antes que frases y una sola pieza por función son
  normativos (`DESIGN.md` § *Identidad*). Una pantalla que agrega texto o controles que la regla
  no pide se rechaza en la aceptación, no se "mejora" después.

## Cómo se ejecuta el equipo

Con el paquete `pi-subagents` instalado (ya declarado en `.pi/settings.json`):

```text
subagent({ agent: "krono-backend-dev", task: "<brief>" })
subagent({ agent: "krono-frontend-dev", task: "<brief>" })
```

Cada brief dice: objetivo, rutas relevantes, límite de edición, criterio de éxito, validación y
qué hacer si aparece una decisión no aprobada. Sin eso, el hijo adivina.

Cuando no hay subagentes disponibles, `/krono` activa el rol del orquestador en la sesión
principal y el trabajo se hace en esta sesión respetando los mismos límites.

## MCP de Supabase

Declarado en `.pi/mcp.json` (alcance de proyecto, no de usuario) contra el servidor hospedado
`https://mcp.supabase.com/mcp`, apuntado al proyecto `zjcfdbviuqqihacwtfeb`, con `read_only=true` y
las features `database,docs`.

- **Solo lo usa `krono-backend-dev`.** El orquestador y el frontend lo excluyen explícitamente;
  si necesitan algo del esquema, lo piden o leen las migraciones y los tipos generados.
- Autenticación: `/mcp` en la sesión de Pi y autorizar el servidor por OAuth. No hay token en el
  repo.
- Es de **lectura**. Los cambios de esquema se hacen con migraciones en
  `backend/supabase/migrations/`, nunca con un apply suelto desde el MCP.

## Calidad antes de cerrar

- Backend: `supabase db reset` reproducible desde cero y `supabase test db` en verde. Los datos de
  demostración viven en `backend/supabase/demo.sql` y se cargan con `pnpm db:demo`: nunca en el
  seed, porque los tests cuentan filas.
- Frontend: `pnpm --filter @krono/frontend typecheck` y `test` en verde, y verificación visual en
  navegador real (no basta con "compila"): captura a 1440 y 390 de cada superficie tocada.
- Un cambio sin validación ejecutada se reporta como no verificado, nunca como terminado.
- Permisos: `pnpm roles:check` compara 18 acciones por cada cuenta del demo (180 comprobaciones)
  contra la regla aprobada y sale con código 1 si un rol puede de más o de menos. Después de
  correrlo hay que reponer el demo (`pnpm db:reset && pnpm db:demo`): arranca y pausa partidos.

## Memoria

Las decisiones con fundamento no obvio se persisten en Engram (búsqueda previa al guardado,
`mem_update` sobre el mismo tema). No se guardan credenciales, datos personales ni volcados.
