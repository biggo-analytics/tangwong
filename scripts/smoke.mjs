#!/usr/bin/env node
/**
 * Read-only smoke test for a deployed TangWong (production or a pull request preview).
 *
 *   node scripts/smoke.mjs <base-url> [--expect-tag <git-sha>] [--expect-id <id>] [--report <file>] [--dist apps/web/dist]
 *     [--wait 120] [--edge <public-url>]
 *
 * - Waits until /api/health answers ok and, with --expect-tag, until the Worker version tag equals the commit
 *   (a fresh deploy takes a few seconds to reach every location).
 * - Checks that the page, its assets, the PWA files and a few GET endpoints answer, and that the security headers
 *   are there. With --dist, the served page must reference the same hashed assets as that local build (it waits
 *   while an older build still answers).
 * - A file the new build added can still answer with the SPA fallback at some locations for a minute after a deploy:
 *   such files are asked again until the wait runs out (at most 60 seconds), so `--wait 0` asks only once.
 * - With --edge, the public address must answer too. Cloudflare's Bot Fight Mode challenges datacenters such as
 *   GitHub's runners, so CI checks the same Worker on workers.dev and only asks the public address to answer: a bot
 *   challenge still proves that DNS, TLS and the edge work.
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
    edge: { type: 'string' },
  },
});

const base = positionals[0]?.replace(/\/+$/, '');
const edge = values.edge?.replace(/\/+$/, '');
if (!base || !/^https?:\/\//.test(base) || (edge !== undefined && !/^https?:\/\//.test(edge))) {
  console.error(
    'usage: node scripts/smoke.mjs <base-url> [--expect-tag <sha>] [--expect-id <id>] [--report <file>] [--dist apps/web/dist] [--wait 120] [--edge <public-url>]',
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

async function get(path, origin = base) {
  const res = await fetch(origin + path, { headers: UA, redirect: 'manual', signal: AbortSignal.timeout(15_000) });
  const body = await res.text();
  return { res, body };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** Cloudflare's bot protection answered instead of the site (it marks its challenge pages with this header). */
const challenged = (res) => res.status === 403 && res.headers.get('cf-mitigated') === 'challenge';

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
        last = challenged(res)
          ? 'Cloudflare bot challenge (HTTP 403): check the workers.dev address and pass this one as --edge'
          : `unhealthy response (HTTP ${res.status})`;
      }
    } catch (e) {
      last = String(e?.message ?? e);
    }
    if (Date.now() + 5000 > deadline) break;
    if (attempt === 1 || attempt % 4 === 0) console.log(`… ${last}`);
    await sleep(5000);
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
    await sleep(5000);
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
    Math.min(waitMs, 60_000),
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
    // Any level passes: how full the store is, is not an outage (monitor.yml warns about that by itself).
    ['/api/health/files', (r, b) => r.status === 200 && Number.isInteger(json(b)?.level), 'space for stored files'],
    ['/api/does-not-exist', (r) => r.status === 404, 'unknown API path is 404'],
    // LimeZu sheets as bought may not be handed out; the build drops them (apps/web/vite.config.ts).
    ...[
      ['/_pilot/premade-01.png', 'pilot images not served'],
      // Only after a deploy: releases before 2026-12-31 served them, and a rollback may bring one of those back.
      ...(values.dist ? [['/chars/farm/body/Body_2.png', 'farmer sheets not served']] : []),
    ].map(([path, name]) => [
      path,
      (r, b) =>
        (r.status === 404 && !contentType(r).startsWith('image/')) ||
        (r.status === 200 && contentType(r) === 'text/html' && b.includes('<div id="root">') && b.search(ASSET) >= 0),
      name,
    ]),
  ];
  await checkResources(checks, undefined, Math.min(waitMs, 60_000));
}

const contentType = (res) => (res.headers.get('content-type') ?? '').split(';', 1)[0].trim().toLowerCase();

/**
 * Keep the number of in-flight requests bounded as more games are added. Report every failure. Two answers are asked
 * for again in rounds until `settleMs` runs out: 200 (the SPA fallback) or 404 for a file under /assets/, since a new
 * build reaches some locations later than others, and a 5xx of any other address, since a Durable Object restarts when
 * a new build arrives and fails the request that finds it doing so.
 */
async function checkResources(checks, entryAssets, settleMs = 0) {
  const until = Date.now() + settleMs;
  async function attempt(entry) {
    const [path, ok] = entry;
    try {
      const { res, body } = await get(path);
      if (ok(res, body)) return { entry, ok: true };
      const settling = path.startsWith('/assets/') ? [200, 404].includes(res.status) : res.status >= 500;
      return { entry, settling, detail: `HTTP ${res.status} ${contentType(res)}`, status: res.status };
    } catch (e) {
      return { entry, detail: String(e?.message ?? e) };
    }
  }
  let pending = checks;
  for (;;) {
    const results = [];
    const batch = 4;
    for (let i = 0; i < pending.length; i += batch)
      results.push(...(await Promise.all(pending.slice(i, i + batch).map(attempt))));
    const again = results.filter((r) => r.settling);
    const final = again.length === 0 || Date.now() + 5000 > until;
    for (const r of results) {
      if (!final && r.settling) continue;
      const [path, , name] = r.entry;
      if (r.ok) pass(name);
      else fail(name, r.detail, entryAssets?.has(path) && [200, 404].includes(r.status));
    }
    if (final) return;
    console.log(`… ${again.length} address(es) not ready yet, asking again`);
    await sleep(5000);
    pending = again.map((r) => r.entry);
  }
}

/** 4. With --edge, the public address answers: the site itself, or Cloudflare's bot challenge in front of it. */
async function publicAddress() {
  if (!edge) return;
  const host = new URL(edge).host;
  let last = 'no answer';
  const attempts = waitMs > 0 ? 3 : 1;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      const { res, body } = await get('/api/health', edge);
      if (res.status === 200 && json(body)?.ok === true) return pass('public address', host);
      if (challenged(res)) return pass('public address', `${host}, behind a Cloudflare bot challenge`);
      last = `HTTP ${res.status} ${contentType(res)}`;
    } catch (e) {
      last = String(e?.message ?? e);
    }
    if (attempt < attempts) await sleep(5000);
  }
  fail('public address', `${host}: ${last}`);
}

console.log(`Smoke test ${base}${expectTag ? ` expecting ${expectTag}` : ''}`);
await health();
await page();
await routes();
await publicAddress();
console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
if (values.report) {
  writeFileSync(values.report, JSON.stringify({ version, failed, defects: defects.sort() }), { mode: 0o600 });
}
process.exit(failed ? 1 : 0);
