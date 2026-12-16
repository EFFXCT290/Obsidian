# Arquitectura de `api-rs/`

## Stack

Elegido por Claude con el visto bueno de Daniel. Añade las dependencias con `cargo add` para obtener las versiones actuales.

| Necesidad | Crate | Notas |
|---|---|---|
| Runtime | `tokio` (features `full`) | |
| HTTP | `axum` (+ `axum-extra` si hace falta) | Router, extractores, `Multipart` para subidas. |
| Middleware | `tower`, `tower-http` (`cors`, `trace`, `fs`, `limit`) | `ServeDir` para `/uploads/`, `RequestBodyLimitLayer` de 32 MB. |
| Base de datos | `sqlx` (`postgres`, `runtime-tokio`, `tls-rustls`, `chrono`, `uuid`, `json`) | Consultas con `query!`/`query_as!` para validación en compilación (requiere `DATABASE_URL` o `cargo sqlx prepare`). |
| Serialización | `serde`, `serde_json` | Ver reglas de fechas y números en COMPATIBILITY.md. |
| JWT | `jsonwebtoken` | HS256, mismo `JWT_SECRET`. |
| Contraseñas | `argon2` | Verifica los hashes PHC de node-argon2 (`$argon2id$v=19$m=65536,t=3,p=4$...`). Hashear con esos mismos parámetros. |
| IDs | `uuid` (v4) | Las columnas `id` son `TEXT`, no `uuid`: guardar como `String`. |
| Fechas | `chrono` | Columnas `TIMESTAMP(3)` **sin** zona horaria, en UTC: usar `NaiveDateTime` y tratarlas como UTC. |
| Config | `dotenvy` | Mismas variables que `api/env.example`. |
| Logs | `tracing`, `tracing-subscriber` | No loguear headers con tokens (el Node actual sí lo hace). |
| Proxy de migración | `reqwest` (`rustls-tls`, `stream`) | Solo durante la migración. |
| Email | `lettre` (SMTP, tokio, rustls) | Config SMTP sale de la fila `Config`, no del entorno. |
| S3 | `aws-sdk-s3` + `aws-config` | Credenciales salen de la fila `Config`. |
| Bencode | módulo propio o `bendy` | Para reescribir el `.torrent` hay que conservar **los bytes exactos** del diccionario `info` (el info_hash es su SHA-1). Ver `sha1`. |
| Hash | `sha1`, `hex` | |
| RSS | `quick-xml` | Sustituye a `fast-xml-parser`. |
| Errores | `thiserror` (y `anyhow` en el arranque) | |

## Estructura propuesta

```
api-rs/
├── Cargo.toml
├── native-routes.json        # rutas ya portadas, "METHOD /path" (lo lee tools/inventory.mjs)
├── tools/
│   ├── inventory.mjs         # genera docs/rust-migration/endpoints.md
│   └── parity/               # pruebas de paridad Node vs Rust (por crear)
├── src/
│   ├── main.rs               # arranque: config, pool, router, jobs en segundo plano, listen
│   ├── config.rs             # variables de entorno
│   ├── state.rs              # AppState { db: PgPool, env: EnvConfig, http: reqwest::Client, limiter }
│   ├── error.rs              # AppError -> respuesta JSON {"error": "..."}
│   ├── json.rs               # helpers: fechas ISO con ms, números estilo JS
│   ├── auth/
│   │   ├── jwt.rs            # Claims, sign, verify
│   │   └── extract.rs        # AuthUser, OptionalUser, AuthIfNotOpen
│   ├── http/
│   │   ├── client_ip.rs      # port de utils/ipExtraction.ts
│   │   ├── cors.rs
│   │   ├── rate_limit.rs
│   │   ├── proxy.rs          # fallback a LEGACY_API_URL
│   │   └── not_found.rs      # 404 estilo Fastify
│   ├── db/
│   │   ├── enums.rs          # UserRole, UserStatus, RegMode, StorageType, RequestStatus (#[sqlx(type_name = "...")])
│   │   ├── models.rs         # structs de filas
│   │   └── config_row.rs     # get_config(): fila Config id=1, se crea si falta
│   ├── tracker/              # paso 2
│   │   ├── query.rs          # parseo de query con bytes crudos
│   │   ├── announce.rs
│   │   ├── scrape.rs
│   │   ├── peers.rs
│   │   ├── anticheat.rs
│   │   ├── ratio.rs
│   │   ├── bonus.rs
│   │   ├── hit_and_run.rs    # incluye el job de cada 30 min
│   │   └── bencode.rs
│   ├── services/             # paso 3
│   │   ├── storage.rs        # LOCAL / S3 / DB
│   │   ├── email.rs          # + plantillas de utils/emailTemplates
│   │   ├── notifications.rs
│   │   └── ranks.rs
│   └── routes/               # un archivo por archivo de api/src/routes
│       ├── mod.rs            # monta el Router
│       ├── auth.rs
│       ├── torrent.rs
│       ├── user/…            # un módulo por controller de api/src/controllers/user
│       ├── admin/…           # un módulo por controller de api/src/controllers/admin
│       ├── announce.rs
│       ├── rss.rs
│       ├── stats.rs
│       ├── config.rs
│       └── files.rs
└── tests/                    # tests de integración (con una base de pruebas)
```

