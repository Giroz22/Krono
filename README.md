# Krono

Plataforma de **gestión de torneos**. La primera versión cubre únicamente **hockey subacuático
(UWH)** y codifica el reglamento **CMAS Rules of Play v13.0** (febrero 2025).

Cualquier persona registrada crea un torneo: define formato, canchas y equipos. Los equipos se
inscriben solos desde la página o los carga el organizador. La mesa registra resultados y
sanciones, y el sistema calcula la tabla con los criterios de desempate. El público consulta
fixture, tabla y resultados desde el celular, sin cuenta.

Krono reescribe desde cero la misma idea del proyecto **UWHub**, con otra arquitectura.

## Stack

| Capa | Tecnología |
| --- | --- |
| Frontend | React 19 · TypeScript · Vite · Tailwind CSS v4 · TanStack Router/Query |
| Backend | Supabase: Postgres + RLS · Auth · RPC en SQL · Edge Functions |
| Hosting | GitHub Pages (build estático con GitHub Actions) |
| Tests | pgTAP (`supabase test db`) · Vitest · Playwright |

No hay servidor propio: GitHub Pages solo sirve archivos estáticos, así que la lógica de dominio
vive en la base de datos y se expone por RPC. El detalle y el porqué están en
[`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## Estado

**Fase 0 — configuración, completa y en producción.**

**<https://giroz22.github.io/Krono/>** — portada pública leyendo de la base real (lista vacía).

| Pieza | Dónde |
| --- | --- |
| Proyecto Supabase | `Krono` · ref `zjcfdbviuqqihacwtfeb` (vinculado con `supabase link`) |
| Migraciones | Aplicadas en la nube con `supabase db push` |
| Claves del frontend | Secretos del repo: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (clave *publishable*, pública por diseño) |
| MCP | `.pi/mcp.json`, servidor hospedado, solo backend |
| Deploy | GitHub Actions → Pages, verde |

Pendiente: proveedor de Google en Supabase Auth (requiere credenciales de Google Cloud). Mientras
no esté configurado, la opción **no se muestra** en la interfaz.

## MCP de Supabase

Configurado a nivel de proyecto en `.pi/mcp.json` contra el servidor hospedado, en modo lectura y
**exclusivo del agente backend**. Se autoriza con `/mcp` (OAuth); no hay tokens en el repo.

| Documento | Qué define |
| --- | --- |
| [`docs/PRODUCT.md`](docs/PRODUCT.md) | Usuarios, propósito, posicionamiento, límites y principios. |
| [`docs/SCOPE-V1.md`](docs/SCOPE-V1.md) | Qué entra en la v1, qué no, y las preguntas abiertas. |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | Stack, dónde vive cada cosa, modelo de datos y deploy. |
| [`docs/rules-cmas.md`](docs/rules-cmas.md) | Reglamento CMAS v13 codificado. Normativo. |
| [`DESIGN.md`](DESIGN.md) | Sistema visual **DARK NEON PREMIUM**: paleta, tipografía, profundidad, componentes y las dos superficies (noche / exterior). |
| [`AGENTS.md`](AGENTS.md) | Reglas del repositorio para los agentes. |

## Estructura

```text
frontend/   SPA de React (Vite + Tailwind v4 + TanStack). Se publica en GitHub Pages.
backend/    Supabase: migraciones, RLS, RPC, tests pgTAP y seed.
docs/       Producto, alcance, arquitectura y reglamento.
.agents/    Skills de diseño (Impeccable, Intent).
.pi/        Agentes del equipo y plantillas de prompts.
```

Cada herramienta propia del proyecto usa su carpeta de primer nivel (`mcp/`, `cli/`, …).

## Requisitos

- Node 26 y pnpm 12
- Docker (para el Supabase local; el CLI viene como devDependency de `backend/`)

## Puesta en marcha

```bash
pnpm install
pnpm db:start     # Supabase local: Postgres, Auth y Studio
pnpm db:reset     # migraciones + seed
pnpm db:types     # tipos TypeScript del esquema
pnpm db:push      # migraciones pendientes al Supabase hospedado (requiere `supabase link`)
pnpm schema:check # ¿la base hospedada tiene todo lo que el frontend usa?
pnpm dev          # http://localhost:5173
```

Validación:

```bash
pnpm db:test                                  # pgTAP del backend
pnpm --filter @krono/frontend typecheck       # tipos del frontend
pnpm --filter @krono/frontend test            # Vitest
```

### Variables de entorno del frontend

`frontend/.env.local` (no se versiona) con `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY`. En un
build de Pages se toman de los secretos del repositorio. Sin ellas la portada muestra un aviso en
lugar de romperse.

## Despliegue

`.github/workflows/deploy-frontend.yml` compila `frontend/`, copia `index.html` a `404.html` y
publica en GitHub Pages. El sitio vive en <https://giroz22.github.io/Krono/> y el base path
`/Krono/` se inyecta en build (`VITE_BASE_PATH`), también en el router.

El proyecto Supabase en la nube está vinculado con `supabase link` y los secretos
`VITE_SUPABASE_URL`/`VITE_SUPABASE_ANON_KEY` del repositorio ya están cargados. Las **migraciones no
viajan con el deploy de Pages**: hay que aplicarlas a mano con `pnpm db:push` después de cada
migración nueva. Si la base hospedada queda atrás, el frontend publicado carga pero falla al leer
perfil, torneos y equipos (404 `PGRST205` de tablas que todavía no existen).

Antes de compilar, el workflow corre **el guardia de esquema**
(`scripts/check-schema-contract.mjs`): lee los `.from('…')` y `.rpc('…')` del frontend, pide el
inventario de objetos a la base hospedada (`public.schema_contract()`) y **falla el deploy** si
falta una tabla, una vista o una RPC. Local apunta al Supabase de desarrollo si se le pasan
`SUPABASE_URL`/`SUPABASE_ANON_KEY` o si encuentra `frontend/.env.local`.
## Equipo de agentes

Tres roles con autoridad separada. El orquestador es dueño del alcance y del contrato; los otros
dos implementan.

| Agente | Autoridad | Skills de diseño |
| --- | --- | --- |
| `krono-orchestrator` | Alcance, contratos, prioridades, aceptación final | — |
| `krono-backend-dev` | Esquema Postgres, RLS, RPC, migraciones, Edge Functions, tests | — |
| `krono-frontend-dev` | Interfaz, dirección visual, estrategia UX, verificación en navegador | Impeccable + Intent |

Las skills de diseño están cargadas **solo** en el agente frontend:

- [Impeccable](https://impeccable.style) v4.10.0 — dirección visual, craft, crítica y pulido, con
  verificación en navegador real. Instalada en `.agents/skills/impeccable/`.
- [Intent](https://designwithintent.ai) v1.7.5 — estrategia y razonamiento UX, con sus skills
  especializadas (`journey`, `blueprint`, `specify`, `evaluate`, `organize`, …). Instaladas en
  `.agents/skills/`.

### Cómo se usan

Con [`pi-subagents`](https://www.npmjs.com/package/pi-subagents) declarado en `.pi/settings.json`
(Pi lo instala al arrancar en este proyecto):

```text
subagent({ agent: "krono-backend-dev", task: "<brief>" })
subagent({ agent: "krono-frontend-dev", task: "<brief>" })
```

Sin subagentes disponibles, `/krono [objetivo]` activa el rol del orquestador en la sesión
principal y el trabajo se hace ahí respetando los mismos límites.

## Repositorio

<https://github.com/Giroz22/Krono> (privado) — rama `main`. El despliegue de la SPA va a GitHub
Pages vía GitHub Actions, con Supabase como backend; el workflow todavía no existe.

## Decisiones tomadas

- Krono es un producto nuevo, no una extensión de UWHub. Misma idea, empezada de cero.
- Stack: React en GitHub Pages con Supabase como backend.
- Cualquier persona registrada puede crear un torneo.
- Inscripción de equipos por autoservicio del delegado **y** por carga del organizador.
- Auth con email y contraseña sobre Supabase Auth. Google OAuth está pendiente y no se ofrece en
  la interfaz.
- Criterios de desempate configurables por torneo, en orden de prioridad.
- Reglas de resultado de un partido configurables por etapa: empate válido, alargue, gol de oro.
- La operación de partido en vivo queda para una fase posterior.

## Preguntas abiertas

Cinco decisiones de [`docs/SCOPE-V1.md`](docs/SCOPE-V1.md) siguen abiertas: multi-sede y
multi-categoría, exportación, visibilidad por defecto, datos de jugadores menores y si el desempate
final por sorteo lo ejecuta el sistema.
