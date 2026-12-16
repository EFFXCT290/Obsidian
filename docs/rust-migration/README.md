# Migración del backend a Rust: empieza aquí

Este directorio contiene todo lo necesario para que una persona o un agente de IA continúe la reescritura del backend de Obsidian Tracker (`api/`, Fastify + Prisma + TypeScript) a Rust (`api-rs/`).

## Objetivo

Reescribir **todo** el backend en Rust manteniendo **exactamente los mismos endpoints** (método, ruta, códigos de estado, forma del JSON y mensajes de error), de modo que el cliente Next.js (`client/`) funcione sin cambios contra la nueva API.

## Decisiones ya tomadas (no volver a discutirlas)

| Tema | Decisión |
|---|---|
| Alcance | Todo el backend, no solo el tracker. |
| Contrato | Mismos 138 endpoints, misma base de datos PostgreSQL y mismo esquema. |
| Stack | Axum + Tokio + SQLx (ver [ARCHITECTURE.md](ARCHITECTURE.md)). |
| Despliegue | Hoy no corre en ningún sitio: no hay restricciones de downtime ni de migración de datos en producción. |
| Dónde se trabaja | En una copia local del repo en el PC del dueño (Daniel). |
| Versiones y seguridad | Últimas versiones estables de todo y mínimos fallos de seguridad posibles (ver [SECURITY.md](SECURITY.md)). |
| Bugs del tracker | Se corrigen todos los de TRACKER-FINDINGS.md. |
| Idioma | Daniel escribe en español: responderle en español. Código, identificadores y commits en inglés. |

## Documentos

| Archivo | Para qué sirve |
|---|---|
| [PLAN.md](PLAN.md) | Los 4 pasos acordados, con tareas y criterios de aceptación. **Lee esto para saber qué hacer.** |
| [PROGRESS.md](PROGRESS.md) | Estado actual y registro de avances. **Actualízalo al terminar cada sesión.** |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Stack, estructura del crate, mapeo de módulos TS a Rust y convenciones. |
| [COMPATIBILITY.md](COMPATIBILITY.md) | Comportamientos del backend Node que hay que replicar al pie de la letra (JWT, errores, fechas, números, rate limit, CORS...). |
| [TRACKER-FINDINGS.md](TRACKER-FINDINGS.md) | Bugs encontrados en el announce/scrape actual y cómo corregirlos en Rust (aprobado). **Leer antes del paso 2.** |
| [SECURITY.md](SECURITY.md) | Política de versiones, dependencias y seguridad. **Obligatoria.** |
| [DEV-SETUP.md](DEV-SETUP.md) | Cómo levantar Postgres, la API Node y la API Rust en local para comparar. |
| [endpoints.md](endpoints.md) | Inventario generado de los 138 endpoints, con auth, handler, uso desde el cliente y estado en Rust. |

## Cómo continuar (checklist para un agente nuevo)

1. Lee este README, [PROGRESS.md](PROGRESS.md) y el paso actual de [PLAN.md](PLAN.md).
2. Levanta el entorno con [DEV-SETUP.md](DEV-SETUP.md).
3. Antes de portar un endpoint, lee su handler en `api/src/controllers/...` y las reglas de [COMPATIBILITY.md](COMPATIBILITY.md).
4. Al portar un endpoint: añádelo a `api-rs/native-routes.json`, escribe su caso de paridad y regenera el inventario (`node api-rs/tools/inventory.mjs .`).
5. Al terminar la sesión: actualiza [PROGRESS.md](PROGRESS.md) con lo hecho, lo pendiente y cualquier decisión nueva.

## Reglas de oro

- **El código TypeScript es la especificación.** Si un documento y el código no coinciden, manda el código (y corrige el documento).
- **Nada de cambios en el contrato HTTP** salvo que Daniel lo apruebe explícitamente. La lógica interna del tracker sí se puede corregir (ver TRACKER-FINDINGS.md), porque la consumen clientes BitTorrent, no el frontend.
- **No modificar el esquema de la base de datos** durante la migración. Prisma (`api/prisma/schema.prisma`) sigue siendo la fuente de verdad hasta el paso 4.
- Mantén la API Node funcionando hasta el final: se usa como referencia para las pruebas de paridad.
