# Plan de migración (aprobado por Daniel el 2026-12-16)

Estrategia: **"strangler"**. La API Rust escucha en el puerto público y atiende las rutas que ya tiene portadas; todo lo demás lo reenvía (proxy) a la API Node. Así el cliente Next.js puede apuntar a Rust desde el primer día y la migración avanza ruta a ruta. Cuando no quede nada en Node, se apaga.

Cada paso debería terminar en un PR (o al menos un commit limpio) revisable por separado.

---

## Paso 1: base y contrato

Objetivo: tener el esqueleto de `api-rs/` funcionando, con la infraestructura compartida y la herramienta de paridad.

- [x] Inventario de endpoints (`docs/rust-migration/endpoints.md`, generado por `api-rs/tools/inventory.mjs`).
- [ ] Crear el crate `api-rs/` con la estructura de [ARCHITECTURE.md](ARCHITECTURE.md).
- [ ] Config desde variables de entorno (mismas que `api/env.example`, más `LEGACY_API_URL` y `PORT`).
- [ ] Pool SQLx contra la misma base; helper `get_config()` que crea la fila `Config` id=1 si no existe.
- [ ] Tipo de error común que produce `{"error": "..."}` con el código de estado correcto.
- [ ] Extractores de auth: `AuthUser` (requireAuth), `OptionalUser` (attachUserIfPresent) y `AuthIfNotOpen` (requireAuthIfNotOpen).
- [ ] Extracción de IP real (port de `api/src/utils/ipExtraction.ts`).
- [ ] CORS equivalente a `@fastify/cors`.
- [ ] Rate limit global equivalente (ver COMPATIBILITY.md, sección rate limit).
- [ ] Serialización JSON compatible con JS: fechas ISO con milisegundos y `Z`, números enteros sin `.0`.
- [ ] Proxy de fallback a `LEGACY_API_URL` para rutas no portadas (reenviar método, ruta, query, headers y body; añadir `X-Forwarded-For` con la IP del cliente si no viene).
- [ ] En Node, añadir `trustProxy: process.env.TRUST_PROXY === 'true'` al constructor de Fastify en `api/src/index.ts`, para que su rate limit y sus IPs usen la IP real cuando reciba tráfico del proxy Rust.
- [ ] Rutas triviales nativas: `GET /health`, `GET /config/branding`, `GET /config/registration-mode`, `GET /stats`, `GET /uploads/*` (estático desde `UPLOAD_DIR`).
- [ ] Fallback 404 con el formato de Fastify cuando `LEGACY_API_URL` no está definido.
- [ ] Seguridad desde el inicio: `#![forbid(unsafe_code)]`, `cargo audit` y `cargo deny` limpios, CI con clippy y tests (ver [SECURITY.md](SECURITY.md)).
- [x] Herramienta de paridad: script que lanza la misma petición contra Node (`:3001`) y Rust (`:3002`) y compara estado y JSON (ver DEV-SETUP.md).

**Hecho cuando:** el cliente Next.js funciona entero apuntando a la API Rust (gracias al proxy) y las pruebas de paridad de las rutas nativas pasan.

---

## Paso 2: núcleo del tracker

Objetivo: `GET|POST /announce` y `GET|POST /scrape` nativos en Rust, más el job de hit & run.

- [x] Decidido: se corrigen todos los bugs de [TRACKER-FINDINGS.md](TRACKER-FINDINGS.md).
- [ ] Parseo de la query a partir de los **bytes crudos** (info_hash y peer_id son binarios de 20 bytes).
- [ ] Validación de passkey, usuario activo y torrent aprobado.
- [ ] Anti-cheat: whitelist/blacklist de cliente, fingerprints, cliente tramposo, abuso de IP, tasa de announce, rate limit por usuario con cooldown, stats inválidas, peer bans, ghost leeching.
- [ ] Ratio (con freeleech), puntos bonus, hit & run (actualización en cada announce y job cada 30 minutos de `checkHitAndRunGracePeriod`).
- [ ] Respuesta bencode: `interval`, `min interval`, `complete`, `incomplete`, `peers` (compacto y diccionario), `peers6` compacto correcto.
- [ ] Scrape con varias `info_hash`.
- [ ] Tests de integración con peticiones reales de cliente (bytes binarios percent-encoded), p. ej. capturados de qBittorrent/Transmission.

**Hecho cuando:** un cliente BitTorrent real descarga y sube un torrent de prueba a través del tracker Rust, y el ratio, los puntos y el H&R del usuario se actualizan correctamente.

---

## Paso 3: resto de la API, por módulos

Un PR por bloque. Orden recomendado (de menos a más dependencias):

1. [ ] **Config y stats públicas** (si no quedaron en el paso 1).
2. [ ] **Auth**: register, login, verificación de email, reset de contraseña, profile, rotate passkey. Requiere argon2 compatible con los hashes de Node y envío de email (SMTP desde la fila Config).
3. [ ] **Almacenamiento de archivos**: `services/fileStorageService.ts` (LOCAL / S3 / DB) y `GET /files/:id`.
4. [ ] **Torrents**: upload (multipart, 32 MB, parseo del .torrent, NFO, póster), list, detalle, NFO, votos, download/magnet con token, reescritura del announce con el passkey del usuario.
5. [ ] **Comentarios** (torrents y requests, hilos, votos).
6. [ ] **Categorías y sources** (público y admin, reordenar, mover).
7. [ ] **Requests**, **bookmarks**, **notificaciones**, **anuncios**, **wiki**, **invitaciones**, **preferencias**, **perfil público**, **tags y búsqueda**, **actividad del usuario**, **torrents del usuario**.
8. [ ] **RSS** (`GET /rss/:token`, XML).
9. [ ] **Rangos** (`services/rankService.ts`) y **panel admin** completo (usuarios, peer bans, SMTP, config, torrents, stats, notificaciones).

Para cada endpoint: portar, añadir a `api-rs/native-routes.json`, caso de paridad, regenerar `endpoints.md`.

**Hecho cuando:** `endpoints.md` marca los 138 endpoints como `native` y todas las pruebas de paridad pasan.

---

## Paso 4: cierre

- [ ] Recorrer el cliente Next.js entero contra la API Rust **sin** `LEGACY_API_URL`.
- [ ] Pasar el esquema a migraciones SQLx: generar el SQL base con `npx prisma migrate diff --from-empty --to-schema-datamodel api/prisma/schema.prisma --script` y decidir con Daniel cómo tratar las bases existentes (tabla `_prisma_migrations`).
- [ ] `Dockerfile` multi-stage para `api-rs` y `docker-compose.yml` con Postgres + API + cliente.
- [ ] Actualizar el README principal (arquitectura, instalación, variables de entorno).
- [ ] Eliminar `api/` (o moverlo a una rama de archivo) y el proxy de fallback.
