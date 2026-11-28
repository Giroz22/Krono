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

Definiciones cerradas y documentación de arranque escrita. El código todavía no existe.

| Documento | Qué define |
| --- | --- |
| [`docs/PRODUCT.md`](docs/PRODUCT.md) | Usuarios, propósito, posicionamiento, límites y principios. |
| [`docs/SCOPE-V1.md`](docs/SCOPE-V1.md) | Qué entra en la v1, qué no, y las preguntas abiertas. |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | Stack, dónde vive cada cosa, modelo de datos y deploy. |
| [`docs/rules-cmas.md`](docs/rules-cmas.md) | Reglamento CMAS v13 codificado. Normativo. |
| [`AGENTS.md`](AGENTS.md) | Reglas del repositorio para los agentes. |

## Requisitos

- Node 26 y pnpm
- [Supabase CLI](https://supabase.com/docs/guides/cli) — **pendiente de instalar**
- Docker (para el Supabase local)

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
- Auth con email y contraseña **y** Google, sobre Supabase Auth.
- Criterios de desempate configurables por torneo, en orden de prioridad.
- Reglas de resultado de un partido configurables por etapa: empate válido, alargue, gol de oro.
- La operación de partido en vivo queda para una fase posterior.

## Preguntas abiertas

Cinco decisiones de [`docs/SCOPE-V1.md`](docs/SCOPE-V1.md) siguen abiertas: multi-sede y
multi-categoría, exportación, visibilidad por defecto, datos de jugadores menores y si el desempate
final por sorteo lo ejecuta el sistema.
