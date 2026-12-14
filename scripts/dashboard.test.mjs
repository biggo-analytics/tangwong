import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createServer } from 'node:http';
import test from 'node:test';
import { promisify } from 'node:util';
import { dashboard } from '../apps/worker/scripts/dashboard.mjs';

test('offline operations snapshot escapes untrusted names and omits sender identity', () => {
  const sample = {
    houses: [
      {
        id: 'abcd',
        name: '</td><script>bad()</script>',
        members: 1,
        onlineUsers: 1,
        online: 2,
        daily: 1,
        storageBytes: 1024,
      },
    ],
    reports: [{ id: 'a', created: 0, category: 'bug', message: '\x1b[31m\n<img src=x>', sender: 'secret-uid' }],
    flags: { musicSearch: false },
    directoryBytes: 40,
    unavailable: ['houseid123'],
    total: 20,
    pending: 4,
    musicUnits: 202,
    next: 'nextpage01',
  };
  const html = dashboard(sample, true);
  assert.match(html, /&lt;script&gt;/);
  assert.match(html, /Paused/);
  assert.match(html, /Partial totals.*houseid123/);
  assert.doesNotMatch(html, /<script|<img|secret-uid/);
  const terminal = dashboard(sample);
  assert.ok(!terminal.includes('\x1b'));
  assert.match(terminal, /Open connections {2}2/);
  assert.match(terminal, /dashboard nextpage01/);
});

test('operator mutations require valid input and a positive API acknowledgement', async (t) => {
  let hits = 0;
  let body = '<html>Unexpected SPA fallback</html>';
  const server = createServer((req, res) => {
    hits++;
    if (req.url !== '/api/admin/features' || req.method !== 'POST') res.statusCode = 400;
    res.end(body);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const env = { TANGWONG_URL: `http://127.0.0.1:${server.address().port}`, TANGWONG_ADMIN_TOKEN: 'local-mock-only' };
  const run = (...args) => promisify(execFile)(process.execPath, ['apps/worker/scripts/admin.mjs', ...args], { env });
  const feature = () => run('feature', 'reports', 'off', '--yes');
  await assert.rejects(run('feature', 'reports', 'off'), /--yes/);
  await assert.rejects(run('delete', '../houses', '--yes'), /Invalid house ID/);
  await assert.rejects(run('forget-account', 'bad', '--yes'), /Invalid user ID/);
  assert.equal(hits, 0);
  await assert.rejects(feature(), /No acknowledgement/);
  body = '{"ok":false}';
  await assert.rejects(feature(), /No acknowledgement/);
  body = '{"ok":true}';
  assert.match((await feature()).stdout, /reports off/);
  assert.equal(hits, 3);
});

test('the membership backfill sends one approved page and rejects malformed progress', async (t) => {
  const requests = [];
  const next = 'abcdefghij.20';
  const server = createServer(async (req, res) => {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    requests.push([req.method, req.url, JSON.parse(raw)]);
    res.end(JSON.stringify({ ok: true, processed: 20, next }));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const env = { TANGWONG_URL: `http://127.0.0.1:${server.address().port}`, TANGWONG_ADMIN_TOKEN: 'local-mock-only' };
  const run = (...args) =>
    promisify(execFile)(process.execPath, ['apps/worker/scripts/admin.mjs', 'index-houses', ...args], { env });
  await assert.rejects(run('malformed', '--yes'), /Use index-houses/);
  await assert.rejects(run(), /Use index-houses/);
  assert.equal(requests.length, 0);
  assert.match((await run('--yes')).stdout, /Resume at abcdefghij\.20/);
  await assert.rejects(run(next, '--yes'), /Invalid indexing response/);
  assert.deepEqual(requests, [
    ['POST', '/api/admin/index-houses', { cursor: '' }],
    ['POST', '/api/admin/index-houses', { cursor: next }],
  ]);
});
