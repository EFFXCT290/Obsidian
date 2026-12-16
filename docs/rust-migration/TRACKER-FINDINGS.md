# Hallazgos en el tracker actual (announce / scrape)

Revisión de `api/src/controllers/announceController.ts` y `api/src/announce_features/*` (2026-12-16).

El announce y el scrape los consumen **clientes BitTorrent**, no el frontend, así que corregir su lógica no rompe el contrato con el cliente Next.js. **Decisión de Daniel (2026-12-16): se corrige todo en la versión Rust.** Las correcciones de la columna "Qué hacer en Rust" están aprobadas; si alguna necesita cambiar el esquema de la base, pregunta antes.

Gravedad: 🔴 rompe el funcionamiento, 🟠 comportamiento incorrecto, 🟡 rendimiento o limpieza.

| # | Gravedad | Problema | Dónde | Qué hacer en Rust |
|---|---|---|---|---|
| 1 | 🔴 | **`info_hash` y `peer_id` binarios se corrompen.** Los clientes reales envían 20 bytes percent-encoded (`%12%34%ff...`). El parser de query de Fastify 5 (`fast-querystring`) los decodifica como UTF-8 y los destroza: `info_hash=%12%34%ff%aa%41` llega como `"%12%342.5313225333425667e+29f%aa%41"` (verificado). El announce acaba buscando un hash que no existe. | `announceHandler`, `scrapeHandler` | Parsear la query string cruda a bytes (`percent_encoding::percent_decode`), `info_hash` = 20 bytes -> hex en minúsculas. Guardar `peer_id` de forma que sea reversible a 20 bytes (p. ej. hex, o latin1 como hoy si se decide mantener el formato de la columna; decidir y documentar). |
| 2 | 🔴 | **El ratio nunca se acredita.** `updateUserRatio` se llama *después* del `upsert` del announce, así que el "último announce" que lee es el que se acaba de escribir y el delta es siempre 0. | `announceHandler` + `ratio.ts` | Leer el announce previo antes de escribir, calcular deltas, y escribir announce + incremento del usuario en una transacción. |
| 3 | 🔴 | **Los puntos bonus siempre son 0.** `awardBonusPoints(user.id, 30)` calcula `floor(30 / 60) * bonusPointsPerHour = 0`. | `bonusPoints.ts` | Calcular por tiempo real sembrando (diferencia con el announce anterior) y acumular minutos/fracciones. |
| 4 | 🔴 | **Ghost leeching bloquea a cualquier leecher normal**: si algún announce tiene `downloaded > 0` y ninguno `uploaded > 0`, se rechaza, cosa que pasa en mitad de cualquier descarga. | `checkGhostLeeching` | Redefinir (p. ej. reportar `downloaded` sin haber estado en la lista de peers) o desactivar hasta tener una definición correcta. |
| 5 | 🔴 | **Rechaza announces de evento.** `checkAnnounceRate` exige 300 s entre announces del mismo peer, pero los clientes envían `completed` y `stopped` en cuanto ocurren. | `checkAnnounceRate` | No aplicar el intervalo mínimo a announces con `event` (started/completed/stopped). |
| 6 | 🔴 | **Rechaza clientes reiniciados.** Los contadores `uploaded`/`downloaded` son por sesión del cliente y vuelven a 0 al reiniciar; `checkInvalidStats` lo trata como trampa ("value decreased"). | `checkInvalidStats` | Si el contador baja, tratarlo como nueva sesión (delta = valor actual). |
| 7 | 🟠 | Intervalo fijo `interval: 1800`; ignora `defaultAnnounceInterval` y `minAnnounceInterval` de Config y no envía `min interval`. | `announceHandler` | Usar los valores de Config y enviar `min interval`. |
| 8 | 🟠 | `peers6` compacto escribe la IP como texto UTF-8 en 16 bytes (basura). En modo no compacto `peers6` es una lista de diccionarios, que no es estándar. | `announceHandler` | IPv6 compacto real (16 bytes de `Ipv6Addr` + puerto BE). En modo diccionario, todo en `peers`. |
| 9 | 🟠 | Las comprobaciones anti-cheat (abuso de IP, peer bans) usan `request.ip` (la IP del proxy si lo hay), pero el announce guarda la IP de `extractRealClientIP`. Detrás de un proxy todos los usuarios comparten IP y saltaría el abuso de IP. | `announceHandler` | Usar la IP real en todo; aceptar también el parámetro `ip` / `ipv6` del cliente si se decide. |
| 10 | 🟠 | El scrape usa el hash en hex como clave de `files`; BEP 48 espera los 20 bytes crudos. | `scrapeHandler` | Claves en bytes crudos. |
| 11 | 🟠 | El rate limit HTTP global (500 / 5 min por IP de socket) también se aplica a `/announce`: detrás de un proxy inverso todo el tracker comparte un contador. | `routes/auth.ts` | Excluir `/announce` y `/scrape` del rate limit HTTP. |
| 12 | 🟠 | El límite de hit & run se comprueba *después* de guardar stats, ratio y bonus; un usuario bloqueado sigue sumando. | `announceHandler` | Comprobar antes de escribir. |
| 13 | 🟠 | Varios campos de Config que usa el anti-cheat no existen en el esquema (`cheatingClientPeerIdPrefixes`, `cheatingClientFingerprints`, `maxIpsPerUser`, `maxUsersPerIp`, `announceRateLimit`, `announceRateWindow`, `announceCooldown`), así que siempre valen el default. | `antiCheat.ts` | Mantener los defaults como constantes y documentarlos; añadir columnas solo si Daniel lo pide (sería un cambio de esquema). |
| 14 | 🟠 | El `upsert` por `(torrentId, peerId)` no actualiza `userId`: si otro usuario reutiliza un peer_id, sus stats se asignan al primero. | `announceHandler` | Incluir el usuario en la lógica (rechazar o reasignar). |
| 15 | 🟡 | En cada announce se cargan **todos** los torrents aprobados solo para un log de depuración, y se busca el torrent dos veces. | `announceHandler` | Eliminar. Una sola consulta por `infoHash`. |
| 16 | 🟡 | Muchos `console.log` por announce. | todo | `tracing` a nivel debug. |
| 17 | 🟠 | Fuera del tracker: `GET /torrent/:id/magnet-debug` usa `user.passkey`, que no está en el JWT, así que el magnet sale con `passkey=undefined`. Es un endpoint de depuración. | `routes/torrent.ts` | Leer el passkey de la base o preguntar a Daniel si se elimina. |

## Lo que sí hay que conservar

- Mensajes `failure reason` (los textos exactos están en el código TS) y `Content-Type: text/plain`.
- Peers activos: últimos 30 minutos, sin `stopped`, máximo 50, excluyendo al propio peer, más recientes primero.
- Seeders = `left == 0`, leechers = resto, en la misma ventana de 30 minutos. `downloaded` del scrape = número de announces con `event = completed`.
- Freeleech: no cuenta la descarga.
- Hit & run: registro al `completed`, minutos sembrados acumulados, marca de H&R al parar antes de `requiredSeedingMinutes`, job cada 30 minutos con periodo de gracia `defaultAnnounceInterval`, bloqueo si `count > hitAndRunThreshold`.
- Bloqueo por ratio mínimo (`isUserBelowMinRatio`).
