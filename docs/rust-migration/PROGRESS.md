# Progreso

Actualiza este archivo al final de cada sesión: qué se hizo, qué queda a medias y decisiones nuevas (con fecha y quién decidió).

## Estado actual

- **Paso actual:** 1 (base y contrato).
- **Endpoints nativos en Rust:** 0 de 138 (ver [endpoints.md](endpoints.md)).
- **El crate `api-rs/` aún no existe** salvo `api-rs/tools/` y `api-rs/native-routes.json`.

## Decisiones

| Fecha | Decisión | Quién |
|---|---|---|
| 2026-12-16 | Reescribir todo el backend en Rust, mismos endpoints, misma base. | Daniel |
| 2026-12-16 | Stack: Axum + Tokio + SQLx (ver ARCHITECTURE.md). | Claude, aprobado por Daniel |
| 2026-12-16 | Plan de 4 pasos de PLAN.md. | Daniel |
| 2026-12-16 | El trabajo sigue en una copia local en el PC de Daniel. | Daniel |
| 2026-12-16 | Se corrigen **todos** los bugs de TRACKER-FINDINGS.md en la versión Rust (incluye rate limit por IP real sin `/announce` ni `/scrape`, y arreglar `magnet-debug` leyendo el passkey de la base). | Daniel |
| 2026-12-16 | Usar las últimas versiones estables de todo y minimizar fallos de seguridad: ver [SECURITY.md](SECURITY.md). | Daniel |

## Registro

### 2026-12-16 (Claude, sesión en la nube)

- Revisado el backend: Fastify 5 + Prisma 6, ~8.000 líneas TS, 138 endpoints, 25 modelos.
- Generado el inventario de endpoints (`api-rs/tools/inventory.mjs` -> `endpoints.md`). 116 de 138 aparecen en el código del cliente (búsqueda heurística por URL).
- Verificado ejecutando la API Node: formato de 404 y errores de body de Fastify, mensajes de auth, cabeceras de rate limit (global, también en `/announce`), CORS.
- Encontrados bugs graves en el tracker (TRACKER-FINDINGS.md); el más importante: `info_hash` binario se corrompe al parsear la query, y el ratio nunca se acredita.
- Creada la herramienta de paridad `api-rs/tools/parity/` (probada Node contra Node: 16 casos pasan).
- Daniel aprobó corregir todos los bugs del tracker y pidió últimas versiones estables con mínimos fallos de seguridad. Escrito SECURITY.md con la política y 5 fallos de seguridad del backend Node; el más grave: `/admin/config` no comprueba el rol (S1).
- Siguiente: crear el crate `api-rs/` y la infraestructura del paso 1.
