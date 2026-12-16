# Política de versiones y seguridad

Decisión de Daniel (2026-12-16): **usar las últimas tecnologías estables disponibles, con los mínimos fallos de seguridad posibles.** Esto es obligatorio para todo el trabajo de la migración.

## Versiones

- **Rust:** última versión estable (`rustup update stable`), edición 2024. Fija la versión mínima en `Cargo.toml` (`rust-version`) y añade `rust-toolchain.toml` con `channel = "stable"`.
- **Crates:** añádelas siempre con `cargo add <crate>` para obtener la última versión estable publicada. Nada de versiones alpha, beta o rc, ni dependencias por git. Comprueba en crates.io o docs.rs que la API que usas es la de la versión instalada (Axum, SQLx y otros han cambiado bastante entre versiones; no te fíes de ejemplos antiguos).
- **`Cargo.lock` se versiona** (es un binario, no una librería).
- **PostgreSQL:** la última versión mayor estable en Docker y en la documentación.
- **Imagen Docker:** build multi-stage, imagen final mínima (`distroless` o `debian:*-slim` actual), usuario sin privilegios.
- **Node y frontend:** fuera del alcance de la reescritura, pero GitHub informa de 153 vulnerabilidades de Dependabot en la rama principal (3 críticas, 80 altas, a 16-12-2026). Proponer a Daniel un paso aparte para actualizar `client/` (Next.js, React) cuando el backend esté terminado.

## Cadena de suministro

- `cargo audit` (RustSec) y `cargo deny check` (advisories, licencias compatibles con AGPL-3.0, crates prohibidos, orígenes) deben pasar limpios. Añade `deny.toml`.
- Solo TLS con `rustls`: sin `openssl` en el árbol de dependencias (`cargo deny` lo puede prohibir).
- Pocas dependencias y bien mantenidas; antes de añadir una crate poco conocida, justifícalo en el PR.
- Dependabot (o Renovate) para `cargo` en `.github/`.
- CI (GitHub Actions): `cargo fmt --check`, `cargo clippy --all-targets -- -D warnings`, `cargo test`, `cargo audit`, `cargo deny check`.

## Código

- `#![forbid(unsafe_code)]` en el crate.
- SQL siempre parametrizado (macros de SQLx); nunca concatenar entradas de usuario en SQL.
- Sin `unwrap()`/`expect()` en rutas de petición: errores con `AppError`. Los mensajes de error al cliente no deben filtrar detalles internos (SQL, rutas del disco, trazas).
- Límites en todo: tamaño de body (32 MB en subidas, mucho menos en JSON), timeouts de petición (`tower_http::timeout`), tamaño de la query del announce, número de `info_hash` por scrape, paginación con máximo.
- Archivos: nunca construir rutas del disco con datos del usuario sin normalizar; impedir path traversal en `/uploads/*`, `/files/:id` y al guardar subidas. Validar tipo y tamaño de imágenes (avatar, póster) y de `.torrent`/NFO.
- Aleatoriedad para tokens, passkeys y códigos: CSPRNG (`rand::rngs::OsRng` o `getrandom`), al menos 128 bits. Comparar tokens secretos en tiempo constante (`subtle`).
- Contraseñas: argon2id con parámetros iguales o más fuertes que los de Node (`m=65536, t=3, p=4`); verificar los hashes existentes.
- JWT: exigir `JWT_SECRET` al arrancar (mínimo 32 bytes) fuera de modo desarrollo; **no** usar el default `changeme-in-production` de Node. Algoritmo fijo HS256 al verificar.
- Logs con `tracing`: nunca registrar contraseñas, tokens, passkeys, cabeceras `Authorization` ni secretos de SMTP/S3.
- Cabeceras de seguridad en las respuestas (`X-Content-Type-Options: nosniff`, `Referrer-Policy`, etc.) y CORS estricto con la lista de `CORS_ORIGIN`.
- Apagado ordenado (graceful shutdown) y health check.

## Fallos de seguridad encontrados en el backend Node (corregir en Rust)

| # | Gravedad | Problema | Qué hacer en Rust |
|---|---|---|---|
| S1 | 🔴 Crítico | `GET /admin/config` y `POST /admin/config` **no comprueban el rol** (`configController.ts`, "Assume admin check is done in middleware", pero solo hay `requireAuth`). Cualquier usuario con sesión puede leer la config completa, incluidas las claves de S3 y la contraseña SMTP, y sobrescribir cualquier campo. | Exigir ADMIN/OWNER/FOUNDER como en `/admin/smtp`. En el update, aceptar solo una lista blanca de campos y validar tipos. El panel `client/app/admin/settings` lee `smtpPass` y `s3SecretAccessKey` para rellenar el formulario, así que enmascararlos obligaría a cambiar el cliente: proponérselo a Daniel como mejora aparte (enviar el secreto solo si se cambia). |
| S2 | 🟠 Alto | El rol y el estado se leen del JWT, que dura 7 días: un usuario degradado, baneado o desactivado mantiene sus permisos hasta que caduca el token. | En cada petición autenticada, cargar `role` y `status` actuales de la base (o con caché corta) y rechazar usuarios no `ACTIVE`. No cambia la forma de las respuestas. |
| S3 | 🟠 Alto | Rate limit por IP del socket: detrás de un proxy no protege nada y bloquea a todos a la vez. | Ya decidido: clave por IP real (ver COMPATIBILITY.md). Usar solo cabeceras de proxy de confianza (configurable), no cualquier `X-Forwarded-For`. |
| S4 | 🟡 Medio | Se loguean todas las cabeceras (incluido el JWT) en cada petición. | No replicar. |
| S5 | 🟡 Medio | `JWT_SECRET` tiene un default público. | Ver regla de JWT arriba. |

Hay ~100 comprobaciones de rol repartidas por los controladores (`role === ...`). Al portar cada handler, verifica que su comprobación de rol existe y es correcta; si falta, añádela y anótalo en esta tabla.
