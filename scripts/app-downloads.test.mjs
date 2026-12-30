import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { pinned, published } from './app-downloads.mjs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const sha256 = 'a'.repeat(64);
const pin = { app: 'android', version: '1.2.3', sha256, tag: 'android-v1.2.3', file: 'TangWong.apk' };
const digest = (text) => `sha256:${createHash('sha256').update(text).digest('hex')}`;
const asset = (name, value, state = 'uploaded') => ({ name, state, digest: value });
const release = (over = {}) => ({
  tag_name: pin.tag,
  draft: false,
  assets: [
    asset('TangWong.apk', `sha256:${sha256}`),
    asset('TangWong.apk.sha256', digest(`${sha256}  TangWong.apk\n`)),
  ],
  ...over,
});

test('the reviewed list names known apps, whole versions and whole checksums only', () => {
  assert.deepEqual(pinned(JSON.stringify({ android: { version: '1.2.3', sha256 } })), [pin]);
  assert.deepEqual(
    pinned(read('apps/downloads.json')).map((p) => p.app),
    ['android', 'windows', 'mac'],
  );
  for (const [app, value] of [
    ['toString', { version: '1.2.3', sha256 }],
    ['android', { version: '../1.2.3', sha256 }],
    ['android', { version: '1.2.3\nVITE_X=1', sha256 }],
    ['android', { version: '1.2.3', sha256: sha256.toUpperCase() }],
    ['android', { version: '1.2.3', sha256: `${sha256}a` }],
    ['android', { version: '1.2.3' }],
    ['android', { version: '1.2.3', sha256, url: 'https://example.com/TangWong.apk' }],
  ])
    assert.throws(() => pinned(JSON.stringify({ [app]: value })), JSON.stringify([app, value]));
});

test('a link needs the very file of the pin; another one under its name stops the build', () => {
  const [file, sidecar] = release().assets;
  assert.equal(published(pin, release()), true);
  assert.equal(published(pin, null), false);
  assert.equal(published(pin, release({ draft: true })), false);
  assert.equal(published(pin, release({ assets: [file] })), false);
  assert.equal(published(pin, release({ assets: [{ ...file, state: 'starter' }, sidecar] })), false);
  assert.throws(() => published(pin, release({ tag_name: 'android-v9.9.9' })));
  assert.throws(() => published(pin, release({ assets: [{ ...file, digest: `sha256:${'b'.repeat(64)}` }, sidecar] })));
  assert.throws(() => published(pin, release({ assets: [{ ...file, digest: null }, sidecar] })));
  assert.throws(() => published(pin, release({ assets: [file, { ...sidecar, digest: digest('something else') }] })));
});

test('the command offers what is pinned and published, whatever is newer', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'tangwong-downloads-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const pins = pinned(read('apps/downloads.json'));
  // stands in for GitHub: everything pinned is there except the Windows app
  writeFileSync(
    join(dir, 'gh'),
    `#!/usr/bin/env node
const { createHash } = require('node:crypto');
const pins = ${JSON.stringify(pins.filter((p) => p.app !== 'windows'))};
const [, , command, path] = process.argv;
const pin = pins.find((p) => path === 'repos/biggo-analytics/tangwong/releases/tags/' + p.tag);
if (command !== 'api' || !pin) { console.error('gh: Not Found (HTTP 404)'); process.exit(1); }
const hash = createHash('sha256').update(pin.sha256 + '  ' + pin.file + '\\n').digest('hex');
const asset = (name, digest) => ({ name, state: 'uploaded', digest: 'sha256:' + digest });
const assets = [asset(pin.file, pin.sha256), asset(pin.file + '.sha256', hash)];
console.log(JSON.stringify({ tag_name: pin.tag, draft: false, assets }));
`,
  );
  chmodSync(join(dir, 'gh'), 0o755);
  const env = { PATH: `${dir}:${process.env.PATH}`, GITHUB_ENV: join(dir, 'env') };
  const cli = fileURLToPath(new URL('./app-downloads.mjs', import.meta.url));
  const out = execFileSync(process.execPath, [cli], { env, encoding: 'utf8' });
  const version = (app) => pins.find((p) => p.app === app).version;
  assert.match(out, /::warning::windows-v/);
  assert.equal(
    readFileSync(env.GITHUB_ENV, 'utf8'),
    `VITE_ANDROID_VERSION=${version('android')}\nVITE_MAC_VERSION=${version('mac')}\n`,
  );
  // GitHub does not answer: no build without its links, and no guess
  writeFileSync(join(dir, 'gh'), '#!/bin/sh\necho "HTTP 502" >&2\nexit 1\n');
  assert.notEqual(spawnSync(process.execPath, [cli], { env }).status, 0);
});

test('production and previews take their links from the reviewed list, before the build', () => {
  for (const file of ['ci.yml', 'preview.yml']) {
    const workflow = read(`.github/workflows/${file}`);
    assert.match(workflow, /run: node scripts\/app-downloads\.mjs\n[\s\S]*run: pnpm run build:release/, file);
    assert.doesNotMatch(workflow, /gh release (?:view|list|download)/, file);
  }
});
