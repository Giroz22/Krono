# Arquitectura

> Estado: **decidida el 2026-11-28**. Stack confirmado por el usuario: React en GitHub Pages y
> Supabase como plataforma. Lo que queda abierto está listado al final.

## La restricción que define todo

GitHub Pages sirve **solo archivos estáticos**. No ejecuta Python, no corre un servidor, no
atiende redirecciones del lado del servidor. Por eso el stack original de UWHub
(FastAPI + Postgres propio) **no aplica**: no hay dónde alojarlo.

La consecuencia es la arquitectura:

- **Cliente:** SPA de React compilada a estáticos, publicada en Pages.
- **Datos, auth y lógica:** Supabase (Postgres con RLS, Supabase Auth, Edge Functions).
- **Sin servidor propio.** Todo lo que en UWHub era una capa FastAPI ahora vive en la base de
  datos (funciones SQL expuestas por RPC) o en una Edge Function.

## Stack

| Capa | Tecnología | Rol |
| --- | --- | --- |
| Frontend | React 19 + TypeScript + Vite | SPA |
| Rutas y datos | TanStack Router + TanStack Query | Rutas tipadas y caché de servidor |
| Estilos | Tailwind CSS v4 | Tokens y utilidades |
| Cliente de datos | `@supabase/supabase-js` | Auth, queries y RPC |
| Base de datos | Supabase Postgres | Única fuente de verdad |
| Autorización | RLS + funciones `security definer` | Permisos reales, no cosméticos |
| Lógica de dominio | Funciones SQL/RPC, vistas, triggers | Cálculos compartidos por todos |
| Secretos e integraciones | Supabase Edge Functions (Deno) | Lo que no puede estar en el cliente |
| Hosting | GitHub Pages + Actions | Build estático |
| Migraciones | Supabase CLI | Esquema versionado |
| Tests | pgTAP (`supabase test db`) + Vitest + Playwright | Dominio, componentes, flujos |

## Estructura

```text
frontend/
  src/
    routes/          # rutas tipadas (TanStack Router)
    features/        # tournaments, teams, rosters, registrations, fixtures, standings
    components/      # piezas compartidas
    lib/             # cliente Supabase, tips generados, i18n, formateo
    styles/          # tokens y capas de Tailwind
  e2e/               # Playwright

backend/
  supabase/
    migrations/      # esquema, políticas RLS, funciones, catálogo de sanciones
    functions/       # Edge Functions (Deno)
    tests/           # pgTAP sobre el dominio
    seed.sql         # datos sintéticos, marcados como tales
    config.toml

.github/workflows/   # build y deploy a Pages
docs/
```

Cada herramienta propia del proyecto ocupa su carpeta de primer nivel (`mcp/`, `cli/`, …). El CLI de
Supabase vive como devDependency de `backend/`, así que todos los comandos de base de datos corren
con la versión fijada del repo, no con una instalación global.

## Dónde vive cada cosa

Esta tabla es la regla de decisión. Si una pieza no encaja en ninguna fila, es una pregunta para
el orquestador, no una improvisación.

| Necesidad | Dónde va | Por qué |
| --- | --- | --- |
| Validación de una regla del reglamento (plantel máximo, gorro único, estado de sanción) | Constraint / trigger / función SQL | Debe valer igual para el organizador, el delegado y la API |
| Cálculo de tabla y desempates | Vista o función SQL que lee la configuración del torneo | Nadie puede calcular distinto en otro dispositivo |
| Criterios de desempate y regla de resultado de un partido | Filas de configuración por torneo y por etapa | Agregar una variante es un dato nuevo, no una migración |
| Generación de fixture | Función SQL transaccional (RPC) | Una sola escritura consistente, determinística |
| Registro de resultado + impacto en tabla | Función SQL transaccional (RPC) | O entra todo o no entra nada |
| Alta de inscripción con aprobación | Función SQL (RPC) | Permisos y estado en la misma transacción |
| Textos, formateo, estados de carga | Cliente | Es presentación |
| Envío de email, integración externa, secreto | Edge Function | No puede estar en el bundle público |
| Datos de demostración | `supabase/seed.sql` | Marcados como sintéticos |

Lo que el cliente calcula es presentación; lo que decide un resultado se calcula en la base.

## Modelo de datos (borrador)

