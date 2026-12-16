import { env, runInDurableObject } from 'cloudflare:test';
import type { SpaceServerMsg, TableReport } from '@tangwong/protocol';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cloudUsage, resetCloudCache } from '../src/cloud';
import { mergePeople } from '../src/people';
import type { SpaceDO } from '../src/space-do';
import {
  addSpan,
  addUsage,
  eraseUsage,
  netValues,
  personIn,
  personTime,
  pruneUsage,
  RESUME_MS,
  readUsage,
  thaiHour,
  thaiMidnight,
  USAGE_FLUSH_MS,
} from '../src/usage';
import { api, connect, inviteAndJoin, newHouse, signup, waitFor } from './helpers';

const DAY = 86_400_000;
const house = (id: string) => env.SPACE.get(env.SPACE.idFromName(id));
/** The test env has no monitor; switch it on for one house, as a deployment with Access would have it. */
const track = (id: string) =>
  runInDurableObject(house(id), (o: SpaceDO) => {
    const self = o as unknown as { env: Env };
    self.env = { ...self.env, MONITOR_ACCESS_TEAM: 'team', MONITOR_ACCESS_AUD: 'aud' };
  });
const rows = (id: string, uid: string) =>
  runInDurableObject(house(id), (_o: SpaceDO, state) =>
    Object.fromEntries(
      state.storage.sql
        .exec<{ key: string; total: number }>(
          'SELECT key, SUM(value) total FROM usage_days WHERE uid=? GROUP BY key',
          uid,
        )
        .toArray()
        .map((r) => [r.key, r.total]),
    ),
  );
/** Move the open spans of every socket and person back, so the next write counts that much time. */
const rewind = (id: string, ms: number) =>
  runInDurableObject(house(id), (_o: SpaceDO, state) => {
    for (const ws of state.getWebSockets()) {
      const p = ws.deserializeAttachment() as { ua?: number };
      if (p.ua !== undefined) p.ua -= ms;
      ws.serializeAttachment(p);
    }
    state.storage.sql.exec('UPDATE usage_live SET at = at - ?', ms);
  });

describe('daily usage rows', () => {
  it('splits time at Thai midnight, adds up values, resumes short gaps and drops old days', async () => {
    const { cookie } = await signup('เจ้าของ');
    const { id } = await newHouse(cookie);
    await runInDurableObject(house(id), (_o: SpaceDO, state) => {
      const sql = state.storage.sql;
      const midnight = thaiMidnight(Date.UTC(2026, 11, 10, 12));
      expect(midnight).toBe(Date.UTC(2026, 11, 9, 17));
      expect(thaiHour(midnight + 90 * 60_000)).toBe(1);
      addSpan(sql, 'u1', midnight - 30_000, midnight + 90_000, ['online', 'mic']);
      addUsage(sql, 'u1', midnight, { 'f.chat': 2, skipped: 0, bad: 1.5 });
      addUsage(sql, 'u1', midnight + 1000, { 'f.chat': 1 });
      addSpan(sql, 'u1', midnight, midnight, []);
      const all = sql
        .exec<{ day: number; key: string; value: number }>('SELECT day, key, value FROM usage_days ORDER BY day, key')
        .toArray();
      expect(all).toEqual([
        { day: midnight - DAY, key: 'mic', value: 30 },
        { day: midnight - DAY, key: 'online', value: 30 },
        { day: midnight, key: 'f.chat', value: 3 },
        { day: midnight, key: 'mic', value: 90 },
        { day: midnight, key: 'online', value: 90 },
      ]);

      // a visit, a reload inside RESUME_MS (same visit), a new visit after the gap
      const t = midnight + 9 * 3_600_000;
      expect(personIn(sql, 'u2', t, true)).toBe(true);
      personTime(sql, 'u2', t + 60_000, true);
      personTime(sql, 'u2', t + 90_000, true);
      expect(personIn(sql, 'u2', t + 60_000 + RESUME_MS - 1, false)).toBe(false);
      personTime(sql, 'u2', t + 60_000 + RESUME_MS + 59_999, false);
      // the house restarted under them: what is known counts, at most one flush interval
      expect(personIn(sql, 'u2', t + 10 * 3_600_000, false)).toBe(false);
      personTime(sql, 'u2', t + 10 * 3_600_000, true);
      expect(personIn(sql, 'u2', t + 11 * 3_600_000, false)).toBe(true);
      const u2 = readUsage(sql, t).people.find((p) => p.uid === 'u2')!;
      expect(u2.values).toEqual({
        visits: 2,
        'dev.m': 1,
        'dev.d': 1,
        'hr.9': 1,
        'hr.20': 1,
        online: 60 + 60 + USAGE_FLUSH_MS / 1000,
      });

      pruneUsage(sql, midnight + 91 * DAY);
      expect(sql.exec('SELECT COUNT(*) n FROM usage_days WHERE uid=?', 'u1').one().n).toBe(0);
      eraseUsage(sql, 'u2');
      expect(sql.exec('SELECT COUNT(*) n FROM usage_live').one().n).toBe(0);
    });
  });

  it('turns a traffic report into per-person keys and house-wide totals', () => {
    expect(
      netValues({
        p2p: { audio: [10, 20], screen: [0, 5] },
        turn: { video: [100, 0] },
        sfu: { audio: [1, 1] },
      }),
    ).toEqual({
      values: {
        'n.p2p.audio.u': 10,
        'n.p2p.audio.d': 20,
        'n.p2p.screen.d': 5,
        'n.turn.video.u': 100,
        'n.sfu.audio.u': 1,
        'n.sfu.audio.d': 1,
      },
      totals: { netP2p: 35, netTurn: 100, netSfu: 2 },
    });
  });

  it('merges people across houses by account, without their ids', () => {
    const usage = (values: Record<string, number>, days: number[], name: string | null, joined: number | null) => ({
      people: [{ uid: 'secret-uid', name, joined, days, values }],
      daily: days.map((day) => ({ day, values })),
    });
    const merged = mergePeople([
      { name: 'บ้านเอ', usage: usage({ online: 60 }, [1, 2], 'ต้น', 500) },
      { name: 'บ้านบี', usage: usage({ online: 30, 'f.chat': 1 }, [2, 3], null, 100) },
      {
        name: 'บ้านซี',
        usage: { people: [{ uid: 'gone', name: null, joined: null, days: [3], values: {} }], daily: [] },
      },
    ]);
    expect(merged.people).toEqual([
      { name: 'ต้น', houses: ['บ้านเอ', 'บ้านบี'], days: [1, 2, 3], joined: 100, values: { online: 90, 'f.chat': 1 } },
      { name: 'ไม่ได้เป็นสมาชิกแล้ว', houses: ['บ้านซี'], days: [3], values: {} },
    ]);
    expect(merged.daily).toEqual([
      { day: 1, people: 1, values: { online: 60 } },
      { day: 2, people: 1, values: { online: 90, 'f.chat': 1 } },
      { day: 3, people: 2, values: { online: 30, 'f.chat': 1 } },
    ]);
    expect(JSON.stringify(merged)).not.toContain('uid');
  });
});

