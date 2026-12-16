// Parity checker: sends the same requests to the Node API and the Rust API
// and compares status codes and JSON bodies (key order ignored).
//
// Usage: node api-rs/tools/parity/run.mjs [--node URL] [--rust URL] [--cases FILE] [--only substring]
// Env:   PARITY_TOKEN  JWT used for cases with "auth": true
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, cur, i, all) => {
    if (cur.startsWith('--')) acc.push([cur.slice(2), all[i + 1]]);
    return acc;
  }, []),
);
const here = path.dirname(fileURLToPath(import.meta.url));
const NODE = args.node ?? 'http://localhost:3001';
const RUST = args.rust ?? 'http://localhost:3002';
const cases = JSON.parse(fs.readFileSync(args.cases ?? path.join(here, 'cases.json'), 'utf8'));
const token = process.env.PARITY_TOKEN;

// Headers that legitimately differ between servers
const IGNORED_HEADERS = new Set(['date', 'connection', 'keep-alive', 'content-length', 'ratelimit-remaining', 'ratelimit-reset', 'transfer-encoding']);
const CHECKED_HEADERS = ['content-type', 'access-control-allow-origin', 'access-control-allow-credentials', 'ratelimit-limit'];

async function call(base, c) {
  const headers = { ...(c.headers ?? {}) };
  if (c.auth) {
    if (!token) throw new Error(`case "${c.name}" needs PARITY_TOKEN`);
    headers.authorization = `Bearer ${token}`;
  }
  let body;
  if (c.body !== undefined) {
    body = typeof c.body === 'string' ? c.body : JSON.stringify(c.body);
    headers['content-type'] ??= 'application/json';
  }
  const res = await fetch(base + c.path, { method: c.method ?? 'GET', headers, body });
  const text = await res.text();
  let json;
  try { json = JSON.parse(text); } catch { json = undefined; }
  const h = {};
  for (const k of CHECKED_HEADERS) if (!IGNORED_HEADERS.has(k)) h[k] = res.headers.get(k);
  return { status: res.status, json, text, headers: h };
}

function strip(value, ignore) {
  if (Array.isArray(value)) return value.map((v) => strip(v, ignore));
  if (value && typeof value === 'object') {
    const out = {};
    for (const k of Object.keys(value).sort()) if (!ignore.includes(k)) out[k] = strip(value[k], ignore);
    return out;
  }
  return value;
}

function diff(a, b, p = '$') {
  if (JSON.stringify(a) === JSON.stringify(b)) return [];
  if (a && b && typeof a === 'object' && typeof b === 'object' && Array.isArray(a) === Array.isArray(b)) {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    return [...keys].flatMap((k) => diff(a[k], b[k], `${p}.${k}`));
  }
  return [`${p}: node=${JSON.stringify(a)} rust=${JSON.stringify(b)}`];
}

let failed = 0;
for (const c of cases) {
  if (args.only && !c.name.includes(args.only)) continue;
  const ignore = c.ignore ?? [];
  if (c.auth && !token) {
    console.log(`skip ${c.name} (set PARITY_TOKEN)`);
    continue;
  }
  try {
    const [n, r] = await Promise.all([call(NODE, c), call(RUST, c)]);
    const problems = [];
    if (n.status !== r.status) problems.push(`status: node=${n.status} rust=${r.status}`);
    for (const k of CHECKED_HEADERS) {
      if ((c.ignoreHeaders ?? []).includes(k)) continue;
      if (n.headers[k] !== r.headers[k]) problems.push(`header ${k}: node=${n.headers[k]} rust=${r.headers[k]}`);
    }
    if (n.json !== undefined || r.json !== undefined) problems.push(...diff(strip(n.json, ignore), strip(r.json, ignore)));
    else if (n.text !== r.text) problems.push('body (non-JSON) differs');
    if (problems.length) {
      failed++;
      console.log(`FAIL ${c.name}\n  ${problems.join('\n  ')}`);
    } else {
      console.log(`ok   ${c.name}`);
    }
  } catch (e) {
    failed++;
    console.log(`ERR  ${c.name}: ${e.message}`);
  }
}
console.log(failed ? `\n${failed} case(s) failed` : '\nall cases passed');
process.exit(failed ? 1 : 0);