## Mapeo TypeScript -> Rust

| TypeScript (`api/src/`) | Rust (`api-rs/src/`) | Líneas TS |
|---|---|---|
| `index.ts` | `main.rs`, `routes/mod.rs` | 112 |
| `middleware/authMiddleware.ts`, `authOrOpenMiddleware.ts` | `auth/extract.rs` | ~60 |
| `middleware/rateLimitMiddleware.ts` + rate limit en `routes/auth.ts` | `http/rate_limit.rs` | |
| `utils/ipExtraction.ts` | `http/client_ip.rs` | 94 |
| `services/configService.ts` | `db/config_row.rs` | 33 |
| `controllers/announceController.ts` + `announce_features/*` | `tracker/*` | 384 + ~770 |
| `controllers/authController.ts` | `routes/auth.rs` (+ avatar y disable en `routes/user`) | 522 |
| `controllers/torrentController.ts` | `routes/torrent.rs` (dividir en submódulos) | 1427 |
| `controllers/commentController.ts` | `routes/comments.rs` | 223 |
| `controllers/configController.ts` | `routes/admin/config.rs` | 51 |
| `controllers/user/*` (15 archivos) | `routes/user/*` | ~1800 |
| `controllers/admin/*` (8 archivos) | `routes/admin/*` | ~1650 |
| `services/fileStorageService.ts` | `services/storage.rs` | 177 |
| `services/notificationService.ts` | `services/notifications.rs` | 86 |
| `services/rankService.ts` | `services/ranks.rs` | 247 |
| `utils/sendEmail.ts`, `utils/emailTemplates/*` | `services/email.rs`, `services/email_templates/*` | ~350 |

## Convenciones

- Un handler Rust por handler TS, con el mismo nombre en snake_case (`listTorrentsHandler` -> `list_torrents`), y un comentario `// Port of api/src/controllers/....ts::listTorrentsHandler`.
- SQL explícito con nombres entre comillas dobles: las tablas y columnas de Prisma son camelCase (`"User"`, `"passwordHash"`).
- Prisma genera en el cliente `@default(uuid())` y `@updatedAt`: en Rust hay que poner `id = Uuid::new_v4().to_string()` y `"updatedAt" = now()` en cada INSERT/UPDATE de modelos que los tengan. `@default(now())` sí lo pone la base.
- Las relaciones `include`/`select` de Prisma devuelven objetos anidados: replica la forma exacta con structs `Serialize` o `json!` (JOINs o consultas separadas; lo importante es la salida).
- Varias operaciones Prisma seguidas no son transaccionales en el Node actual; en Rust usa transacciones donde tenga sentido (no cambia el contrato).
- Puerto por defecto 3001, escuchando en `::` con fallback a `0.0.0.0` si no hay IPv6.