describe('a house that keeps usage', () => {
  it('counts visits, zones, media, features, traffic and games per person, and forgets them on request', async () => {
    const owner = await signup('เจ้าของ');
    const guest = await signup('แขก');
    const { id } = await newHouse(owner.cookie);
    await inviteAndJoin(owner.cookie, guest.cookie, id);
    await track(id);
    const s = await connect<SpaceServerMsg>(`/api/houses/${id}/ws`, guest.cookie);
    const welcome = await s.next('welcome');
    expect(welcome).toMatchObject({ quality: true, net: true });
    const state = { status: 'free', sit: false, lock: false, call: false, label: '', ring: 112, pair: 0 };
    try {
      await rewind(id, 60_000);
      s.send({ t: 'state', ...state, zone: 'yard', mic: true, cam: false, share: false });
      await waitFor(async () => ((await rows(id, guest.uid))['z.yard'] ? true : undefined));
      await rewind(id, 30_000);
      s.send({ t: 'state', ...state, zone: 'yard', mic: false, cam: false, share: true });
      s.send({ t: 'chat', text: 'สวัสดี', scope: 'all' });
      s.send({ t: 'net', p2p: { audio: [1000, 2000] }, turn: { screen: [5000, 0] } });
      // a second report within the minute is ignored
      s.send({ t: 'net', p2p: { audio: [9, 9] } });
      await waitFor(async () => ((await rows(id, guest.uid))['n.p2p.audio.u'] ? true : undefined));
      await rewind(id, 20_000);
      const report: TableReport = {
        table: 'pok-1',
        game: 'pokdeng',
        phase: 'deal',
        live: true,
        round: 1,
        players: [
          { name: 'แขก', bot: false, uid: guest.uid },
          { name: 'บอท', bot: true },
        ],
        seats: 6,
        rules: {},
        next: null,
      };
      await runInDurableObject(house(id), async (o: SpaceDO) => {
        await o.tableUpdate(report, Date.now() - 120_000);
        await o.tableUpdate({ ...report, live: false });
      });
    } finally {
      s.ws.close();
    }
    const values = await waitFor(async () => {
      const r = await rows(id, guest.uid);
      return r.online ? r : undefined;
    });
    expect(values).toMatchObject({
      visits: 1,
      'f.chat': 1,
      'n.p2p.audio.u': 1000,
      'n.p2p.audio.d': 2000,
      'n.turn.screen.u': 5000,
      'g.pokdeng': 1,
      'gt.pokdeng': 120,
    });
    expect(values['z.yard']).toBeGreaterThanOrEqual(110);
    expect(values.mic).toBeGreaterThanOrEqual(30);
    expect(values.mic).toBeLessThan(60);
    expect(values.share).toBeGreaterThanOrEqual(20);
    expect(values.online).toBeGreaterThanOrEqual(110);
    expect(Object.keys(values).some((k) => k.startsWith('hr.'))).toBe(true);

    const report = await runInDurableObject(house(id), (o: SpaceDO) => o.usageReport(Date.now() - DAY));
    expect(report?.people).toEqual([
      expect.objectContaining({
        uid: guest.uid,
        name: 'แขก',
        days: expect.arrayContaining([thaiMidnight(Date.now())]),
      }),
    ]);

    expect((await api(`/api/houses/${id}/forget-me`, { body: {}, cookie: guest.cookie })).status).toBe(200);
    expect(await rows(id, guest.uid)).toEqual({});
  });

  it('keeps nothing where the monitor is off', async () => {
    const { cookie, uid } = await signup('เจ้าของ');
    const { id } = await newHouse(cookie);
    const s = await connect<SpaceServerMsg>(`/api/houses/${id}/ws`, cookie);
    const welcome = await s.next('welcome');
    expect(welcome).not.toHaveProperty('net');
    s.send({ t: 'net', p2p: { audio: [1, 1] } });
    s.send({ t: 'chat', text: 'สวัสดี', scope: 'all' });
    await s.next('chat' as never);
    s.ws.close();
    expect(await rows(id, uid)).toEqual({});
  });
});

