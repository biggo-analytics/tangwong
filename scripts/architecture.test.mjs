import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { boundary, sources } from './architecture.mjs';
import { scaffold } from './module.mjs';

test('tracks type references, re-exports and literal lazy modules without matching comments', () => {
  assert.deepEqual(
    [
      ...sources(
        'a.tsx',
        `// import './comment'
 import type { T } from './types';
 export * from './b';
 const entry=()=>import('./c');`,
      ),
    ],
    ['./types', './b', './c'],
  );
  assert.throws(() => sources('a.ts', 'const load=()=>import(name)'), /explicit/);
});
test('enforces shared package, application, library and feature boundaries', () => {
  assert.ok(boundary('packages/x/src/index.ts', '../../../apps/worker/src/index'));
  assert.ok(boundary('apps/web/src/main.tsx', '../../worker/src/index'));
  assert.ok(boundary('apps/worker/src/index.ts', '@tangwong/web'));
  assert.ok(boundary('apps/web/src/lib/base.ts', '../ui/App'));
  assert.ok(boundary('apps/web/src/modules/a/index.ts', '../b/editor'));
  assert.equal(boundary('apps/web/src/modules/a/index.ts', './editor'), undefined);
  assert.equal(boundary('apps/web/src/ui/App.tsx', '../modules/b'), undefined);
});
test('scaffold writes parseable, scoped code and refuses invalid names and existing modules', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'tangwong-module-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, 'src/modules'), { recursive: true });
  mkdirSync(join(root, 'test'));
  for (const invalid of [undefined, '../home', 'A', 'a--b', '9', 'a/b', ''])
    assert.throws(() => scaffold(root, invalid), /lowercase/);
  writeFileSync(join(root, 'test', 'taken-panel.test.tsx'), 'kept');
  assert.throws(() => scaffold(root, 'taken'), /EEXIST/);
  assert.equal(existsSync(join(root, 'src/modules/taken')), false);
  assert.equal(scaffold(root, 'team-notes'), 'TeamNotes');
  assert.throws(() => scaffold(root, 'team-notes'), /EEXIST/);
  const read = (file) => readFileSync(join(root, file), 'utf8');
  assert.match(read('src/modules/team-notes/panel.css'), /team-notes-panel/);
  assert.ok(sources('index.tsx', read('src/modules/team-notes/index.tsx')).has('./panel.css'));
  assert.ok(sources('panel.test.tsx', read('test/team-notes-panel.test.tsx')).has('../src/modules/team-notes'));
});
