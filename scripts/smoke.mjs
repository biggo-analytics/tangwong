#!/usr/bin/env node
/**
 * Read-only smoke test for a deployed TangWong (production or a pull request preview).
 *
 *   node scripts/smoke.mjs <base-url> [--expect-tag <git-sha>] [--expect-id <id>] [--report <file>] [--dist apps/web/dist] [--wait 120]
 *
 * - Waits until /api/health answers ok and, with --expect-tag, until the Worker version tag equals the commit
 *   (a fresh deploy takes a few seconds to reach every location).
 * - Checks that the page, its assets, the PWA files and a few GET endpoints answer, and that the security headers
 *   are there. With --dist, the served page must reference the same hashed assets as that local build (it waits
 *   while an older build still answers).
 * - Only GET requests, no cookies kept, nothing is created, so it is safe to run against production at any time.
 *
 * Exit code 0 = every check passed. Used by .github/workflows/ci.yml (after deploy) and preview.yml.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    'expect-tag': { type: 'string' },
    'expect-id': { type: 'string' },
    report: { type: 'string' },
    dist: { type: 'string' },
    wait: { type: 'string', default: '120' },
  },
});

const base = positionals[0]?.replace(/\/+$/, '');
if (!base || !/^https?:\/\//.test(base)) {
  console.error(
    'usage: node scripts/smoke.mjs <base-url> [--expect-tag <sha>] [--expect-id <id>] [--report <file>] [--dist apps/web/dist] [--wait 120]',
  );
  process.exit(2);
}
const expectId = values['expect-id'];
const expectTag = values['expect-tag'];
const waitMs = Number(values.wait) * 1000;
const UA = { 'User-Agent': 'tangwong-smoke/1' };

// Automation may act only on reproducible failures of served web content.
// Transport errors, throttling, server failures and unverified releases require operator review.
let version = null;
const defects = [];
let failed = 0;
const pass = (name, detail = '') => console.log(`✓ ${name}${detail ? ` (${detail})` : ''}`);
const fail = (name, detail, webDefect = false) => {
  if (webDefect) defects.push(name);
  failed++;
  console.log(`✗ ${name}: ${detail}`);
};

async function get(path) {
  const res = await fetch(base + path, { headers: UA, redirect: 'manual', signal: AbortSignal.timeout(15_000) });
  const body = await res.text();
  return { res, body };
}

function json(body) {
  try {
    return JSON.parse(body);
  } catch {
    return undefined;
  }
}

/** 1. Health, and the right version. Retries while the new version spreads. */
async function health() {
  const deadline = Date.now() + waitMs;
  let last = 'no answer';
  for (let attempt = 1; ; attempt++) {
    try {
      const { res, body } = await get('/api/health');
      const h = json(body);
      if (res.status === 200 && h?.ok === true) {
        const tag = h.version?.tag ?? '';
        if ((!expectTag || tag === expectTag) && (!expectId || h.version?.id === expectId)) {
          version = { id: h.version?.id, tag };
          pass('health', `version ${h.version?.id || '?'}${tag ? `, tag ${tag.slice(0, 12)}` : ''}`);
          return;
        }
        last = 'waiting for the expected Worker version';
      } else {
        last = `unhealthy response (HTTP ${res.status})`;
      }
    } catch (e) {
      last = String(e?.message ?? e);
    }
    if (Date.now() + 5000 > deadline) break;
    if (attempt === 1 || attempt % 4 === 0) console.log(`… ${last}`);
    await new Promise((r) => setTimeout(r, 5000));
  }
  fail('health', last);
}

const ASSET = /\/assets\/[\w.-]+\.(?:js|css)/g;

/**
 * 2. The page, its headers and its assets. With --dist, retries while the page still serves an older build: a preview
 * reports no tag, so health() cannot wait for it, and the previous upload can answer for a few seconds.
 */
