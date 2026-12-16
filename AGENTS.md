# Obsidian Tracker: instrucciones para agentes (copia de CLAUDE.md, mantener ambas iguales)

BitTorrent tracker privado. `client/` es Next.js 15; `api/` es el backend actual (Fastify + Prisma + PostgreSQL, TypeScript); `api-rs/` es la reescritura en Rust en curso.

## Trabajo en curso: migración del backend a Rust

Antes de tocar nada, lee `docs/rust-migration/README.md`, `docs/rust-migration/PROGRESS.md` y `docs/rust-migration/SECURITY.md`. Ahí están el objetivo, las decisiones tomadas, el plan por pasos y el estado actual.

Reglas:

- Los endpoints de la API Rust deben ser idénticos a los de Node (método, ruta, estado, forma del JSON, mensajes). El código TS de `api/src/` es la especificación; las reglas transversales están en `docs/rust-migration/COMPATIBILITY.md`.
- No cambies el esquema de la base de datos (`api/prisma/schema.prisma`) sin aprobación del dueño.
- La lógica del tracker (announce/scrape) se puede corregir según `docs/rust-migration/TRACKER-FINDINGS.md`, una vez confirmado con el dueño.
- Al portar una ruta: añádela a `api-rs/native-routes.json`, añade un caso a `api-rs/tools/parity/cases.json` y ejecuta `node api-rs/tools/inventory.mjs .`.
- Al terminar una sesión, actualiza `docs/rust-migration/PROGRESS.md`.
- Usa siempre las últimas versiones estables (`cargo add`) y cumple `docs/rust-migration/SECURITY.md`.
- El dueño (Daniel) escribe en español: respóndele en español. Código, identificadores y mensajes de commit en inglés.

## Comandos útiles

- Backend Node: `cd api && npm ci && npx prisma migrate deploy && npx tsx src/index.ts` (puerto 3001).
- Backend Rust: `cd api-rs && cargo run` (ver variables en `docs/rust-migration/DEV-SETUP.md`).
- Paridad: `node api-rs/tools/parity/run.mjs --node http://localhost:3001 --rust http://localhost:3002`.
- Cliente: `cd client && npm ci && npm run dev`.
