import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { fileFilter, planShards, shardArgs, specFiles } from './e2e-shards.mjs';

test('each project schedules every discovered spec once with one worker, including conditional and new files', () => {
  const files = [...specFiles(), 'new/regression.spec.ts'].sort();
  const plan = planShards(files);
  assert.equal(plan.length, 16);
  assert.deepEqual(planShards([...files].reverse()), plan);
  const root = fileURLToPath(new URL('../apps/web/e2e/', import.meta.url));
  for (const [project, lanes] of [
    ['chrome', plan.slice(0, 6)],
    ['webkit', plan.slice(6)],
  ]) {
    assert.deepEqual(lanes.flatMap((l) => l.files).sort(), files);
    for (const lane of lanes) {
      assert.equal(lane.project, project);
      const cli = shardArgs([String(plan.indexOf(lane) + 1)], plan);
      assert.deepEqual(cli.slice(0, 7), [
        '--filter',
        '@tangwong/web',
        'exec',
        'playwright',
        'test',
        `--project=${project}`,
        '--workers=1',
      ]);
      const filters = cli.slice(7).map((pattern) => new RegExp(pattern, 'i'));
      assert.deepEqual(
        files.filter((file) => filters.some((re) => re.test(join(root, file)))),
        [...lane.files].sort(),
      );
    }
  }
});

test('nested specs and regex punctuation select only the exact file', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'shards (a+b) [0].'));
  t.after(() => rmSync(root, { force: true, recursive: true }));
  const specs = [
    'a+b.spec.ts',
    'ab.spec.ts',
    'nested/a+b.spec.ts',
    'nested/chat(2).test.mjs',
    'nested/[test].spec.tsx',
  ];
  for (const name of ['nested', 'node_modules']) mkdirSync(join(root, name));
  for (const file of [...specs, 'helpers.ts', 'nested/file.spec.ts.bak', 'node_modules/missing.spec.ts'])
    writeFileSync(join(root, file), '');
  assert.deepEqual(specFiles(root), [...specs].sort());
  for (const target of specs) {
    const pattern = new RegExp(fileFilter(target, root), 'i');
    assert.deepEqual(
      specs.filter((file) => pattern.test(join(root, file))),
      [target],
    );
    assert.equal(pattern.test(`${join(root, target)}.bak`), false);
  }
});

test('extra checks are reserved before longest files are assigned per project', () => {
  const files = ['a.spec.ts', 'b.spec.ts', 'new.spec.ts'];
  const plan = planShards(files, { 'a.spec.ts': [100000, 90000], 'b.spec.ts': [70000, 150000] });
  assert.deepEqual(
    plan.map((l) => l.ms),
    [50000, 74000, 83000, 100000, 70000, 6250, 204000, 150000, 90000, 12350, 0, 0, 0, 0, 0, 0],
  );
  assert.deepEqual(plan[3].files, ['a.spec.ts']);
  assert.deepEqual(plan[7].files, ['b.spec.ts']);
  assert.deepEqual(plan[6].files, []);
  assert.throws(() => shardArgs(['7'], plan), /Empty/);
});

test('rejects ambiguous paths and invalid job selectors before invoking pnpm', () => {
  assert.throws(() => planShards([]), /distinct/);
  assert.throws(() => planShards(['a.spec.ts', 'a.spec.ts']), /distinct/);
  assert.throws(() => planShards(['a.spec.ts', 'A.spec.ts']), /distinct/);
  const plan = planShards();
  for (const index of [1, 6, 7, 9, 10, 16]) {
    const cli = shardArgs([String(index)], plan);
    assert.equal(cli[5], index <= 6 ? '--project=chrome' : '--project=webkit');
  }
  for (const args of [[], ['0'], ['17'], ['01'], ['1', '2'], ['1x'], [' 1'], ['1.0'], ['1.5'], ['--project=chrome']])
    assert.throws(() => shardArgs(args, plan), /Usage/);
});
