/** Rehearse local recovery on a fresh pair of workerd instances. No credentials, caller paths or target URLs. */
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { unstable_dev } from 'wrangler';
import { backup } from '../../../scripts/backup.mjs';
import { stagingConfig } from '../../../scripts/delivery.mjs';

const fresh = () => randomBytes(32).toString('hex');
const source = fileURLToPath(new URL('../src/index.ts', import.meta.url));
// macOS exposes its temporary directory through /var. Use the physical path for the archive's strict directory checks.
const temp = realpathSync.native(mkdtempSync(join(tmpdir(), 'tangwong-drill-')));
const config = join(temp, 'wrangler.json');
const archive = join(temp, 'local.twbackup');
const key = fresh();
const vars = { SESSION_SECRET: fresh(), ADMIN_TOKEN: fresh() };
let cookie;

async function run(state, check) {
  const worker = await unstable_dev(source, {
    config,
    local: true,
    ip: '127.0.0.1',
    port: 0,
    inspectorPort: 0,
    inspect: false,
    envFiles: [],
    vars,
    persist: true,
    persistTo: join(temp, state),
    logLevel: 'error',
    experimental: { forceLocal: true, disableDevRegistry: true, disableExperimentalWarning: true, watch: false },
  });
  try {
    const api = async (path, data, status = 200) => {
      const headers = { 'Content-Type': 'application/json' };
      if (path.startsWith('/admin/')) headers.Authorization = `Bearer ${vars.ADMIN_TOKEN}`;
      else if (cookie) headers.Cookie = cookie;
      const res = await worker.fetch(`/api${path}`, {
        method: data ? 'POST' : 'GET',
        headers,
        body: JSON.stringify(data),
      });
      assert.equal(res.status, status, `${path} returned HTTP ${res.status}`);
      if (path === '/me') cookie = res.headers.get('Set-Cookie')?.split(';')[0];
      return res.json();
    };
    return await check(api);
  } finally {
    await worker.stop();
  }
}

try {
  const settings = stagingConfig(readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8'));
  delete settings.assets;
  writeFileSync(config, JSON.stringify({ ...settings, name: 'tangwong-local-drill', main: source }));
  const { id, receipt } = await run('before', async (api) => {
    await api('/me', { name: 'Recovery', look: { skin: 1, hair: 2, style: 'bob', shirt: 3, pattern: 'stripe' } });
    assert.ok(cookie);
    const { house } = await api('/houses', { name: 'Recovery drill' }, 201);
    const report = await api('/reports', { category: 'bug', message: 'Local drill' }, 201);
    await api('/admin/features', { name: 'newHouses', enabled: false });
    return { id: house.id, receipt: report.id };
  });
  // Neither runtime may hold the SQLite files open during the snapshot or restore.
  backup(['create', archive, join(temp, 'before')], key);
  backup(['restore', archive, join(temp, 'after')], key);
  await run('after', async (api) => {
    const view = await api('/admin/overview');
    assert.deepEqual(
      view.houses.map((h) => h.id),
      [id],
    );
    assert.deepEqual(
      view.reports.map((r) => r.id),
      [receipt],
    );
    assert.equal(view.flags.newHouses, false);
    assert.equal((await api(`/houses/${id}`)).house.role, 'owner');
    await api('/houses', { name: 'creation remains paused' }, 503);
    await api(`/admin/reports/${receipt}/close`, {});
    assert.equal((await api('/admin/overview')).pending, 0);
  });
  console.log('Local recovery verified: membership, house, report, feature flag and post-restore writes.');
} finally {
  rmSync(temp, { recursive: true, force: true });
}
