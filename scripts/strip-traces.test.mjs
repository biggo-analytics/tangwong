import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('./strip-traces.mjs', import.meta.url));

test('traces keep what happened and lose the art, and a picture beside them does not hold them back', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'strip-traces-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const put = (path) => {
    const file = join(dir, path);
    mkdirSync(join(file, '..'), { recursive: true });
    writeFileSync(file, path);
  };
  const kept = ['0-trace.trace', '0-trace.network', 'screencast/page@1-1.jpeg'];
  const art = ['resources/a1.png', 'resources/b2.webp'];
  for (const path of [...kept, ...art]) put(`in/${path}`);
  mkdirSync(join(dir, 'out/failed'), { recursive: true });
  execFileSync('zip', ['-q', '-r', '../out/failed/trace.zip', '.'], { cwd: join(dir, 'in') });
  // a test that passed may have saved a picture of the map for somebody to look at
  put('out/passed/farmhouse.png');
  put('out/failed/error-context.md');

  const { status, stdout } = spawnSync(process.execPath, [script, join(dir, 'out')], { encoding: 'utf8' });
  assert.equal(status, 0, stdout);
  assert.match(stdout, /^Removed 3 image\(s\) from 1 trace\(s\)/);
  assert.equal(existsSync(join(dir, 'out/passed/farmhouse.png')), false);
  assert.equal(existsSync(join(dir, 'out/failed/error-context.md')), true);
  const list = execFileSync('unzip', ['-Z1', join(dir, 'out/failed/trace.zip')], { encoding: 'utf8' });
  const names = list.split('\n').filter((name) => name && !name.endsWith('/'));
  assert.deepEqual(names.sort(), [...kept].sort());
});

test('a trace that cannot be read is not uploaded', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'strip-traces-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(join(dir, 'trace.zip'), 'not a zip');
  assert.notEqual(spawnSync(process.execPath, [script, dir]).status, 0);
});
