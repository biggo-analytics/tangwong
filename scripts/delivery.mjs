/** Release controls used only by the protected main branch workflow. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const SHA = /^[a-f0-9]{40}$/;
const WORKER = 'tangwong';
const STAGING_WORKER = 'tangwong-staging';

// The deployment file is written inside apps/worker/.wrangler. Never copy production routes, secrets,
// services or bindings to another script. Every object is created in staging's own namespace.
export function stagingConfig(jsonc) {
  const source = JSON.parse(jsonc.replace(/^\s*\/\/.*$/gm, ''));
  assert.equal(source.name, WORKER);
  for (const migration of source.migrations) {
    assert.ok(!migration.transferred_classes, 'Review cross-Worker class transfers before staging');
  }
  const bindings = source.durable_objects.bindings.map(({ name, class_name, ...other }) => {
    assert.equal(Object.keys(other).length, 0, 'Review non-local Durable Object bindings before staging');
    return { name, class_name };
  });
  return {
    name: STAGING_WORKER,
    workers_dev: true,
    preview_urls: false,
    main: '../src/index.ts',
    compatibility_date: source.compatibility_date,
    compatibility_flags: source.compatibility_flags,
    assets: { ...source.assets, directory: '../../web/dist' },
    migrations: source.migrations,
    durable_objects: { bindings },
    ratelimits: source.ratelimits.map((limit, i) => ({ ...limit, namespace_id: String(2001 + i) })),
    vars: { APP_NAME: 'ตั้งวง (staging)', ALLOWED_ORIGINS: '' },
    version_metadata: source.version_metadata,
    observability: { enabled: true },
  };
}

/** Use the version produced by this invocation, even if the same SHA was deployed before. */
export function releaseId(records, worker = WORKER) {
  const releases = records
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line))
    .filter((record) => record.type === 'deploy');
  assert.equal(releases.length, 1, 'Expected one Wrangler deployment record');
  const [release] = releases;
  assert.equal(release.worker_name, worker);
  assert.match(release.version_id, UUID);
  return release.version_id;
}

export function verifyEvidence({ previous, first, second, id, sha }) {
  assert.match(id, UUID);
  assert.match(sha, SHA);
  assert.equal(previous.failed, 0, 'Previous version was not healthy');
  assert.match(previous.version?.id, UUID);
  assert.match(previous.version?.tag, SHA);
  assert.notEqual(previous.version.id, id);
  assert.notEqual(previous.version.tag, sha);
  for (const report of [first, second]) {
    assert.equal(report.version?.id, id, 'Could not confirm the new version at the edge');
    assert.equal(report.version?.tag, sha);
    assert.ok(Array.isArray(report.defects) && report.defects.length > 0, 'No confirmed web failure');
    assert.equal(report.failed, report.defects.length, 'Ambiguous smoke failure');
  }
  assert.deepEqual(first.defects, second.defects, 'Inconsistent smoke failures');
  return previous.version;
}

export function webOnly(paths) {
  return paths.length > 0 && paths.every((path) => /^(apps\/web\/|docs\/|DEVLOG\.md$|CHANGELOG\.md$)/.test(path));
}

function onlyVersion(deployment) {
  assert.equal(deployment?.versions?.length, 1, 'Refusing a missing or split deployment');
  const [version] = deployment.versions;
  assert.equal(version.percentage, 100);
  return version.version_id;
}

export async function rollback(api, currentId, previousId) {
  // The Workers API returns active deployments newest first. Check immediately before changing traffic.
  const { deployments } = await api();
  assert.equal(onlyVersion(deployments[0]), currentId, 'A different deployment is serving traffic');
  assert.equal(onlyVersion(deployments[1]), previousId, 'Another deployment intervened');
  // No force, no blind retries. Cloudflare must still reject any incompatible secrets or migrations.
  const result = await api({
    strategy: 'percentage',
    versions: [{ version_id: previousId, percentage: 100 }],
    annotations: { 'workers/message': `Revert failed web deployment ${currentId}` },
  });
  assert.equal(onlyVersion(result), previousId, 'Unexpected rollback response');
}

async function deployments(body) {
  const { CLOUDFLARE_ACCOUNT_ID: account, CLOUDFLARE_API_TOKEN: token } = process.env;
  assert.match(account, /^[a-f0-9]{32}$/i);
  assert.ok(token);
  const url = `https://api.cloudflare.com/client/v4/accounts/${account}/workers/scripts/${WORKER}/deployments`;
  const response = await fetch(url, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    redirect: 'error',
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok)
    throw new Error(`Cloudflare deployments returned HTTP ${response.status}. Check the deployment manually.`);
  const data = await response.json();
  assert.ok(data.success, 'Cloudflare did not confirm the deployment');
  return data.result;
}

async function main(command, target = 'production') {
  if (command === 'staging') {
    const config = stagingConfig(readFileSync('apps/worker/wrangler.jsonc', 'utf8'));
    mkdirSync('apps/worker/.wrangler', { recursive: true });
    writeFileSync('apps/worker/.wrangler/staging.json', JSON.stringify(config, null, 2));
    return;
  }
  const { RUNNER_TEMP: dir, GITHUB_OUTPUT: output, GITHUB_SHA: sha } = process.env;
  assert.equal(process.env.GITHUB_REF, 'refs/heads/main');
  assert.ok(target === 'production' || (command === 'release' && target === 'staging'), 'Invalid deployment target');
  const worker = target === 'staging' ? STAGING_WORKER : WORKER;
  const id = releaseId(readFileSync(join(dir, `${target}.ndjson`), 'utf8'), worker);
  if (command === 'release') {
    appendFileSync(output, `version=${id}\n`);
    return;
  }
  assert.equal(command, 'rollback');
  const read = (name) => JSON.parse(readFileSync(join(dir, name), 'utf8'));
  const previous = verifyEvidence({
    previous: read('previous.json'),
    first: read('first.json'),
    second: read('second.json'),
    id,
    sha,
  });
  execFileSync('git', ['merge-base', '--is-ancestor', previous.tag, sha]);
  const paths = execFileSync('git', ['diff', '--no-renames', '--name-only', '-z', previous.tag, sha], {
    encoding: 'utf8',
  })
    .split('\0')
    .filter(Boolean);
  assert.ok(webOnly(paths), 'Changes outside the web client require a maintainer to review rollback compatibility');
  await rollback(deployments, id, previous.id);
  appendFileSync(output, `previous=${previous.id}\n`);
  console.log(`Restored Worker version ${previous.id}. Check the smoke result before taking further action.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  await main(process.argv[2], process.argv[3]);
