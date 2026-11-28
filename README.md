# Krono

Plataforma de **gestión de torneos**. La primera versión cubre únicamente **hockey subacuático
(UWH)** y codifica el reglamento **CMAS Rules of Play v13.0** (febrero 2025).

Un organizador arma el torneo completo —equipos, planteles con número de gorro, formato, fixture,
canchas—, la mesa carga resultados y sanciones durante la jornada, y el sistema calcula la tabla
de posiciones con los criterios de desempate del reglamento. El público consulta fixture, tabla y
resultados desde el celular, sin cuenta.

## Estado

Arranque: alcance, producto y equipo de agentes definidos. El código todavía no existe.

| Documento | Qué define |
| --- | --- |
| [`docs/PRODUCT.md`](docs/PRODUCT.md) | Usuarios, propósito, posicionamiento, límites y principios. |
| [`docs/SCOPE-V1.md`](docs/SCOPE-V1.md) | Qué entra en la v1, qué no, y las preguntas abiertas. |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | Stack, módulos y decisiones técnicas. |
| [`docs/rules-cmas.md`](docs/rules-cmas.md) | Reglamento CMAS v13 codificado. Normativo. |
| [`AGENTS.md`](AGENTS.md) | Reglas del repositorio para los agentes. |

## Equipo de agentes

Tres roles con autoridad separada. El orquestador es el dueño del alcance y del contrato; los
otros dos implementan.

| Agente | Autoridad | Skills de diseño |
| --- | --- | --- |
| `krono-orchestrator` | Alcance, contratos, prioridades, aceptación final | — |
| `krono-backend-dev` | Dominio, API, persistencia, migraciones, tests | — |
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

## Preguntas abiertas

Seis decisiones de `docs/SCOPE-V1.md` bloquean la planificación fina (relación con la operación en
vivo, permisos, autenticación, autoservicio de inscripción, multi-sede y exportación). El stack de
`docs/ARCHITECTURE.md` sigue siendo una propuesta hasta que se confirme.