```text
profiles            (id → auth.users, display_name, locale)
platform_admins     (profile_id → profiles, granted_by → profiles, granted_at)
admin_audit_log     (id, actor_id → profiles, action, target_kind, target_id, detail, created_at)
tournaments         (id, slug, name, category, format, status, is_public,
                     owner_id → profiles, start_date, end_date, venue,
                     squad_max, lineup_max, self_registration, ruleset)
tournament_staff    (tournament_id, profile_id, role: admin|scorer|registrar)
ranking_rules       (tournament_id, position, criterion)  -- puntos, dif_goles, goles_favor, ...
courts              (id, tournament_id, name)
groups              (id, tournament_id, name)
stages              (id, tournament_id, phase, result_rule, ranking_rules_id...)
teams               (id, tournament_id, name, club, delegate_id → profiles)
registrations       (id, tournament_id, team_id, status: pending|approved|rejected,
                     source: self|admin, requested_by, decided_by, decided_at)
players             (id, team_id, first_name, last_name, cap_number, role, status)
matches             (id, tournament_id, group_id, stage_id, court_id,
                     home_team_id, away_team_id, white_side, scheduled_at, status,
                     home_score, away_score, result_rule)  -- snapshot de la regla aplicada
                     -- white_side: lado con gorros blancos (home|away); el otro viste negro
sanctions           (id, tournament_id, match_id, player_id, team_id,
                     offense_code, occurrence, duration_minutes, status)
offenses            (code, name_key, first_accidental, ... )   -- catálogo 17.7.1
```

## Configuración como dato, no como código

Dos cosas que en otros sistemas terminan como `if` repartidos y acá son **filas**:

- **Orden de desempate** (`ranking_rules`): lista ordenada de criterios por torneo. La función de
  tabla los aplica en orden. Soportados: puntos, diferencia de goles, goles a favor, goles en
  contra, head-to-head, sorteo con semilla persistida.
- **Regla de resultado** (`stages.result_rule`): `draw_allowed`, `overtime_then_sudden_death`,
  `golden_goal`, `draw_then_extra`. Se elige por etapa y se **copia al partido** (`matches.result_rule`)
  para que un resultado histórico se recalcule con la regla que regía ese día.

Agregar una variante nueva = insertar un código en el catálogo + extender la función de cálculo con
su test. Nunca un `case` suelto en el cliente.

Nota de dominio: `golden_goal` (muerte súbita) y el alargue están en el reglamento (14.2.4–14.2.5).
Cualquier definición que no esté ahí —penales, puntos extra— es una extensión de producto y se
registra como tal antes de implementarse.

Invariantes que viven en la base:

- `players.cap_number` único por equipo.
- `players` habilitados por equipo no supera `tournaments.squad_max` (12 según regla 3.1.1).
- La convocatoria de un partido no supera `lineup_max` (10) ni 6 en el agua.
- Una sanción activa deja al jugador fuera del plantel disponible del partido.
- `matches` de una misma cancha no se solapan en horario.
- El estado de un partido y de un torneo sigue su máquina de estados; nada de booleanos sueltos.

## Autorización

La clave `anon` viaja en el bundle público: **cualquiera puede leerla**. Por eso el límite de
seguridad es RLS, y una política faltante es una fuga de datos, no un detalle.

- RLS activo en **todas** las tablas del esquema público, sin excepción. Una tabla nueva sin
  política se considera un defecto bloqueante.
- El rol público (`anon`) lee solo torneos `is_public` y no `draft`: fixture, resultados, tabla,
  equipos y planteles visibles. Un torneo privado no es invisible para quien participa: el staff,
  la delegada y las jugadoras invitadas lo leen completo, con su fixture y sus planteles.
- El estado del torneo y su visibilidad son ejes separados: el estado recorre el ciclo de vida
  (`set_tournament_status`, con transiciones validadas) y la visibilidad es un interruptor
  (`set_tournament_public`). Publicar no toca la visibilidad ni al revés.
- El dueño del torneo administra su torneo; el staff escribe solo donde su rol lo permite
  (`scorer` resultados y sanciones, `registrar` equipos y planteles).
- El delegado edita el plantel de su propio equipo, y solo mientras el torneo no esté cerrado.
- La autenticación se resuelve con Supabase Auth con email y contraseña. Google OAuth está
  **pendiente**: el proveedor no está habilitado en el proyecto y el frontend no muestra la opción
  (decisión del usuario, 5/12). Cuando se habilite —credenciales en Google Cloud y el proveedor en
  Supabase— la identidad se une por el email verificado y el perfil lo sigue creando el trigger
  `on_auth_user_created`: la identidad vive en `auth.users` y `profiles` la extiende.
