import { env, runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test';
import type { MonitorOverview, SpaceServerMsg } from '@tangwong/protocol';
import { sign } from 'hono/jwt';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { DirectoryDO } from '../src/directory-do';
import { directory } from '../src/house-wipe';
import app from '../src/index';
import { addCounters, WINDOW } from '../src/metrics';
import type { SpaceDO } from '../src/space-do';
import { api, connect, json, newHouse, ORIGIN, signup } from './helpers';

const path = '/api/monitor/overview';
const aud = 'monitor-test';
const dir = () => directory(env);
const options = () => ({ ...env, MONITOR_ACCESS_TEAM: crypto.randomUUID(), MONITOR_ACCESS_AUD: aud });
afterEach(() => vi.restoreAllMocks());
beforeEach(async () => {
  await runInDurableObject(dir(), (_o: DirectoryDO, state) => {
    for (const table of ['houses', 'reports', 'disabled', 'monitor_presence', 'monitor_bins', 'monitor_versions'])
      state.storage.sql.exec(`DELETE FROM ${table}`);
  });
});

async function fixture() {
  const bindings = options();
  const iss = `https://${bindings.MONITOR_ACCESS_TEAM}.cloudflareaccess.com`;
  const pair = (await crypto.subtle.generateKey(
    { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, hash: 'SHA-256', publicExponent: new Uint8Array([1, 0, 1]) },
    true,
    ['sign', 'verify'],
  )) as CryptoKeyPair;
  const key = { kid: 'current', alg: 'RS256' };
  const secret = { ...((await crypto.subtle.exportKey('jwk', pair.privateKey)) as JsonWebKey), ...key };
  const pub = { ...((await crypto.subtle.exportKey('jwk', pair.publicKey)) as JsonWebKey), ...key };
  const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json({ keys: [pub] }));
  const request = async (query = '', extra: Record<string, unknown> = {}, method = 'GET', route = path) => {
    const token = await sign(
      { iss, aud: [aud], exp: Date.now() / 1000 + 50, sub: 'operator', type: 'app', ...extra },
      secret,
    );
    return app.request(
      ORIGIN + route + query,
      { method, headers: { 'Cf-Access-Jwt-Assertion': token, 'Content-Type': 'application/json' } },
      bindings,
    );
  };
  return { request, fetch, iss };
}

