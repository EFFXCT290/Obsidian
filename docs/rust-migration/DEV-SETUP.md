# Entorno de desarrollo

## Requisitos

- Rust estable (`rustup`), Node.js 18+ (22 recomendado), PostgreSQL 16.
- Opcional: `cargo install sqlx-cli --no-default-features --features rustls,postgres` para `cargo sqlx prepare`.

## Base de datos

```bash
# Crear la base (ajusta usuario y contraseña)
createdb obsidian
export DATABASE_URL=postgresql://postgres:postgres@localhost:5432/obsidian

# Aplicar el esquema con Prisma (fuente de verdad durante la migración)
cd api
npm ci
npx prisma migrate deploy
npx prisma generate
npm run prisma:seed   # opcional, datos de ejemplo
```

## API Node (referencia) en :3001

```bash
cd api
cp env.example .env   # y edita DATABASE_URL, JWT_SECRET
npx tsx src/index.ts
```

Nota: `index.ts` escucha en `::` (IPv6). En una máquina sin IPv6 falla con `EAFNOSUPPORT`; cambia temporalmente el host a `0.0.0.0` (o haz que lea `HOST` del entorno).

## API Rust en :3002 durante el desarrollo

```bash
cd api-rs
export DATABASE_URL=... JWT_SECRET=...   # los mismos que Node
export PORT=3002
export LEGACY_API_URL=http://localhost:3001   # proxy para rutas aún no portadas
cargo run
```

Para probar el cliente contra Rust, apunta su URL de API a `http://localhost:3002` (ver `client/env.example`).

## Pruebas de paridad

`api-rs/tools/parity/run.mjs` lanza cada caso de `cases.json` contra las dos APIs y compara código de estado y JSON (ignorando el orden de claves y los campos listados en `ignore`).

```bash
node api-rs/tools/parity/run.mjs --node http://localhost:3001 --rust http://localhost:3002
```

- Usa la **misma base** para las dos APIs y evita casos que escriban si después comparas lecturas que dependen de ellos; para escrituras, crea casos en pareja (crear en Node, comprobar desde Rust y viceversa) o resetea la base entre ejecuciones.
- Para casos autenticados, define `PARITY_TOKEN` (un JWT válido de un usuario de pruebas) y pon `"auth": true` en el caso.

## Inventario de endpoints

```bash
node api-rs/tools/inventory.mjs .   # regenera docs/rust-migration/endpoints.md
```

Añade cada ruta portada a `api-rs/native-routes.json` como `"METHOD /ruta"` (exactamente como en endpoints.md) antes de regenerar.