describe('Cloudflare relay usage', () => {
  const configured = { ...env, CF_ACCOUNT_ID: 'account', CF_ANALYTICS_TOKEN: 'token' } as Env;
  afterEach(() => {
    vi.restoreAllMocks();
    resetCloudCache();
  });

  it('says it is not set up without both settings', async () => {
    const fetch = vi.spyOn(globalThis, 'fetch');
    expect(await cloudUsage({ ...env, CF_ACCOUNT_ID: 'account' } as Env, 5)).toEqual({
      at: 5,
      configured: false,
      turn: null,
      sfu: null,
    });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('reads TURN and SFU apart, keeps a part that failed out, and caches a good reading', async () => {
    const now = Date.UTC(2026, 11, 16, 12);
    const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
      const body = JSON.parse(String(init?.body)) as { query: string; variables: Record<string, string> };
      expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer token');
      expect(body.variables).toEqual({ account: 'account', month: '2026-12-01', from: '2026-11-17', to: '2026-12-16' });
      if (body.query.includes('callsUsageAdaptiveGroups'))
        return Response.json({ errors: [{ message: 'unknown field' }] });
      return Response.json({
        data: {
          viewer: {
            accounts: [
              {
                month: [{ sum: { egressBytes: 900, ingressBytes: 100 } }],
                hours: [
                  { dimensions: { datetimeHour: '2026-12-15T10:00:00Z' }, sum: { egressBytes: 10, ingressBytes: 1 } },
                  { dimensions: { datetimeHour: '2026-12-15T11:00:00Z' }, sum: { egressBytes: 5, ingressBytes: 2 } },
                  { dimensions: { datetimeHour: 'bad' }, sum: { egressBytes: 99 } },
                  { dimensions: { datetimeHour: '2026-12-16T00:00:00Z' }, sum: {} },
                ],
              },
            ],
          },
        },
      });
    });
    const first = await cloudUsage(configured, now);
    expect(first).toEqual({
      at: now,
      configured: true,
      turn: {
        month: { egress: 900, ingress: 100 },
        days: [
          { day: Date.UTC(2026, 11, 15), egress: 15, ingress: 3 },
          { day: Date.UTC(2026, 11, 16), egress: 0, ingress: 0 },
        ],
      },
      sfu: null,
    });
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(await cloudUsage(configured, now + 60_000)).toBe(first);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('tries again next time when nothing could be read', async () => {
    const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response('down', { status: 503 }));
    expect(await cloudUsage(configured, 1)).toMatchObject({ configured: true, turn: null, sfu: null });
    fetch.mockImplementation(async () => {
      throw new Error('network');
    });
    expect(await cloudUsage(configured, 2)).toMatchObject({ turn: null, sfu: null });
    expect(fetch).toHaveBeenCalledTimes(4);
  });
});
