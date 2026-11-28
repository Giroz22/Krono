# Arquitectura

> Estado: **propuesta de arranque**. El stack todavía no fue confirmado por el usuario (ver
> [`PRODUCT.md`](PRODUCT.md#stack)). Este documento registra la forma que se propone y las
> decisiones que ya están tomadas por diseño, no por implementación.

## Principio rector

El dominio (formato de torneo, fixture, tabla, sanciones) es lógica de servidor. El cliente
renderiza, no calcula. Si la tabla se pudiera calcular distinto en dos dispositivos, hay un bug
de arquitectura, no de frontend.

## Stack propuesto

| Capa | Tecnología | Para qué |
| --- | --- | --- |
| Backend | Python 3.12 + FastAPI | API HTTP, validación con Pydantic |
| ORM | SQLAlchemy 2 async + Alembic | Persistencia y migraciones |
| Base de datos | PostgreSQL 18 | Datos relacionales de torneo |
| Frontend | React 19 + TypeScript + Vite | SPA |
| Routing y datos | TanStack Router + TanStack Query | Rutas tipadas y caché de servidor |
| Estilos | Tailwind CSS v4 | Tokens y utilidades |
| Tests backend | pytest | Dominio y API |
| Tests frontend | Vitest + Playwright | Componentes y verificación visual |

## Módulos

```text
backend/
  app/
    domain/          # reglas puras: formatos, fixture, tabla, sanciones
    api/             # routers, esquemas Pydantic, dependencias
    persistence/     # modelos SQLAlchemy, repositorios
    migrations/      # Alembic
  tests/
    domain/          # una regla por test, citando rules-cmas.md
    api/

frontend/
  src/
    routes/          # rutas tipadas
    features/        # torneo, equipos, fixture, resultados, tabla, sanciones
    components/      # piezas compartidas
    lib/             # cliente de API, i18n, formateo
    styles/          # tokens y capas de Tailwind
```

## Decisiones ya tomadas

1. **El dominio no depende del framework.** `domain/` no importa FastAPI ni SQLAlchemy: recibe
   datos y devuelve resultados. Es la única forma de testear el reglamento sin base de datos.
2. **Errores de dominio tipados.** Un plantel inválido devuelve un error con código estable, no
   un 400 con texto libre. El frontend traduce esos códigos, no parsea mensajes.
3. **El fixture es determinístico.** Misma entrada, mismo calendario. Las semillas aleatorias, si
   existen, se persisten con el torneo.
4. **Estados explícitos.** Un partido y un torneo tienen máquina de estados; no hay booleanos
   `is_finished` repartidos por el esquema.
5. **Tiempo en UTC, presentación en zona local.** Las fechas de torneo se guardan con zona.
6. **API versionada desde el primer endpoint.** `/api/v1`.

## Contrato entre agentes

- El backend publica el contrato (rutas, payloads, códigos de error) en `docs/api/` o en el
  esquema OpenAPI versionado, y el orquestador lo aprueba antes de que el frontend lo consuma.
- El frontend puede avanzar con datos sintéticos marcados como tales mientras el endpoint no
  exista, siempre que respete la forma acordada.
- Ninguna de las dos partes modifica el contrato sin pasar por el orquestador.

## Pendiente de definir

- Estrategia de autenticación y permisos (depende de la pregunta 3 de `SCOPE-V1.md`).
- Política de autorización por recurso (dueño del torneo, staff, delegado, público).
- Estrategia de despliegue y entornos.
- Necesidad real de tiempo real (SSE/WebSocket) para la consulta pública en la v1.
