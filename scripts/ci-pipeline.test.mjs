import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { planShards, shardArgs } from './e2e-shards.mjs';

const workflow = readFileSync(new URL('../.github/workflows/ci.yml', import.meta.url), 'utf8');
function job(id) {
  const start = workflow.indexOf(`\n  ${id}:\n`);
  assert.ok(start > 0, id);
  return workflow.slice(start + 1).split(/\n {2}[\w-]+:\n/)[0];
}

test('the required gate rejects missing, failed, skipped or cancelled prerequisites', () => {
  const gate = job('e2e');
  assert.match(gate, /needs: \[check, kernels, dependency-review, e2e-shard\]/);
  assert.match(gate, /if: always\(\)/);
  const script = gate.split('run: |\n')[1];
  const ok = (env) =>
    spawnSync('bash', ['-eu', '-c', script], { env: { PATH: process.env.PATH, ...env } }).status === 0;
  for (const required of ['true', 'false']) {
    const env = {
      CHECK: 'success',
      KERNELS: 'success',
      BROWSERS: 'success',
      DEPENDENCIES: required === 'true' ? 'success' : 'skipped',
      REVIEW_REQUIRED: required,
    };
    assert.ok(ok(env));
    for (const field of Object.keys(env)) {
      for (const result of ['failure', 'cancelled', 'skipped', 'success', '']) {
        if (result !== env[field]) assert.equal(ok({ ...env, [field]: result }), false, `${field} ${result}`);
      }
    }
  }
  for (const id of ['staging', 'deploy']) {
    assert.match(job(id), /needs.check.result == 'success' && needs.e2e.result == 'success'/);
    assert.match(job(id), /github.ref == 'refs\/heads\/main'/);
  }
  assert.match(job('deploy'), /needs: \[check, e2e, staging\]/);
  assert.match(job('deploy'), /node scripts\/smoke.mjs/);
  assert.match(job('deploy'), /node scripts\/delivery.mjs rollback/);
});

test('the matrix builds locally after preflight and retains the four additional scenarios', () => {
  for (const id of ['check', 'e2e-shard']) {
    const steps = job(id);
    assert.match(steps, /actions\/preflight[\s\S]+actions\/art/);
  }
  const shards = job('e2e-shard');
  assert.doesNotMatch(shards, /\n {4}needs:/);
  assert.match(shards, /fail-fast: false/);
  const plan = planShards();
  const matrix = JSON.parse(shards.match(/shard: (\[[\d, ]+\])/)?.[1] ?? '[]');
  assert.deepEqual(
    matrix,
    plan.map((_, i) => i + 1),
  );
  assert.ok(shards.includes(`matrix.shard }}/${plan.length}`));
  const firstWebKit = plan.findIndex((lane) => lane.project === 'webkit') + 1;
  assert.ok(
    shards.includes(
      `matrix.shard >= ${firstWebKit}\n        run: pnpm --filter @tangwong/web exec playwright install --with-deps webkit`,
    ),
  );
  assert.ok(shards.includes(`matrix.shard < ${firstWebKit}\n`));
  assert.match(shards, /pnpm run wasm:build\s+pnpm --filter @tangwong\/web run build/);
  for (const [index, mode] of [
    [1, 'TW_LOCAL_SFU=1'],
    [2, 'TW_LARGE_VOICE=1'],
    [3, 'TW_LOCAL_MONITOR=1'],
    [firstWebKit, 'E2E_MAP=v2'],
  ]) {
    assert.ok(shards.includes(`matrix.shard == ${index}\n        run: ${mode}`));
  }
  assert.match(shards, /E2E_MAP=v2 .*plan.spec.ts --grep 'office wing'\n/);
  assert.match(shards, /run: node scripts\/e2e-shards.mjs/);
});

test('every file listed by Playwright matches exactly one CI command for each configured project', () => {
  const cwd = new URL('../apps/web/', import.meta.url);
  const cli = createRequire(new URL('package.json', cwd)).resolve('@playwright/test/cli');
  const report = JSON.parse(
    execFileSync(process.execPath, [cli, 'test', '--list', '--reporter=json'], {
      cwd,
      encoding: 'utf8',
      maxBuffer: 16 * 1024 * 1024,
    }),
  );
  assert.deepEqual(report.errors, []);
  assert.ok(report.suites.length > 0);
  const plan = planShards();
  const filters = plan.map((_, i) =>
    shardArgs([String(i + 1)], plan)
      .slice(7)
      .map((pattern) => new RegExp(pattern, 'i')),
  );
  assert.deepEqual(
    report.config.projects.map((project) => project.name).sort(),
    [...new Set(plan.map((lane) => lane.project))].sort(),
  );
  for (const project of report.config.projects) {
    for (const { file } of report.suites) {
      const path = resolve(report.config.rootDir, file);
      const matches = plan.filter(
        (lane, i) => lane.project === project.name && filters[i].some((pattern) => pattern.test(path)),
      );
      assert.equal(matches.length, 1, `${project.name} ${file}`);
    }
  }
});
