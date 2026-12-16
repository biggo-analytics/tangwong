import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { catalogModule } from './catalogs.mjs';

const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../dist');
const read = (f) => fs.readFileSync(path.join(dist, f));
const pngSize = (buf) => {
  assert.deepEqual([...buf.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  return [buf.readUInt32BE(16), buf.readUInt32BE(20)];
};

test('packed catalogs restore every original label, optional field, coordinate and index', async () => {
  for (const name of ['chars', 'decor']) {
    const original = JSON.parse(read(`../src/art/${name}.json`).toString());
    const code = catalogModule(original);
    const result = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
    assert.deepEqual(result.default, original);
  }
});

test('the first page, the player client and the admin monitor stay within their compressed transfer budgets', () => {
  const html = read('index.html').toString();
  const sw = read('sw.js').toString();
  let total = 0;
  let entry = 0;
  let monitor = 0;
  for (const name of fs.readdirSync(path.join(dist, 'assets'))) {
    if (!/\.(js|css)$/.test(name)) continue;
    const bytes = gzipSync(read(`assets/${name}`)).length;
    // The operator monitor (/admin, ADR 0027) is a lazy chunk that only /admin loads and the service worker never
    // precaches, so players never download it. It has its own budget instead of eating into theirs.
    if (/^Monitor-[\w-]+\.(?:js|css)$/.test(name)) {
      assert.ok(!html.includes(name) && !sw.includes(name), `${name} must stay out of the shell`);
      monitor += bytes;
      continue;
    }
    total += bytes;
    if (html.includes(`/assets/${name}`)) entry += bytes;
  }
  assert.ok(entry > 0 && entry <= 180 * 1024, `entry JS + CSS gzip: ${entry} bytes`);
  assert.ok(total <= 450 * 1024, `player JS + CSS gzip: ${total} bytes`);
  assert.ok(monitor > 0 && monitor <= 32 * 1024, `admin monitor JS + CSS gzip: ${monitor} bytes`);
});

test('the public client ships no source maps or source map references', () => {
  const files = fs.readdirSync(dist, { recursive: true });
  assert.deepEqual(
    files.filter((f) => f.endsWith('.map')),
    [],
  );
  for (const file of files.filter((f) => /\.(?:js|css)$/.test(f))) {
    assert.doesNotMatch(read(file).toString(), /[#@]\s*sourceMappingURL=/, file);
  }
  assert.ok(read('.assetsignore').toString().split('\n').includes('**/*.map'));
});

test('the viewport keeps safe area support and leaves keyboard resizing to the visual viewport', () => {
  const html = read('index.html').toString();
  const viewport = html.match(/<meta name="viewport" content="([^"]+)"/)?.[1];
  assert.ok(viewport);
  assert.match(viewport, /width=device-width/);
  assert.match(viewport, /viewport-fit=cover/);
  assert.doesNotMatch(viewport, /interactive-widget/, 'WebKit reports unsupported viewport keys as console errors');
});

test('manifest meets Chrome installability requirements', () => {
  const m = JSON.parse(read('manifest.webmanifest'));
  assert.ok(m.name && m.short_name);
  assert.equal(m.display, 'standalone');
  assert.ok(m.start_url.startsWith('/'));
  const sizes = new Set(m.icons.map((i) => i.sizes));
  assert.ok(sizes.has('192x192') && sizes.has('512x512'));
  assert.ok(m.icons.some((i) => i.purpose === 'maskable'));
  for (const icon of m.icons) {
    const [w, h] = pngSize(read(icon.src.slice(1)));
    assert.equal(`${w}x${h}`, icon.sizes);
  }
});

test('index links the manifest, loads the app bundle that registers the service worker', () => {
  const html = read('index.html').toString();
  assert.match(html, /^<!doctype html>/);
  assert.match(html, /<link rel="manifest" href="\/manifest.webmanifest">/);
  assert.match(html, /<title>ตั้งวง<\/title>/);
  assert.match(html, /<script type="module" crossorigin src="\/assets\/index-[\w-]+\.js"><\/script>/);
  const js = html.match(/src="\/assets\/(index-[\w-]+\.js)"/)[1];
  const bundle = read(`assets/${js}`).toString();
  assert.match(bundle, /serviceWorker/);
  assert.match(bundle, /beforeinstallprompt/);
  assert.doesNotMatch(html, /<script>(?!<\/script>)/, 'no inline scripts (CSP script-src self)');
});

test('service worker is versioned, caches the shell and never caches the API', () => {
  const sw = read('sw.js').toString();
  assert.doesNotMatch(sw, /__BUILD_VERSION__/);
  assert.match(sw, /startsWith\('\/api\/'\)/);
  for (const f of ['/offline.html', '/icons/icon-192.png', '/manifest.webmanifest']) assert.ok(sw.includes(`"${f}"`));
  const html = read('index.html').toString();
  const entry = [...html.matchAll(/\/assets\/[\w.-]+\.(?:js|css)/g)].map(([url]) => url);
  for (const url of entry) assert.ok(sw.includes(JSON.stringify(url)), url);
  const house = fs.readdirSync(path.join(dist, 'assets')).find((f) => /^House-[\w-]+\.js$/.test(f));
  assert.ok(house, 'house code must remain a lazy chunk');
  assert.ok(!html.includes(house) && !sw.includes(house), 'do not fetch the house during onboarding');
  assert.match(sw, /"\/assets\/index-[\w-]+\.js"/, 'precaches the hashed bundle');
  assert.ok(read('offline.html').toString().includes('ออฟไลน์'));
  pngSize(read('icons/apple-touch-icon.png'));
  const headers = read('_headers').toString();
  // our own scripts only, plus Google Analytics gtag.js (loaded only when the Worker has a Measurement ID, ADR 0029),
  // Cloudflare Web Analytics (cookieless; the zone injects it, with SRI) and the YouTube IFrame Player API that only a
  // house music listener loads
  assert.match(
    headers,
    /Content-Security-Policy: default-src 'self'; script-src 'self' https:\/\/www\.googletagmanager\.com https:\/\/static\.cloudflareinsights\.com https:\/\/www\.youtube\.com\/iframe_api https:\/\/www\.youtube\.com\/s\/player\/;/,
  );
  // Analytics hits only to Google's documented hosts for GA4 without ads features: no doubleclick or ad syndication
  assert.match(
    headers,
    /connect-src 'self' https:\/\/cloudflareinsights\.com https:\/\/www\.googletagmanager\.com https:\/\/\*\.google-analytics\.com https:\/\/\*\.google\.com;/,
  );
  assert.doesNotMatch(headers, /doubleclick|googlesyndication|googleadservices/);
  // the player is embedded from the cookieless host only (lib/music.ts `host`)
  assert.match(headers, /frame-src https:\/\/www\.youtube-nocookie\.com;/);
  assert.match(headers, /autoplay=\(self "https:\/\/www\.youtube-nocookie\.com"\)/);
  assert.doesNotMatch(
    headers,
    /unsafe-inline'[^;]*;[^\n]*script-src|script-src[^;]*unsafe-inline/,
    'no inline scripts allowed',
  );
  assert.match(headers, /frame-ancestors 'none'/);
});

test('the build holds no pilot images (LimeZu sheets as bought), and the deploy would skip them anyway', () => {
  assert.equal(fs.existsSync(path.join(dist, '_pilot')), false, 'dist/_pilot must not exist (vite.config.ts)');
  const ignore = read('.assetsignore').toString().split('\n');
  assert.ok(ignore.includes('_pilot'), '.assetsignore must list _pilot');
});
