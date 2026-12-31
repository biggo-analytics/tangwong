import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { finding } from './check-secrets.mjs';
import { releaseId, rollback, stagingConfig, verifyEvidence, webOnly } from './delivery.mjs';

const sha = 'a'.repeat(40);
const id = '11111111-1111-4111-8111-111111111111';
const restored = '22222222-2222-4222-8222-222222222222';
const previous = { version: { id: restored, tag: 'b'.repeat(40) }, failed: 0, defects: [] };
const first = { version: { id, tag: sha }, failed: 1, defects: ['asset /assets/app.js'] };
const evidence = { previous, first, second: first, id, sha };
const active = (version_id) => ({ versions: [{ version_id, percentage: 100 }] });

test('staging has local objects, a distinct limiter and no production addresses or secret values', () => {
  const source = readFileSync(new URL('../apps/worker/wrangler.jsonc', import.meta.url), 'utf8');
  const config = stagingConfig(source);
  assert.equal(config.name, 'tangwong-staging');
  assert.equal(config.workers_dev, true);
  assert.equal(config.routes, undefined);
  assert.equal(config.previews, undefined);
  assert.throws(() => stagingConfig(source.replace('"new_sqlite_classes"', '"transferred_classes"')));
  assert.equal(config.assets.directory, '../../web/dist');
  assert.equal(config.vars.ALLOWED_ORIGINS, '');
  assert.ok(config.ratelimits.every((limit) => limit.namespace_id !== '1001'));
  const objects = config.durable_objects.bindings;
  assert.ok(objects.some((b) => b.name === 'SPACE'));
  assert.ok(objects.every((b) => !b.script_name));
  assert.throws(() => stagingConfig(source.replace('"SPACE"', '"SPACE", "script_name":"tangwong"')));
});

test('extract the version from one deploy record only, never from banner text or other Workers', () => {
  const record = JSON.stringify({ type: 'deploy', worker_name: 'tangwong', version_id: id });
  assert.equal(releaseId(`{"type":"wrangler"}\n${record}\n`), id);
  assert.throws(() => releaseId(record.replace('tangwong', 'unrelated')));
  assert.throws(() => releaseId(`${record}\n${record}`));
  assert.throws(() => releaseId(record.replace(id, 'invalid')));
});

test('the release command binds each target to its own Wrangler output and refuses cross-environment records', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'tangwong-release-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const output = join(dir, 'output');
  const cli = fileURLToPath(new URL('./delivery.mjs', import.meta.url));
  const run = (target, command = 'release') =>
    promisify(execFile)(process.execPath, [cli, command, target], {
      env: { RUNNER_TEMP: dir, GITHUB_OUTPUT: output, GITHUB_REF: 'refs/heads/main', GITHUB_SHA: sha },
    });
  const production = JSON.stringify({ type: 'deploy', worker_name: 'tangwong', version_id: restored });
  const staging = JSON.stringify({ type: 'deploy', worker_name: 'tangwong-staging', version_id: id });
  writeFileSync(join(dir, 'production.ndjson'), production);
  writeFileSync(join(dir, 'staging.ndjson'), staging);
  await run('staging');
  await run('production');
  await assert.rejects(run('staging', 'rollback'), /Invalid deployment target/);
  writeFileSync(join(dir, 'staging.ndjson'), production);
  writeFileSync(join(dir, 'production.ndjson'), staging);
  await assert.rejects(run('staging'));
  await assert.rejects(run('production'));
  assert.equal(readFileSync(output, 'utf8'), `version=${id}\nversion=${restored}\n`);
});

