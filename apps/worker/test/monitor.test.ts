import {
  createExecutionContext,
  env,
  runDurableObjectAlarm,
  runInDurableObject,
  waitOnExecutionContext,
} from 'cloudflare:test';
import type { MonitorHistory, MonitorOverview, SpaceServerMsg } from '@tangwong/protocol';
import { sign } from 'hono/jwt';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { DirectoryDO } from '../src/directory-do';
import { directory } from '../src/house-wipe';
import app from '../src/index';
import { addCounters, WINDOW } from '../src/metrics';
import type { SpaceDO } from '../src/space-do';
import { enrollHouse } from '../src/subscriptions';
import { api, connect, json, LOOK, newHouse, ORIGIN, signup } from './helpers';

const path = '/api/monitor/overview';
/** Midnight in Asia/Bangkok (UTC+7) of a moment, as the history endpoint groups days. */
const thai = (ms: number) => Math.floor((ms + 25200000) / 86400000) * 86400000 - 25200000;
const aud = 'monitor-test';
const dir = () => directory(env);
const options = () => ({ ...env, MONITOR_ACCESS_TEAM: crypto.randomUUID(), MONITOR_ACCESS_AUD: aud });
afterEach(() => vi.restoreAllMocks());
beforeEach(async () => {
  // Counters lie in windows of five minutes by the wall clock. A test that runs over the end of one would find the
  // window that was still open when it began among the finished ones, so start early in the next one instead.
  const left = WINDOW - (Date.now() % WINDOW);
  if (left < 3_000) await new Promise((done) => setTimeout(done, left));
  await runInDurableObject(dir(), (_o: DirectoryDO, state) => {
    for (const table of [
      'houses',
      'reports',
      'disabled',
      'monitor_presence',
      'monitor_bins',
      'monitor_versions',
      'monitor_actions',
    ])
      state.storage.sql.exec(`DELETE FROM ${table}`);
  });
});

// Workerd's limiter survives across fixtures. A short random prefix can
// reuse another fixture's budget, so give each simulated client its own IP.
let clientNumber = 0;

