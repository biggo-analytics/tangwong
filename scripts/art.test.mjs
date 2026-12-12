import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

// Only synthetic art in disposable local repositories. Never read the developer's private checkout or fetch a remote.
function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tangwong-art-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const cache = path.join(root, '.art-cache/tangwong-art');
  const source = path.join(cache, 'app/image.png');
  const installed = path.join(root, 'image.png');
  const lock = path.join(root, 'art.lock');
  const manifest = path.join(root, 'art.manifest');
  const env = { ...process.env, TANGWONG_ART_DIR: '', TANGWONG_ART_REPO: path.join(root, 'no-remote') };
  for (const key of Object.keys(env)) if (key.startsWith('GIT_')) delete env[key];
  const git = (cwd, ...args) => execFileSync('git', args, { cwd, env, encoding: 'utf8' }).trim();
  fs.mkdirSync(path.join(root, 'scripts'));
  fs.copyFileSync(new URL('./art.mjs', import.meta.url), path.join(root, 'scripts/art.mjs'));
  fs.mkdirSync(path.dirname(source), { recursive: true });
  fs.writeFileSync(
    source,
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
    'base64',
  );
  git(root, 'init', '-q');
  git(cache, 'init', '-q');
  git(cache, 'add', '-f', 'app/image.png');
  git(cache, '-c', 'user.name=Test', '-c', 'user.email=test@example.org', 'commit', '--no-gpg-sign', '-qm', 'fixture');
  fs.writeFileSync(lock, git(cache, 'rev-parse', 'HEAD'));
  const run = (...args) =>
    spawnSync(process.execPath, ['scripts/art.mjs', ...args], { cwd: root, env, encoding: 'utf8' });
  const prepare = run('--manifest');
  assert.equal(prepare.status, 0, prepare.stderr);
  const reject = (message, ...extra) => {
    const result = run('--release', ...extra);
    assert.equal(result.status, 1, result.stdout);
    assert.match(result.stderr, message);
  };
  return { run, reject, cache, source, installed, lock, manifest, env };
}

test('release accepts a clean pinned checkout and checks both installed bytes and the manifest', (t) => {
  const { run, reject, installed, manifest } = fixture(t);
  const valid = run('--release');
  assert.equal(valid.status, 0, valid.stderr);
  fs.appendFileSync(manifest, 'extra.png 1 1\n');
  reject(/art.manifest does not match/);
  const changed = fs.readFileSync(installed);
  changed[changed.length - 1] ^= 1;
  fs.writeFileSync(installed, changed);
  reject(/missing or different/);
  assert.deepEqual(fs.readFileSync(installed), changed);
});

test('fork placeholders remain available for testing and cannot pass the release gate', (t) => {
  const { run, reject, installed } = fixture(t);
  fs.unlinkSync(installed);
  reject(/missing or different/);
  assert.equal(run('--placeholders').status, 0);
  assert.equal(run('--check').status, 0);
  reject(/missing or different/);
  reject(/cannot be combined/, '--placeholders');
});

test('release fails closed for unavailable, dirty and incorrectly pinned checkouts', (t) => {
  const { env, reject, cache, source, lock } = fixture(t);
  env.TANGWONG_ART_DIR = path.join(cache, 'absent');
  reject(/checkout is required/);
  assert.ok(!fs.existsSync(env.TANGWONG_ART_DIR));
  env.TANGWONG_ART_DIR = cache;
  fs.appendFileSync(source, 'changed');
  reject(/must be clean/);
  fs.writeFileSync(lock, '0'.repeat(40));
  reject(/HEAD does not match art.lock/);
});