test('rollback requires two identical confirmed failures of the exact new version and a healthy previous release', () => {
  assert.equal(verifyEvidence(evidence), previous.version);
  for (const unexpected of [
    { previous: { ...previous, failed: 1 } },
    { previous: { ...previous, version: { id: restored, tag: sha } } },
    { first: { ...first, version: previous.version } },
    { second: { ...first, version: null } },
    { second: { ...first, version: { ...first.version, tag: 'c'.repeat(40) } } },
    { second: { ...first, defects: ['nosniff'] } },
    { second: { ...first, defects: [] } },
    { second: { ...first, failed: 2 } },
  ])
    assert.throws(() => verifyEvidence({ ...evidence, ...unexpected }));
});

test('worker, protocol, configuration and migration differences require manual review', () => {
  assert.ok(webOnly(['apps/web/src/main.tsx', 'DEVLOG.md']));
  for (const path of [
    'apps/worker/src/space-do.ts',
    'pnpm-lock.yaml',
    'apps/worker/wrangler.jsonc',
    'packages/protocol/src/index.ts',
  ]) {
    assert.equal(webOnly(['apps/web/src/main.tsx', path]), false);
  }
  assert.equal(webOnly([]), false);
});

test('refuse split traffic or a concurrent deployment before changing any traffic', async () => {
  for (const deployments of [
    [],
    [active(id)],
    [active(restored), active(id)],
    [active(id), active(id), active(restored)],
    [
      {
        versions: [
          { version_id: id, percentage: 50 },
          { version_id: restored, percentage: 50 },
        ],
      },
      active(restored),
    ],
    [active(id), { versions: [{ version_id: restored, percentage: 40 }] }],
  ]) {
    let writes = 0;
    await assert.rejects(
      rollback(
        (body) => {
          if (body) writes++;
          return { deployments };
        },
        id,
        restored,
      ),
    );
    assert.equal(writes, 0);
  }
});

test('send one explicit deployment with no override or blind retry', async () => {
  const writes = [];
  await rollback(
    (body) => {
      if (!body) return { deployments: [active(id), active(restored)] };
      writes.push(body);
      return body;
    },
    id,
    restored,
  );
  assert.equal(writes.length, 1);
  assert.equal(writes[0].force, undefined);
  assert.deepEqual(writes[0].versions, active(restored).versions);
});

