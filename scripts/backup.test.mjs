import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import {
  existsSync,
  linkSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { backup, validateManifest } from './backup.mjs';

const password = randomBytes(24).toString('hex');

function fixture(t) {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'tw-dr-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const state = join(root, '.wrangler/state');
  mkdirSync(state, { recursive: true });
  const archive = join(root, 'local.twbackup');
  const restored = join(root, 'restore');
  return { root, state, archive, restored };
}

test('offline drill recovers a closed SQLite database, empty paths and binary chunks using the CLI', (t) => {
  const { state, archive, restored } = fixture(t);
  const dir = 'v3/durable-objects/tangwong-SpaceDO';
  mkdirSync(join(state, dir), { recursive: true });
  mkdirSync(join(state, 'empty'));
  writeFileSync(join(state, 'blank'), '');
  const dbName = join(dir, 'fixture.sqlite');
  const db = new DatabaseSync(join(state, dbName));
  db.exec("CREATE TABLE notes(body TEXT); INSERT INTO notes VALUES ('private note')");
  db.close();
  const bytes = randomBytes(2 * 1024 * 1024 + 19);
  writeFileSync(join(state, 'ตัวอย่าง.bin'), bytes);
  const run = (...args) =>
    execFileSync(process.execPath, [fileURLToPath(new URL('./backup.mjs', import.meta.url)), ...args], {
      env: { ...process.env, TANGWONG_BACKUP_PASSWORD: password },
      encoding: 'utf8',
    });
  run('create', archive, state);
  const encrypted = readFileSync(archive);
  assert.equal(encrypted.includes('fixture.sqlite'), false);
  assert.equal(encrypted.includes('private note'), false);
  run('restore', archive, restored);
  assert.deepEqual(readFileSync(join(restored, 'ตัวอย่าง.bin')), bytes);
  assert.equal(statSync(join(restored, 'blank')).size, 0);
  assert.ok(statSync(join(restored, 'empty')).isDirectory());
  if (process.platform !== 'win32') {
    for (const path of [archive, restored, join(restored, dbName)]) assert.equal(statSync(path).mode & 0o077, 0);
  }
  const copy = new DatabaseSync(join(restored, dbName), { readOnly: true });
  try {
    assert.equal(copy.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
    assert.equal(copy.prepare('SELECT body FROM notes').get().body, 'private note');
  } finally {
    copy.close();
  }
});

test('refuses incomplete snapshots, wrong keys, tampering and existing outputs', (t) => {
  const { state, archive, restored } = fixture(t);
  writeFileSync(join(state, 'file'), 'first');
  const save = ['create', archive, state];
  const load = ['restore', archive, restored];
  assert.throws(() => backup(save, 'short'), /PASSWORD/);
  assert.equal(existsSync(archive), false);
  backup(save, password);
  const bytes = readFileSync(archive);
  writeFileSync(join(state, 'file'), 'changed');
  assert.throws(() => backup(save, password), { code: 'EEXIST' });
  assert.deepEqual(readFileSync(archive), bytes);
  assert.throws(() => backup(load, `${password}x`));
  assert.equal(existsSync(restored), false);
  const altered = Buffer.from(bytes);
  altered[40] ^= 1;
  for (const damaged of [bytes.subarray(0, 5), bytes.subarray(0, -1), altered]) {
    writeFileSync(archive, damaged);
    assert.throws(() => backup(load, password));
    assert.equal(existsSync(restored), false);
  }
  writeFileSync(archive, bytes);
  mkdirSync(restored);
  writeFileSync(join(restored, 'file'), 'kept');
  assert.throws(() => backup(load, password), { code: 'EEXIST' });
  assert.equal(readFileSync(join(restored, 'file'), 'utf8'), 'kept');
});

test('refuses empty state, paths inside the source, linked files, and symlink parents', (t) => {
  const { root, state, archive, restored } = fixture(t);
  const save = ['create', archive, state];
  assert.throws(() => backup(save, password), /No local state/);
  writeFileSync(join(state, 'file'), 'data');
  assert.throws(() => backup(['create', join(state, 'snapshot'), state], password), /Unsafe/);
  const outside = join(root, 'external');
  writeFileSync(outside, 'sensitive');
  linkSync(outside, join(state, 'alias'));
  assert.throws(() => backup(save, password), /Unsafe/);
  rmSync(join(state, 'alias'));
  symlinkSync(root, join(state, 'loop'), 'dir');
  assert.throws(() => backup(save, password), /Unsafe/);
  assert.equal(existsSync(archive), false);
  const alias = join(root, 'alias');
  symlinkSync(root, alias, 'dir');
  assert.throws(() => backup(['restore', outside, join(alias, 'restore')], password), /Unsafe/);
  assert.equal(existsSync(restored), false);
});

test('rejects path traversal, conflicting entries, device names and invalid lengths before writing', () => {
  for (const path of ['', '.', '..', '/tmp/x', 'a/../b', 'a//b', 'C:/tmp/a', 'a\\b', 'x\0y', 'NUL', 'aux.txt', 'x.']) {
    assert.throws(() => validateManifest([[path, 0]], 0), /Unsafe/);
  }
  for (const entries of [
    [],
    [
      ['same', 0],
      ['same', 0],
    ],
    [
      ['file', 0],
      ['file/child', 0],
    ],
    [['absent/file', 0]],
    [['bad', -1]],
    [['bad', 1.5]],
    [['too long', 3]],
    [['bad', Number.MAX_SAFE_INTEGER + 1]],
    [[]],
  ])
    assert.throws(() => validateManifest(entries, 0), /Unsafe/);
  assert.throws(() => backup(['restore', 'archive'], password), /Usage/);
});