it('keeps the viewer disabled without a dedicated app and separate from both member and operator credentials', async () => {
  const { cookie } = await signup('ทดสอบ');
  expect((await api(path, { cookie })).status).toBe(404);
  const r = await app.request(
    ORIGIN + path,
    { headers: { Cookie: cookie, Authorization: `Bearer ${(env as Env).ADMIN_TOKEN}` } },
    options(),
  );
  expect(r.status).toBe(401);
  expect((await app.request(ORIGIN + path, {}, { ...options(), MONITOR_ACCESS_TEAM: 'bad.team' })).status).toBe(404);
});
it('requires a signed human application token for this issuer and audience and rejects writes', async () => {
  const { request, fetch, iss } = await fixture();
  for (const extra of [
    { exp: 1 },
    { exp: undefined },
    { aud: ['other'] },
    { iss: 'other' },
    { type: 'org' },
    { sub: '' },
    { nbf: Date.now() / 1000 + 120 },
  ]) {
    expect((await request('', extra)).status).toBe(403);
  }
  expect((await request('', {}, 'POST')).status).toBe(404);
  expect((await request()).status).toBe(200);
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(fetch.mock.calls[0]![0]).toBe(`${iss}/cdn-cgi/access/certs`);
});
it('fails closed when keys are unavailable or do not match', async () => {
  const { request, fetch } = await fixture();
  fetch
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce(Response.json({ keys: [] }))
    .mockResolvedValueOnce(Response.json({ keys: [{ kid: 'different' }] }));
  expect((await request()).status).toBe(503);
  expect((await request()).status).toBe(503);
  expect((await request()).status).toBe(403);
});
it('counts all reports, returns only aggregates and never grants a mutation', async () => {
  const { cookie, uid } = await signup('สมาชิกส่วนตัว');
  const house = await newHouse(cookie);
  const ws = await connect<SpaceServerMsg>(`/api/houses/${house.id}/ws`, cookie);
  await ws.next('welcome');
  try {
    for (let i = 0; i < 26; i++)
      await dir().report(`report${i}`, `private${i}`, i ? 'bug' : 'privacy', 'เนื้อหาลับ', Date.now());
    await dir().setEnabled('newHouses', false);
    const { request } = await fixture();
    const res = await request(`?id=${house.id}`);
    expect(res.headers.get('Cache-Control')).toContain('no-store');
    const data = await json<MonitorOverview>(res);
    expect(data).toMatchObject({
      total: 1,
      next: null,
      capacity: 50,
      flags: { newHouses: false },
      unavailable: [],
      houses: [{ id: house.id, members: 1, onlineUsers: 1, online: 1, daily: 1 }],
    });
    expect(data.queue).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ category: 'bug', count: 25 }),
        expect.objectContaining({ category: 'privacy', count: 1 }),
      ]),
    );
    for (const value of [uid, 'สมาชิกส่วนตัว', 'private', 'เนื้อหาลับ', 'report25'])
      expect(JSON.stringify(data)).not.toContain(value);
    expect(await json(request('?id=zzzzzzzzzz'))).toMatchObject({ houses: [], unavailable: [], total: 1 });
  } finally {
    ws.ws.close();
  }
});
it('paginates past unreadable houses and bounds the lookup', async () => {
  for (let i = 10; i <= 30; i++) await dir().touch({ id: `abcdefgh${i}`, name: 'old', created: 1, active: 1 });
  const { request } = await fixture();
  for (const q of ['?id=short', '?after=..', '?id=abcdefgh10&after=abcdefgh11'])
    expect((await request(q)).status).toBe(400);
  const page = await json<MonitorOverview>(request());
  expect(page.unavailable).toHaveLength(20);
  expect(page.houses).toEqual([]);
  expect(page.next).toBe('abcdefgh29');
  expect(await json(request(`?after=${page.next}`))).toMatchObject({
    next: null,
    total: 21,
    unavailable: ['abcdefgh30'],
  });
});

it('deduplicates three open connections across two houses and never exposes the identity', async () => {
  const { cookie, uid } = await signup('ทดสอบ');
  const a = await newHouse(cookie),
    b = await newHouse(cookie);
  const sockets = await Promise.all([a, a, b].map((h) => connect<SpaceServerMsg>(`/api/houses/${h.id}/ws`, cookie)));
  try {
    await Promise.all(sockets.map((s) => s.next('welcome')));
    for (const h of [a, b]) {
      await dir().occupancy(h.id, 2, true);
      await dir().occupancy(h.id, 1, false);
    }
    const { request } = await fixture();
    const get = () => request('', {}, 'GET', '/api/monitor/live');
    const live = await json(get());
    expect(live).toMatchObject({ users: 1, known: 2, sampled: 2, homes: 2, connections: 3, rooms: 0, games: 0 });
    expect(JSON.stringify(live)).not.toContain(uid);
    await dir().remove(b.id);
    await dir().occupancy(b.id, 3, true);
    expect(await json(get())).toMatchObject({ users: 1, known: 1, connections: 2 });
  } finally {
    for (const s of sockets) s.ws.close();
  }
});
it('strictly bounds client samples, groups only counters and removes expired bins', async () => {
  const { cookie } = await signup('ทดสอบ');
  const bindings = options();
  const submit = (value: unknown, session = cookie) =>
    app.request(
      `${ORIGIN}/api/quality`,
      { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: session }, body: JSON.stringify(value) },
      bindings,
    );
  const voice = { kind: 'voice', jitter: 40, sfu: true };
  expect((await submit(voice, '')).status).toBe(401);
  for (const sample of [
    { ...voice, id: 'private' },
    { ...voice, jitter: -1 },
    { ...voice, jitter: 1.1 },
    { ...voice, jitter: 5001 },
  ])
    expect((await submit(sample)).status).toBe(400);
  expect((await submit(voice)).status).toBe(204);
  expect((await submit({ kind: 'ready', reconnect: true, ms: 200 })).status).toBe(204);
  const until = (await dir().live()).until;
  await runInDurableObject(dir(), (_o: DirectoryDO, state) =>
    state.storage.sql.exec('UPDATE monitor_bins SET at=?', until - 300000).toArray(),
  );
  expect((await dir().live()).counts).toMatchObject({
    ready: 1,
    readyMs: 200,
    reconnect: 1,
    voice: 1,
    jitterHigh: 1,
    jitterMs: 40,
    sfu: 1,
  });
  await runInDurableObject(dir(), (_o: DirectoryDO, state) =>
    state.storage.sql.exec('UPDATE monitor_bins SET at=0').toArray(),
  );
  await runDurableObjectAlarm(dir());
  await runInDurableObject(dir(), (_o: DirectoryDO, state) => {
    expect(state.storage.sql.exec('SELECT * FROM monitor_bins').toArray()).toHaveLength(0);
  });
});