test('detect tracked secrets without rejecting example keys and test variables', () => {
  assert.equal(finding('apps/worker/.dev.vars', ''), 'credential file');
  assert.equal(finding('.env.production', ''), 'credential file');
  assert.equal(finding('sample.txt', '-----BEGIN ' + 'OPENSSH PRIVATE KEY-----'), 'private key');
  assert.equal(finding('index.ts', `ghp_${'x'.repeat(36)}`), 'GitHub token');
  assert.equal(finding('config.json', `{"SESSION_SECRET":"${'x'.repeat(42)}"}`), 'secret value');
  assert.equal(finding('.dev.vars.example', 'SESSION_SECRET=replace-with-32-random-bytes'), undefined);
  assert.equal(finding('config.ts', 'const ADMIN_TOKEN = process.env.ADMIN_TOKEN'), undefined);
  // Every secret that a workflow or the Worker is given is known by name.
  const workflows = new URL('../.github/workflows/', import.meta.url);
  const used = readdirSync(workflows).flatMap((file) =>
    [...readFileSync(new URL(file, workflows), 'utf8').matchAll(/\bsecrets\.([A-Z_]+)/g)].map(([, name]) => name),
  );
  const vars = readFileSync(new URL('../apps/worker/.dev.vars.example', import.meta.url), 'utf8');
  used.push(...[...vars.matchAll(/^(?:# )?([A-Z_]+)=/gm)].map(([, name]) => name));
  // These two are files with a private key, which is found by its first line.
  const files = new Set(['ART_DEPLOY_KEY', 'NOTARY_KEY']);
  const secret = [...new Set(used)].filter((name) => /SECRET|TOKEN|PASSWORD|CERTIFICATE|_KEY$/.test(name));
  assert.ok(secret.length > 15, `only ${secret.length} names found`);
  for (const name of secret)
    if (!files.has(name)) assert.equal(finding('config.env', `${name}=${'x'.repeat(42)}`), 'secret value', name);
});

test('only a confirmed release with faulty content produces actionable web evidence', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'tangwong-smoke-'));
  const report = join(dir, 'report.json');
  const smoke = fileURLToPath(new URL('./smoke.mjs', import.meta.url));
  const html = '<div id="root"></div><script src="/assets/app.js"></script>';
  writeFileSync(join(dir, 'index.html'), html);
  mkdirSync(join(dir, 'assets'));
  writeFileSync(join(dir, 'assets/lazy.js'), 'ok');
  let asset = 200;
  let lazy = 200;
  let pilot = [404, 'text/plain', 'Not found'];
  let level = 0;
  const server = createServer((req, res) => {
    res.setHeader('Content-Security-Policy', "script-src 'self'; frame-ancestors 'none'");
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (req.url === '/' || req.url === '/privacy') return res.end(html);
    if (req.url === '/_pilot/premade-01.png')
      return res.writeHead(pilot[0], { 'Content-Type': pilot[1] }).end(pilot[2]);
    if (req.url === '/chars/farm/body/Body_2.png')
      return res.writeHead(404, { 'Content-Type': 'text/plain' }).end('no');
    if (req.url === '/assets/lazy.js')
      return res.writeHead(lazy, { 'Content-Type': 'application/javascript' }).end('ok');
    if (req.url === '/api/does-not-exist') return res.writeHead(404).end();
    if (req.url === '/sw.js' || req.url === '/assets/app.js') {
      return res.writeHead(req.url === '/sw.js' ? 200 : asset, { 'Content-Type': 'application/javascript' }).end('ok');
    }
    res.end(
      JSON.stringify({ ok: true, version: { id, tag: sha }, me: null, name: 'TangWong', app: 'TangWong', level }),
    );
  });
  t.after(() => {
    server.close();
    rmSync(dir, { recursive: true, force: true });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const run = async (version, exit) => {
    const invocation = promisify(execFile)(process.execPath, [
      smoke,
      `http://127.0.0.1:${server.address().port}`,
      '--wait',
      '0',
      '--expect-id',
      version,
      '--expect-tag',
      sha,
      '--report',
      report,
      '--dist',
      dir,
    ]);
    if (exit) await assert.rejects(invocation, { code: exit });
    else await invocation;
    return JSON.parse(readFileSync(report, 'utf8'));
  };
  assert.equal((await run(id, 0)).failed, 0);
  // An older version with the same SHA and perfectly healthy assets must not pass a redeploy.
  assert.deepEqual(await run(restored, 1), { version: null, failed: 1, defects: [] });
  asset = 404;
  assert.deepEqual(await run(id, 1), first);
  const ambiguous = { version: { id, tag: sha }, failed: 1, defects: [] };
  asset = 503;
  assert.deepEqual(await run(id, 1), ambiguous);
  asset = 200;
  lazy = 404;
  assert.deepEqual(await run(id, 1), ambiguous);
  lazy = 200;
  pilot = [200, 'text/html; charset=utf-8', html];
  assert.equal((await run(id, 0)).failed, 0);
  // Files that take a lot of room are no outage. No answer about them is one.
  level = 2;
  assert.equal((await run(id, 0)).failed, 0);
  level = undefined;
  assert.deepEqual(await run(id, 1), ambiguous);
  level = 0;
  for (pilot of [
    [200, 'image/png', 'image'],
    [200, 'text/html', 'not a fallback page'],
    [429, 'text/plain', 'try later'],
    [503, 'text/html', html],
  ])
    assert.deepEqual(await run(id, 1), ambiguous);
  // A transient route failure must disqualify even a reproducible entry-asset failure.
  asset = 404;
  const mixed = await run(id, 1);
  assert.equal(mixed.failed, 2);
  assert.throws(() => verifyEvidence({ ...evidence, first: mixed, second: mixed }), /Ambiguous/);
});

test('what is not ready yet is asked again, and a bot challenge on the public address still counts as reachable', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'tangwong-smoke-'));
  const report = join(dir, 'report.json');
  const smoke = fileURLToPath(new URL('./smoke.mjs', import.meta.url));
  const html = '<div id="root"></div><script src="/assets/app.js"></script>';
  writeFileSync(join(dir, 'index.html'), html);
  mkdirSync(join(dir, 'assets'));
  writeFileSync(join(dir, 'assets/lazy.js'), 'ok');
  // The new lazy chunk answers with the SPA fallback until `fallbacks` requests have gone by.
  let fallbacks = 0;
  // A Durable Object restarts with the new build, and fails `restarts` requests while it does.
  let restarts = 0;
  const worker = createServer((req, res) => {
    res.setHeader('Content-Security-Policy', "script-src 'self'; frame-ancestors 'none'");
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (req.url === '/' || req.url === '/privacy') return res.end(html);
    if (['/_pilot/premade-01.png', '/chars/farm/body/Body_2.png'].includes(req.url))
      return res.writeHead(404, { 'Content-Type': 'text/plain' }).end('no');
    if (req.url === '/api/does-not-exist') return res.writeHead(404).end();
    if (req.url === '/assets/lazy.js' && fallbacks-- > 0)
      return res.writeHead(200, { 'Content-Type': 'text/html' }).end(html);
    if (req.url === '/sw.js' || req.url.startsWith('/assets/'))
      return res.writeHead(200, { 'Content-Type': 'application/javascript' }).end('ok');
    if (req.url === '/api/health/files' && restarts-- > 0) return res.writeHead(500).end('{}');
    res.end(
      JSON.stringify({ ok: true, version: { id, tag: sha }, me: null, name: 'TangWong', app: 'TangWong', level: 0 }),
    );
  });
  // What Bot Fight Mode sends a datacenter, or an edge that is down.
  let edge = [403, { 'Content-Type': 'text/html', 'cf-mitigated': 'challenge' }];
  const domain = createServer((_req, res) => res.writeHead(edge[0], edge[1]).end('<title>Just a moment...</title>'));
  t.after(() => {
    worker.close();
    domain.close();
    rmSync(dir, { recursive: true, force: true });
  });
  for (const server of [worker, domain]) await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const run = async (wait, exit) => {
    const invocation = promisify(execFile)(process.execPath, [
      smoke,
      `http://127.0.0.1:${worker.address().port}`,
      ...['--wait', String(wait), '--expect-tag', sha, '--report', report, '--dist', dir],
      ...['--edge', `http://127.0.0.1:${domain.address().port}`],
    ]);
    const { stdout } = exit ? { stdout: '' } : await invocation;
    if (exit) await assert.rejects(invocation, { code: exit });
    return { ...JSON.parse(readFileSync(report, 'utf8')), stdout };
  };

  fallbacks = 1;
  restarts = 1;
  const settled = await run(10, 0);
  assert.equal(settled.failed, 0);
  assert.equal(settled.stdout.match(/1 address\(es\) not ready yet, asking again/g)?.length, 2);
  assert.match(settled.stdout, /✓ public address \(127\.0\.0\.1:\d+, behind a Cloudflare bot challenge\)/);

  // With --wait 0 the file is asked once: a lazy chunk is not an entry asset, so this is no evidence for a rollback.
  fallbacks = 1;
  assert.deepEqual(await run(0, 1), { version: { id, tag: sha }, failed: 1, defects: [], stdout: '' });

  restarts = 1;
  assert.deepEqual(await run(0, 1), { version: { id, tag: sha }, failed: 1, defects: [], stdout: '' });

  // A public address that fails for real is reported, but it is not a web defect either.
  edge = [503, { 'Content-Type': 'text/plain' }];
  assert.deepEqual(await run(0, 1), { version: { id, tag: sha }, failed: 1, defects: [], stdout: '' });
});