async function fixture(operators?: string) {
  const clientIp = `2001:db8:1:${(++clientNumber).toString(16)}::1`;
  const bindings = { ...options(), MONITOR_OPERATOR_SUBS: operators };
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
  const request = async (
    query = '',
    extra: Record<string, unknown> = {},
    method = 'GET',
    route = path,
    payload?: unknown,
    origin?: string,
  ) => {
    const token = await sign(
      { iss, aud: [aud], exp: Date.now() / 1000 + 50, sub: 'operator', type: 'app', ...extra },
      secret,
    );
    const ctx = createExecutionContext();
    const res = await app.request(
      ORIGIN + route + query,
      {
        method,
        body: JSON.stringify(payload),
        headers: {
          ...(origin ? { Origin: origin } : {}),
          'CF-Connecting-IP': clientIp,
          'Cf-Access-Jwt-Assertion': token,
          'Content-Type': 'application/json',
        },
      },
      bindings,
      ctx,
    );
    await waitOnExecutionContext(ctx);
    return res;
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
it('shows how much mail went out today, in numbers only', async () => {
  const { cookie } = await signup('ผู้รับอีเมล');
  const { request } = await fixture();
  const mail = async () => (await json<MonitorOverview>(request())).mail;
  const before = (await mail())!;
  expect(before).toMatchObject({ on: true, most: 300, waiting: 0, paused: null });
  expect((await api('/api/me/email', { cookie, body: { address: 'monitor@example.test' } })).status).toBe(200);
  const after = (await mail())!;
  expect(after.sent).toBe(before.sent + 1);
  expect(JSON.stringify(after)).not.toContain('example.test');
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
  const voice = { rtt: 35, lossBps: 230, kind: 'voice', jitter: 40, sfu: true };
  expect((await submit(voice, '')).status).toBe(401);
  for (const sample of [
    { ...voice, id: 'private' },
    { ...voice, jitter: -1 },
    { ...voice, lossBps: 10001 },
    { ...voice, rtt: -1 },
    { ...voice, jitter: 1.1 },
    { ...voice, jitter: 5001 },
    { kind: 'coverage', expected: 0, missing: 0 },
    { kind: 'coverage', expected: 50, missing: 2 },
    { kind: 'coverage', expected: 2.5, missing: 1 },
    { kind: 'coverage', expected: 2, missing: -1 },
    { kind: 'coverage', expected: 2, missing: 1.5 },
    { kind: 'coverage', expected: 2, missing: 3 },
    { kind: 'coverage', expected: 2, missing: 1, sid: 4 },
    { kind: 'coverage', expected: 2, missing: 0, missingMs: 1 },
    { kind: 'coverage', expected: 2, missing: 1, missingMs: -1 },
    { kind: 'coverage', expected: 2, missing: 1, missingMs: 0.5 },
    { kind: 'coverage', expected: 2, missing: 1, missingMs: 86_400_001 },
  ])
    expect((await submit(sample)).status).toBe(400);
  // The visible tab sends network stats and coverage in the same sampling interval.
  const pair = await Promise.all([
    submit(voice),
    submit({ kind: 'coverage', expected: 49, missing: 49, missingMs: 49 * 86_400_000 }),
  ]);
  expect(pair.map((r) => r.status)).toEqual([204, 204]);
  expect((await submit({ kind: 'coverage', expected: 3, missing: 2, missingMs: 0 })).status).toBe(204);
  expect((await submit({ kind: 'coverage', expected: 3, missing: 3 })).status).toBe(204);
  expect((await submit({ kind: 'ready', reconnect: true, ms: 200 })).status).toBe(204);
  const until = (await dir().live()).until;
  await runInDurableObject(dir(), (_o: DirectoryDO, state) =>
    state.storage.sql.exec('UPDATE monitor_bins SET at=?', until - 300000).toArray(),
  );
  const coverage = { voiceExpected: 55, voiceMissing: 54, voiceMissingTimed: 51, voiceMissingMs: 49 * 86_400_000 };
  expect((await dir().analytics(1)).counts).toMatchObject(coverage);
  expect((await dir().live()).counts).toMatchObject({
    ...coverage,
    ready: 1,
    readyMs: 200,
    reconnect: 1,
    voice: 1,
    jitterHigh: 1,
    rtt: 1,
    rttMs: 35,
    loss: 1,
    lossBps: 230,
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
    releases: [
      { at: until - WINDOW * 2, version: 'one', requests: 1, ms: 20, errors: 0 },
      { at: until - WINDOW, version: 'one', requests: 1, ms: 200, errors: 0 },
      { at: until - WINDOW, version: 'two', requests: 3, ms: 60, errors: 1 },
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
  expect(result).toMatchObject({
    cohorts: [{ age: 7, members: 1, returned: 1 }],
    joins: [{ day: thai((day - 7) * 86400000), count: 1 }],
    files: { fileCount: 0, used: 0 },
  });
  expect(JSON.stringify(result)).not.toContain(uid);
  expect(JSON.stringify(result)).not.toContain('ชื่อเฉพาะ');
});

const actionPath = '/api/monitor/actions';
it('requires an explicitly listed subject, same-origin JSON and a current switch value', async () => {
  const pause = { kind: 'feature', name: 'newHouses', expected: true, enabled: false };
  const viewer = await fixture();
  expect((await viewer.request('', {}, 'POST', actionPath, pause, ORIGIN)).status).toBe(403);
  const { request } = await fixture('first, operator');
  const submit = (value: unknown) => request('', {}, 'POST', actionPath, value, ORIGIN);
  expect((await request('', { sub: 'oper' }, 'POST', actionPath, pause, ORIGIN)).status).toBe(403);
  expect((await request('', {}, 'POST', actionPath, pause)).status).toBe(403);
  expect((await request('', {}, 'POST', actionPath, pause, 'https://other.invalid')).status).toBe(403);
  expect((await submit({ ...pause, name: 'deleteHouse' })).status).toBe(400);
  expect((await submit({ ...pause, reason: 'arbitrary' })).status).toBe(400);
  expect((await submit({ ...pause, enabled: true })).status).toBe(409);
  expect(await dir().enabled('newHouses')).toBe(true);
  const results = await Promise.all([submit(pause), submit(pause)]);
  expect(results.map((r) => r.status).sort()).toEqual([204, 409]);
  expect(await dir().enabled('newHouses')).toBe(false);
  expect(await json(request())).toMatchObject({ operator: true, operations: { changes: [{ change: pause }] } });
  expect((await submit({ ...pause, expected: false, enabled: true })).status).toBe(204);
  expect(await dir().enabled('newHouses')).toBe(true);
  await runInDurableObject(dir(), (_o: DirectoryDO, state) =>
    state.storage.sql.exec('UPDATE monitor_actions SET at=1').toArray(),
  );
  await runDurableObjectAlarm(dir());
  expect((await dir().monitor('', '')).operations.changes).toEqual([]);
});

it('uses completed samples and a weighted prior hour, tracks incidents independently and rejects stale changes', async () => {
  const until = (await dir().live()).until;
  const at = until - WINDOW;
  await runInDurableObject(dir(), (_o: DirectoryDO, state) => {
    const sql = state.storage.sql;
    addCounters(sql, { http: 40, httpMs: 4000 }, at - 12 * WINDOW);
    addCounters(sql, { http: 10, httpMs: 7000, http5xx: 2, voice: 9, jitterHigh: 7 }, at - WINDOW);
    addCounters(
      sql,
      { http: 20, httpMs: 20000, http5xx: 1, voice: 10, jitterHigh: 3, leave: 10, abnormal: 3, full: 2 },
      at,
    );
    addCounters(sql, { full: 3 }, until);
    addCounters(sql, { full: 4 }, until - 289 * WINDOW);
  });
  const { request } = await fixture('operator');
  const current = async () => (await json<MonitorOverview>(request())).operations.incidents;
  expect(await current()).toEqual([
    {
      at,
      state: 'open',
      slow: { ms: 1000, baseline: 220 },
      failures: { n: 1, total: 20 },
      jitter: { n: 3, total: 10 },
      disconnect: { n: 3, total: 10 },
      full: 2,
    },
  ]);
  const change = (expected: string, state: string, time = at) =>
    request('', {}, 'POST', actionPath, { kind: 'incident', at: time, expected, state }, ORIGIN);
  expect((await change('open', 'resolved', until)).status).toBe(409);
  expect((await change('open', 'acknowledged')).status).toBe(204);
  expect((await change('open', 'resolved')).status).toBe(409);
  expect((await change('acknowledged', 'resolved')).status).toBe(204);
  expect((await current())[0]?.state).toBe('resolved');
  expect((await change('resolved', 'open')).status).toBe(204);
  expect((await current())[0]?.state).toBe('open');
});

it('deduplicates linked accounts across providers and reflects erasure without exposing sign-in details', async () => {
  const { request } = await fixture();
  const accounts = env.ACCOUNTS.get(env.ACCOUNTS.idFromName('accounts'));
  const initial = (await json<MonitorOverview>(request())).linkedAccounts!;
  const fresh = { uid: crypto.randomUUID(), name: 'ทดสอบบัญชี' };
  try {
    for (const provider of ['google', 'line']) {
      await accounts.resolve({ key: crypto.randomUUID(), provider, current: { ...fresh, look: LOOK }, fresh });
    }
    const result = await json<MonitorOverview>(request());
    expect(result.linkedAccounts).toBe(initial + 1);
    expect(JSON.stringify(result)).not.toContain(fresh.uid);
    expect(JSON.stringify(result)).not.toContain(fresh.name);
  } finally {
    await accounts.forget(fresh.uid);
  }
  expect((await json<MonitorOverview>(request())).linkedAccounts).toBe(initial);
});

it('returns seven days of incidents and actions and the kept history by Thai day, as counts only', async () => {
  const until = (await dir().live()).until;
  const now = Date.now();
  await runInDurableObject(dir(), (_o: DirectoryDO, state) => {
    const sql = state.storage.sql;
    // one window yesterday-and-more (outside the 24-hour list) and one in the last hour
    addCounters(sql, { full: 2 }, until - 30 * 12 * WINDOW);
    addCounters(sql, { full: 1 }, until - WINDOW);
  });
  await dir().touch({ id: 'aaaaaaaaaa', name: 'ชื่อบ้านลับ', created: now, active: now });
  await dir().touch({ id: 'bbbbbbbbbb', name: 'old', created: now, active: now });
  await dir().touch({ id: 'cccccccccc', name: 'older', created: now - 3 * 86400000, active: now });
  await dir().report('r1', 'sender-one', 'bug', 'ข้อความลับ', now);
  await dir().report('r2', 'sender-two', 'bug', 'ข้อความลับ', now);
  await dir().report('r3', 'sender-three', 'abuse', 'ข้อความลับ', now);
  for (let i = 0; i < 12; i++)
    await dir().monitorChange({ kind: 'feature', name: 'reports', expected: i % 2 === 0, enabled: i % 2 === 1 });
  const accounts = env.ACCOUNTS.get(env.ACCOUNTS.idFromName('accounts'));
  const fresh = { uid: crypto.randomUUID(), name: 'ชื่อบัญชีลับ' };
  const { request } = await fixture();
  const get = () => json<MonitorHistory>(request('', {}, 'GET', '/api/monitor/history'));
  const before = await get();
  const today = (r: MonitorHistory) => r.accounts?.days.find((d) => d.day === thai(Date.now()))?.count ?? 0;
  try {
    for (const provider of ['google', 'line'])
      await accounts.resolve({ key: crypto.randomUUID(), provider, current: { ...fresh, look: LOOK }, fresh });
    const result = await get();
    expect(result.incidents.map((i) => [i.at, i.full])).toEqual([
      [until - WINDOW, 1],
      [until - 30 * 12 * WINDOW, 2],
    ]);
    expect((await json<MonitorOverview>(request())).operations.incidents).toHaveLength(1);
    expect(result.changes).toHaveLength(12);
    expect(result.changes[0]?.change).toMatchObject({ kind: 'feature', name: 'reports', enabled: true });
    expect(result.houses).toEqual([
      { day: thai(now), count: 2 },
      { day: thai(now - 3 * 86400000), count: 1 },
    ]);
    expect(result.reports).toEqual(
      expect.arrayContaining([
        { day: thai(now), category: 'bug', count: 2 },
        { day: thai(now), category: 'abuse', count: 1 },
      ]),
    );
    expect(today(result)).toBe(today(before) + 1);
    const links = (r: MonitorHistory, provider: string) =>
      r.accounts?.providers.find((d) => d.day === thai(Date.now()) && d.provider === provider)?.count ?? 0;
    expect(links(result, 'line')).toBe(links(before, 'line') + 1);
    for (const value of [fresh.uid, fresh.name, 'ชื่อบ้านลับ', 'aaaaaaaaaa', 'sender-one', 'ข้อความลับ', 'r1'])
      expect(JSON.stringify(result)).not.toContain(value);
  } finally {
    await accounts.forget(fresh.uid);
  }
  expect(today(await get())).toBe(today(before));
});

it('keeps the slow-changing history on its own rate limit, apart from each refresh', async () => {
  const minute = () => Math.floor(Date.now() / 60_000);
  async function burst() {
    const { request } = await fixture();
    const start = minute();
    // A rejected token still spends the budget: the limit runs before verification.
    for (let i = 0; i < 30; i++) expect((await request('', { type: 'service' })).status).toBe(403);
    const overview = await request();
    return { request, overview, sameMinute: minute() === start };
  }

  // Miniflare resets at wall-clock minutes. Only a split window needs a fresh client and a full budget.
  const first = await burst();
  const { request, overview, sameMinute } = first.sameMinute ? first : await burst();
  expect(sameMinute).toBe(true);
  expect(overview.status).toBe(429);
  expect((await request('', {}, 'GET', '/api/monitor/history')).status).toBe(200);
  // A different client still has its own overview budget.
  const other = await fixture();
  expect((await other.request()).status).toBe(200);
});

it('lists what each person did by name across the houses used in the range, without ids', async () => {
  const { cookie, uid } = await signup('คนใช้งาน');
  const a = await newHouse(cookie, 'บ้านหนึ่ง');
  const b = await newHouse(cookie, 'บ้านสอง');
  const now = Date.now();
  for (const [h, at] of [
    [a, now],
    [b, now - 86_400_000],
  ] as const) {
    await dir().touch({ id: h.id, name: h.name, created: at, active: at });
    await runInDurableObject(env.SPACE.get(env.SPACE.idFromName(h.id)), (_o: SpaceDO, state) => {
      state.storage.sql.exec('INSERT INTO usage_days VALUES (?,?,?,?)', uid, thai(at), 'online', 600);
      state.storage.sql.exec('INSERT INTO usage_days VALUES (?,?,?,?)', uid, thai(at), 'f.chat', 2);
    });
  }
  // used long ago: not opened for a week
  const old = await newHouse(cookie, 'บ้านเก่า');
  await runInDurableObject(dir(), (_o: DirectoryDO, state) => {
    state.storage.sql.exec('UPDATE houses SET active=? WHERE id=?', now - 30 * 86_400_000, old.id);
  });
  const { request } = await fixture();
  const people = (days: string) => request(`?days=${days}`, {}, 'GET', '/api/monitor/people');
  expect((await people('5')).status).toBe(400);
  const result = await json<import('@tangwong/protocol').MonitorPeople>(people('7'));
  expect(result).toMatchObject({
    days: 7,
    from: thai(now) - 6 * 86_400_000,
    houses: { used: 2, read: 2, partial: false },
    people: [
      {
        name: 'คนใช้งาน',
        houses: expect.arrayContaining(['บ้านหนึ่ง', 'บ้านสอง']),
        days: [thai(now - 86_400_000), thai(now)],
        values: { online: 1200, 'f.chat': 4 },
      },
    ],
    daily: [
      { day: thai(now - 86_400_000), people: 1, values: { online: 600, 'f.chat': 2 } },
      { day: thai(now), people: 1, values: { online: 600, 'f.chat': 2 } },
    ],
  });
  expect(JSON.stringify(result)).not.toContain(uid);
  expect(JSON.stringify(result)).not.toContain('บ้านเก่า');
});

it('limits plan reads to operators and requires the exact monitor origin for a decision', async () => {
  const { cookie } = await signup('ทดสอบ');
  const { id } = await newHouse(cookie);
  const route = `/api/monitor/houses/${id}/subscription`;
  const { request } = await fixture('operator');
  expect((await request('', { sub: 'reader' }, 'GET', route)).status).toBe(403);
  expect((await request('', {}, 'GET', route)).status).toBe(200);
  const enroll = { action: 'enroll', revision: 0 };
  expect((await request('', {}, 'POST', route, enroll)).status).toBe(403);
  expect((await request('', { sub: 'reader' }, 'POST', route, enroll, ORIGIN)).status).toBe(403);
  expect((await request('', {}, 'POST', route, enroll, ORIGIN)).status).toBe(400);
  expect(await (await request('', {}, 'GET', route)).json()).toMatchObject({ managed: false, revision: 0 });
  const managed = await newHouse(cookie);
  const stub = env.SPACE.get(env.SPACE.idFromName(managed.id));
  await runInDurableObject(stub, (_, state) => enrollHouse(state.storage.sql));
  const managedRoute = `/api/monitor/houses/${managed.id}/subscription`;
  const pending = await api(`/api/houses/${managed.id}/subscription`, {
    cookie,
    body: { action: 'request', revision: 1, offer: { plan: 'team', cycle: 'month', addons: [] } },
  });
  const order = (await pending.json()) as { pending: { id: string }; revision: number };
  const decision = { action: 'decline', revision: order.revision, id: order.pending.id };
  expect((await request('', {}, 'POST', managedRoute, decision)).status).toBe(403);
  expect((await request('', { sub: 'reader' }, 'POST', managedRoute, decision, ORIGIN)).status).toBe(403);
  expect((await request('', {}, 'POST', managedRoute, decision, ORIGIN)).status).toBe(200);
  const detail = await request('', {}, 'GET', `/api/monitor/houses/${managed.id}`);
  expect(await detail.json()).toMatchObject({ files: { quota: 100000000 } });
});

it('lets only an operator read and close reports, and only from the same origin', async () => {
  const d = dir();
  for (let i = 0; i < 27; i++)
    await d.report(`r${String(i).padStart(2, '0')}aaaaaaaaaaaaa`, `s${i}`, 'bug', `ข้อความ ${i}`, Date.now());
  const id = 'r00aaaaaaaaaaaaa';
  const bytes = new Uint8Array([0xff, 0xd8, 0xff, 7]).buffer;
  expect(await d.addReportImage(id, 's0', bytes, Date.now())).toBe('created');

  const viewer = await fixture();
  const watcher = (await viewer.request('', {}, 'GET', '/api/monitor/reports')).status;
  expect(watcher).toBe(403); // a read-only viewer never reads a report

  const { request } = await fixture('operator');
  const first = await request('', {}, 'GET', '/api/monitor/reports');
  expect(first.headers.get('cache-control')).toContain('no-store');
  const page = await json<{ reports: { id: string; images: number }[]; next: string | null; pending: number }>(first);
  expect(page.reports).toHaveLength(25);
  expect(page.pending).toBe(27);
  expect(page.reports[0]).toMatchObject({ id, images: 1 });
  expect(page.next).not.toBeNull();
  const second = await json<{ reports: unknown[]; next: string | null }>(
    await request(`?after=${encodeURIComponent(page.next!)}`, {}, 'GET', '/api/monitor/reports'),
  );
  expect(second.reports).toHaveLength(2);
  expect(second.next).toBeNull();
  expect((await request('?after=nope', {}, 'GET', '/api/monitor/reports')).status).toBe(400);

  const image = await request('', {}, 'GET', `/api/monitor/reports/${id}/images/0`);
  expect(image.status).toBe(200);
  expect(image.headers.get('content-disposition')).toMatch(/^inline/);
  expect(image.headers.get('cache-control')).toContain('no-store');
  expect(image.headers.get('content-security-policy')).toContain('sandbox');
  expect(image.headers.get('x-content-type-options')).toBe('nosniff');
  expect((await request('', {}, 'GET', `/api/monitor/reports/${id}/images/3`)).status).toBe(404);

  const close = `/api/monitor/reports/${id}/close`;
  expect((await request('', {}, 'POST', close, { status: 'fixed' })).status).toBe(403); // no Origin
  expect((await request('', {}, 'POST', close, { status: 'fixed' }, 'https://evil.example')).status).toBe(403);
  expect((await request('', {}, 'POST', close, { status: 'bogus' }, ORIGIN)).status).toBe(400);
  expect((await request('', {}, 'POST', close, { status: 'wontfix', reply: 'ขออภัย' }, ORIGIN)).status).toBe(200);
  expect((await request('', {}, 'POST', close, {}, ORIGIN)).status).toBe(404);
  expect((await d.reportPage('')).pending).toBe(26);
});