it('groups completed buckets and weights HTTP samples per release even during a rollout', async () => {
  const until = (await dir().live()).until;
  await runInDurableObject(dir(), (_o: DirectoryDO, state) => {
    const sql = state.storage.sql;
    addCounters(sql, { http: 1, httpMs: 200, 'game.xo': 2 }, until - WINDOW, 'one');
    addCounters(sql, { http: 3, httpMs: 60, http5xx: 1 }, until - WINDOW, 'two');
    addCounters(sql, { http: 1, httpMs: 20 }, until - WINDOW * 2, 'one');
    addCounters(sql, { join: 100 }, until - 13 * WINDOW);
    addCounters(sql, { join: 500 }, until);
  });
  const { request } = await fixture();
  const get = (hours: string) => request(`?hours=${hours}`, {}, 'GET', '/api/monitor/analytics');
  expect((await get('0')).status).toBe(400);
  expect(await json(get('1'))).toMatchObject({
    until,
    step: WINDOW,
    counts: { http: 5, httpMs: 280, 'game.xo': 2 },
    bins: [
      { at: until - WINDOW * 2, counts: { http: 1 } },
      { at: until - WINDOW, counts: { http: 4 } },
    ],
    versions: [
      { version: 'one', requests: 2, ms: 220, errors: 0 },
      { version: 'two', requests: 3, ms: 60, errors: 1 },
    ],
  });
  expect(await json(get('24'))).toMatchObject({
    step: 3600000,
    bins: [{ counts: { join: 100 } }, { counts: { http: 5 } }],
  });
  expect(await json(get('168'))).toMatchObject({ step: 21600000, bins: [{ counts: { http: 5, join: 100 } }] });
});

it('reads only registered houses and reports membership cohorts without names or IDs', async () => {
  const { cookie, uid } = await signup('ชื่อเฉพาะ');
  const { id } = await newHouse(cookie);
  const { request } = await fixture();
  const detail = (id: string) => request('', {}, 'GET', `/api/monitor/houses/${id}`);
  expect((await detail('zzzzzzzzzz')).status).toBe(404);
  await dir().touch({ id: 'zzzzzzzzzz', created: 1, active: 1, name: 'missing' });
  expect((await detail('zzzzzzzzzz')).status).toBe(404);
  const day = Math.floor(Date.now() / 86400000);
  await runInDurableObject(env.SPACE.get(env.SPACE.idFromName(id)), (_o: SpaceDO, state) => {
    const sql = state.storage.sql;
    sql.exec('UPDATE members SET joined=?', (day - 7) * 86400000);
    sql.exec('INSERT OR REPLACE INTO house_visit VALUES (?,?)', uid, day);
  });
  const result = await json(detail(id));
  expect(result).toMatchObject({ cohorts: [{ age: 7, members: 1, returned: 1 }], files: { fileCount: 0, used: 0 } });
  expect(JSON.stringify(result)).not.toContain(uid);
  expect(JSON.stringify(result)).not.toContain('ชื่อเฉพาะ');
});