- Las políticas se apoyan en funciones auxiliares (`app.is_tournament_admin(tournament_id)`,
  `app.can_score(tournament_id)`, `app.is_platform_admin()`) para que la regla exista en un solo
  lugar.
- **Administrador de plataforma**: rol global, en `platform_admins`. Escribe solo por RPC
  `security definer` que verifican `app.is_platform_admin()` y registran en `admin_audit_log`;
  las tablas de auditoría y de administradores no aceptan escritura directa del cliente.
- Las vistas del esquema público se declaran `security_invoker = true` para que la RLS de las
  tablas de abajo siga siendo el límite real.
- La `service_role` key nunca entra al cliente, ni al build de Pages, ni a un repositorio.

## Contrato entre backend y frontend

El contrato no es un documento aparte: es el **esquema** y la **firma de las funciones**.

1. El backend escribe la migración (tablas, políticas, funciones RPC con parámetros y retorno
   tipados).
2. Se regeneran los tipos TypeScript (`supabase gen types typescript`) y se commitean en
   `frontend/src/lib/database.types.ts`.
3. El frontend consume tablas y RPC tipadas. Si el tipo no existe, la pantalla no se escribe.
4. Cambiar una firma sin regenerar los tipos rompe el build a propósito: es el aviso.

## Deploy

```text
push a main
  └─ GitHub Actions (.github/workflows/deploy-frontend.yml)
       ├─ node scripts/check-schema-contract.mjs   (guardia de esquema: frena si la base está atrás)
       ├─ pnpm install --frozen-lockfile
       ├─ tests del frontend
       ├─ vite build con VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, VITE_BASE_PATH
       ├─ copia dist/index.html a dist/404.html   (fallback de SPA en Pages)
       └─ deploy a GitHub Pages
```

- **El guardia de esquema corre antes de compilar.** Lee los `.from('…')` y `.rpc('…')` del
  frontend, pide el inventario a la base hospedada con `public.schema_contract()` y falla el deploy
  si falta una tabla, una vista o una RPC. Publicar el frontend no aplica migraciones, así que este
  paso es lo que evita publicar un sitio que carga y falla al leer (`404 PGRST205`).

- El base path se inyecta en build con `VITE_BASE_PATH=/<repo>/`, no se hardcodea en el código.
- `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` son **secretos del repositorio** en GitHub (ya
  cargados: proyecto `Krono`, ref `zjcfdbviuqqihacwtfeb`, clave *publishable*). Un build sin ellos
  no rompe: la portada muestra el aviso "todavía no está conectado a su base de datos".
- Solo variables públicas en el build. Cualquier cosa que parezca secreta va a una Edge Function.
- Las migraciones se aplican con `supabase db push` desde el entorno local o un workflow manual,
  nunca automáticamente desde un push a `main` en la v1.
- **Requisito de plan:** GitHub Pages en repositorios **privados** requiere un plan pago. Con
  cuenta gratuita, el repositorio tiene que ser público para publicar el sitio.

## Desarrollo local

```bash
pnpm install
pnpm db:start           # Postgres, Auth y Studio locales (Docker)
pnpm db:reset           # migraciones + seed sintético
pnpm db:types           # tipos TypeScript para el cliente
pnpm dev                # SPA contra el Supabase local
```

El CLI de Supabase es una devDependency de `backend/` (versión fijada en el repo); no hace falta
instalarlo global. El estado del stack local se consulta con `pnpm --filter @krono/backend status`.

## Riesgos aceptados

- **Sin servidor:** quedamos atados a las capacidades de Supabase. Un cálculo muy pesado o un
  cron complejo termina en Edge Functions o no se hace.
- **Cuotas:** el plan gratuito de Supabase pausa proyectos por inactividad; un torneo en curso
  necesita un proyecto activo.
- **Pages:** no hay redirecciones del servidor ni headers personalizados; el fallback de SPA y la
  caché se resuelven en el build.
- **Cliente público:** toda validación del frontend es cosmética. La que vale está en la base.

## Pendiente de definir

- Proyectos de Supabase: uno solo con entornos por rama, o proyectos separados para dev y prod.
- Estrategia de i18n (catálogo en JSON en el cliente; sin dependencia de servidor).
- Política de datos personales de jugadores menores.
- Si el desempate final por sorteo lo ejecuta el sistema (semilla persistida y auditable) o lo
  decide el organizador a mano.
- Multi-sede y multi-categoría simultánea.
