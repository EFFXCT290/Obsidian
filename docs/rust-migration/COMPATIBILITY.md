# Compatibilidad con el backend Node

Todo lo de este documento se comprobó contra el código o ejecutando la API Node en local (2026-12-16). Si encuentras una diferencia, manda el comportamiento de Node: corrige este documento.

## Rutas y respuestas

- 138 endpoints, listados en [endpoints.md](endpoints.md). Mismos métodos, rutas y parámetros (`:id`, `:slug`, `:title`, `:token`, `:code`, `:username`, `:tag`, `:commentId`, `:torrentId`, `:sourceId`).
- Ojo con el orden: `/admin/ranks/status` va antes que `/admin/ranks/:id`; `/user/rss-token`, `/user/torrents`, etc. conviven con `/user/:username`. En Axum las rutas estáticas ganan a las paramétricas, pero comprueba cada caso.
- Errores de handler: casi siempre `{"error": "mensaje"}` con el código de estado del handler. Algunos usan otra forma (p. ej. `/stats` devuelve `500 {"error": true, "message": "Failed to fetch site statistics"}`). **Copia los textos exactos** del handler TS.
- Respuestas de éxito: misma forma y mismos nombres de campos. El orden de las claves no importa.

## Errores genéricos de Fastify (replicar)

- Ruta inexistente: `404 {"message":"Route GET:/nope not found","error":"Not Found","statusCode":404}` (método y ruta reales).
- Body JSON vacío con `content-type: application/json`: `400 {"statusCode":400,"code":"FST_ERR_CTP_EMPTY_JSON_BODY","error":"Bad Request","message":"Body cannot be empty when content-type is set to 'application/json'"}`.
- Body JSON inválido: `400 {"statusCode":400,"code":"FST_ERR_CTP_INVALID_JSON_BODY","error":"Bad Request","message":"Body is not valid JSON but content-type is set to 'application/json'"}`.
- Los handlers leen el body como `any`: campos ausentes o de tipo inesperado no dan 400 automático, lo deciden los propios handlers. En Rust, extrae el body como `serde_json::Value` u `Option<T>` en cada campo para no rechazar peticiones que Node acepta.

## Autenticación

- Header `Authorization: Bearer <jwt>`.
- Sin header o sin prefijo `Bearer `: `401 {"error":"Missing or invalid Authorization header."}`.
- Token inválido o caducado: `401 {"error":"Invalid or expired token."}`.
- JWT HS256 firmado con `JWT_SECRET` (por defecto `changeme-in-production`), caduca a los 7 días. Payload: `{ id, email, username, role, emailVerified, iat, exp }`. **No incluye `passkey`.**
- `jsonwebtoken` de Node acepta HS256/HS384/HS512, no aplica margen (leeway 0) y no exige `exp`. Configura `Validation` igual (`leeway = 0`, `required_spec_claims` vacío).
- Los handlers usan los datos del JWT (`request.user.id`, `role`...) sin releer la base salvo donde lo hace el TS. Replica eso: el rol que vale es el del token.
- `requireAuthIfNotOpen`: lee la fila Config en cada petición; si `registrationMode == OPEN` la auth es opcional (token inválido se ignora); si no, actúa como `requireAuth`.
- Login: busca por `email` o, si no viene, por `username`; usuarios no `ACTIVE` reciben `403 {"error":"Account is not active."}`.

## Contraseñas

- node-argon2 por defecto: argon2id, `m=65536, t=3, p=4`, salida PHC. El crate `argon2` verifica estos hashes; para hashear usa los mismos parámetros.

## Rate limit (comportamiento actual, verificado)

- `@fastify/rate-limit` se registra en `routes/auth.ts` pero, por cómo funciona el plugin, se aplica a **todas** las rutas registradas después (todas menos `/health`), incluido `/announce`.
- Límite: 500 peticiones por ventana de 5 minutos, clave = IP del socket (`request.ip`, sin `trustProxy`).
- Cabeceras en cada respuesta: `ratelimit-limit: 500`, `ratelimit-remaining: N`, `ratelimit-reset: <segundos>`. En 429 además `retry-after`.
- Cuerpo del 429: `{"statusCode":429,"error":"Too Many Requests","message":"Too many authentication attempts. Please try again later.","retryAfter":<segundos>}`.
- Detrás de un proxy inverso todos los usuarios compartirían el mismo contador. **Decidido (Daniel, 2026-12-16):** en Rust, mismas cabeceras y mismo cuerpo 429, pero clave por IP real (con `client_ip.rs`) y sin aplicar a `/announce` ni `/scrape` (el tracker ya tiene su propio control).