async function page() {
  let local;
  if (values.dist) {
    const file = `${values.dist.replace(/\/+$/, '')}/index.html`;
    if (!existsSync(file)) {
      fail('same build', `${file} not found`);
      return;
    }
    local = [...readFileSync(file, 'utf8').matchAll(ASSET)].map((m) => m[0]);
  }

  const deadline = Date.now() + waitMs;
  let res;
  let body;
  let served;
  for (let attempt = 1; ; attempt++) {
    ({ res, body } = await get('/'));
    served = [...body.matchAll(ASSET)].map((m) => m[0]);
    const stale = local?.find((p) => !served.includes(p));
    if (res.status !== 200 || !stale || Date.now() + 5000 > deadline) break;
    if (attempt === 1 || attempt % 4 === 0) console.log(`… the page still serves another build (no ${stale})`);
    await new Promise((r) => setTimeout(r, 5000));
  }

  if (res.status !== 200 || !body.includes('<div id="root">')) {
    fail('page', `HTTP ${res.status}`, res.status === 200 || res.status === 404);
    return;
  }
  pass('page');

  const csp = res.headers.get('content-security-policy') ?? '';
  if (csp.includes("script-src 'self'") && csp.includes("frame-ancestors 'none'")) pass('content security policy');
  else fail('content security policy', 'missing or incomplete', true);
  if (res.headers.get('x-content-type-options') === 'nosniff') pass('nosniff');
  else fail('nosniff', 'missing', true);

  if (served.length === 0) fail('assets', 'the page references no /assets/ files', true);
  // Lazy routes and games are absent from index.html. A missing chunk can return the SPA fallback with HTTP 200.
  // Only the entry assets can also be checked before release and after rollback, without a local build.
  const entryAssets = new Set(served);
  const files = new Set(entryAssets);
  if (values.dist) {
    for (const name of readdirSync(`${values.dist}/assets`)) if (/\.(js|css)$/.test(name)) files.add(`/assets/${name}`);
  }
  await checkResources(
    Array.from(files, (path) => {
      const expected = path.endsWith('.css') ? 'text/css' : 'javascript';
      return [path, (r, b) => r.status === 200 && b.length > 0 && contentType(r).includes(expected), `asset ${path}`];
    }),
    entryAssets,
  );

  if (local) {
    const missing = local.filter((p) => !served.includes(p));
    if (local.length > 0 && missing.length === 0) pass('same build as this commit');
    else fail('same build as this commit', `not served: ${missing.join(', ') || '(no assets in local build)'}`);
  }
}

/** 3. Other routes that only read. */
async function routes() {
  const checks = [
    ['/privacy', (r, b) => r.status === 200 && b.includes('<div id="root">'), 'privacy page (SPA fallback)'],
    ['/manifest.webmanifest', (r, b) => r.status === 200 && json(b)?.name !== undefined, 'web app manifest'],
    ['/sw.js', (r, b) => r.status === 200 && contentType(r).includes('javascript') && b.length > 0, 'service worker'],
    ['/api/me', (r, b) => r.status === 200 && json(b)?.me === null, 'no session without a cookie'],
    ['/api/auth/providers', (r, b) => r.status === 200 && json(b) !== undefined, 'sign-in providers'],
    ['/api/about', (r, b) => r.status === 200 && typeof json(b)?.app === 'string', 'about'],
    ['/api/does-not-exist', (r) => r.status === 404, 'unknown API path is 404'],
    // LimeZu sheets as bought may not be handed out; the build drops them (apps/web/vite.config.ts).
    [
      '/_pilot/premade-01.png',
      (r, b) =>
        (r.status === 404 && !contentType(r).startsWith('image/')) ||
        (r.status === 200 && contentType(r) === 'text/html' && b.includes('<div id="root">') && b.search(ASSET) >= 0),
      'pilot images not served',
    ],
  ];
  await checkResources(checks);
}

const contentType = (res) => (res.headers.get('content-type') ?? '').split(';', 1)[0].trim().toLowerCase();

/** Keep the number of in-flight requests bounded as more games are added. Report every failure. */
async function checkResources(checks, entryAssets) {
  async function check([path, ok, name]) {
    try {
      const { res, body } = await get(path);
      if (ok(res, body)) pass(name);
      else
        fail(name, `HTTP ${res.status} ${contentType(res)}`, entryAssets?.has(path) && [200, 404].includes(res.status));
    } catch (e) {
      fail(name, String(e?.message ?? e));
    }
  }
  const batch = 4;
  for (let i = 0; i < checks.length; i += batch) await Promise.all(checks.slice(i, i + batch).map(check));
}

console.log(`Smoke test ${base}${expectTag ? ` expecting ${expectTag}` : ''}`);
await health();
await page();
await routes();
console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
if (values.report) {
  writeFileSync(values.report, JSON.stringify({ version, failed, defects: defects.sort() }), { mode: 0o600 });
}
process.exit(failed ? 1 : 0);