## CORS (verificado)

- Orígenes: `CORS_ORIGIN` separado por comas; si está vacío, `http://localhost:3000` y `http://127.0.0.1:3000`.
- Preflight: `204`, `access-control-allow-origin: <origen>`, `access-control-allow-credentials: true`, `access-control-allow-methods: GET, POST, PUT, DELETE, PATCH, OPTIONS, HEAD`, `access-control-allow-headers:` lo que pida `Access-Control-Request-Headers`, `vary: Origin, Access-Control-Request-Headers`.
- Respuestas normales: `vary: Origin`, `access-control-allow-credentials: true` y `access-control-allow-origin` si el origen está permitido.

## JSON: fechas y números

- Fechas (`DateTime` de Prisma): ISO 8601 en UTC **con milisegundos y `Z`**, p. ej. `"2025-07-15T02:59:15.123Z"`. El `Serialize` por defecto de chrono no da ese formato: usa un serializador propio (`%Y-%m-%dT%H:%M:%S%.3fZ`).
- Números: JS no distingue enteros de flotantes. `serde_json` escribe `f64` enteros como `2.0`; Node escribe `2`. Usa un helper que convierta los `f64` con parte decimal cero a entero (por debajo de 1e21).
- `BigInt` (`upload`, `download`, `size`, `uploaded`...): `JSON.stringify` no admite BigInt, así que cada handler lo convierte a mano, unas veces con `.toString()` (string) y otras con `Number()` (número). Mira el handler y respeta el tipo.
- `/stats` -> `totalUploadFormatted`: `parseFloat(value.toFixed(1))` con unidades `b, kb, mb, gb, tb, pb` y `"0 mb"` si es cero. `toFixed` redondea los empates hacia arriba (1.25 -> 1.3), no al par.

## Base de datos

- PostgreSQL, esquema definido por `api/prisma/schema.prisma` y `api/prisma/migrations/`. No cambiarlo durante la migración.
- IDs `TEXT` con UUID v4 generado en la aplicación. `createdAt` tiene default en la base, `updatedAt` no.
- Enums nativos de Postgres: `"UserRole"` (USER, MOD, ADMIN, OWNER, FOUNDER), `"UserStatus"`, `"RegMode"`, `"StorageType"` (LOCAL, S3, DB), `"RequestStatus"`.
- Arrays `TEXT[]` (`tags`, `whitelistedClients`, ...).
- Fila `Config` única con `id = 1`; si no existe, `getConfig()` la crea con los defaults de la base (`INSERT INTO "Config" DEFAULT VALUES`).
- `findFirst` sin `orderBy` en Prisma no tiene orden definido; si un test de paridad depende de ello, añade un orden estable en ambos lados.

## Otros

- `GET /health` -> `{"status":"ok"}` (sin rate limit).
- `/uploads/*`: estáticos desde `UPLOAD_DIR` (por defecto `./uploads`, relativo al directorio de trabajo).
- Multipart: tamaño máximo por archivo 32 MB.
- URLs absolutas (announce, magnet, descargas): se construyen con `API_BASE_URL` o con `x-forwarded-proto` + `host` según el handler; revisa cada uno.
- Job en segundo plano: `checkHitAndRunGracePeriod()` cada 30 minutos desde el arranque.
- El Node actual loguea headers completos (incluidos tokens) en cada petición. No replicar.

## Excepciones aprobadas al contrato

No cambian rutas ni formas de respuesta del frontend, pero sí el comportamiento:

- Todo lo de [TRACKER-FINDINGS.md](TRACKER-FINDINGS.md).
- Rate limit por IP real y sin `/announce` ni `/scrape` (ver arriba).
- Endurecimientos de [SECURITY.md](SECURITY.md) que solo afectan a peticiones maliciosas o inválidas (p. ej. límites de tamaño, validación de entradas). Si uno cambiaría una respuesta que el cliente Next.js usa, pregunta antes.
