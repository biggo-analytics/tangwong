import { env, runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test';
import type { SpaceServerMsg, TableReport } from '@tangwong/protocol';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cloudUsage, resetCloudCache } from '../src/cloud';
import { directory } from '../src/house-wipe';
import { mergePeople } from '../src/people';
import type { SpaceDO } from '../src/space-do';
import {
  addSpan,
  addUsage,
  eraseUsage,
  houseTotals,
  netValues,
  personIn,
  personTime,
  pruneUsage,
  RESUME_MS,
  readUsage,
  sumUsage,
  type Tally,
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
/** The rows written for a person: one for each day, oldest first. */
const written = (sql: SqlStorage, uid: string) =>
  sql
    .exec<{ day: number; n: string }>('SELECT day, n FROM usage_sums WHERE uid=? ORDER BY day', uid)
    .toArray()
    .map(({ day, n }) => ({ day, values: JSON.parse(n) as Record<string, number> }));
/** What is written of a person, all days together. */
const rows = (id: string, uid: string) =>
  runInDurableObject(house(id), (_o: SpaceDO, state) => {
    const all: Record<string, number> = {};
    for (const { values } of written(state.storage.sql, uid))
      for (const [key, value] of Object.entries(values)) all[key] = (all[key] ?? 0) + value;
    return all;
  });
type Kept = { uid: string; mic: boolean; ua?: number; use?: Tally };
/** What the house keeps on a person's sockets: counts that are not in its tables yet. */
const kept = (id: string, uid: string) =>
  runInDurableObject(house(id), (_o: SpaceDO, state) =>
    state
      .getWebSockets()
      .map((ws) => ws.deserializeAttachment() as Kept)
      .filter((p) => p.uid === uid),
  );
/** Wait until a person's sockets have counted a key. */
const counted = (id: string, uid: string, key: string, value = 1) =>
  waitFor(async () => {
    const n = (await kept(id, uid)).reduce((sum, p) => sum + (p.use?.n[key] ?? 0), 0);
    return n >= value ? n : undefined;
  });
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
      addUsage(sql, 'u1', midnight + DAY, { skipped: 0 });
      expect(written(sql, 'u1')).toEqual([
        { day: midnight - DAY, values: { online: 30, mic: 30 } },
        { day: midnight, values: { online: 90, mic: 90, 'f.chat': 3 } },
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

      pruneUsage(sql, midnight + 90 * DAY);
      expect(written(sql, 'u1').map((r) => r.day)).toEqual([midnight]);
      eraseUsage(sql, 'u2');
      expect(written(sql, 'u2')).toEqual([]);
      expect(sql.exec('SELECT COUNT(*) n FROM usage_live').one().n).toBe(0);
    });
  });

  it('reads the days kept in the older form, a row for each key, together with the new ones', async () => {
    const owner = await signup('เจ้าของ');
    const { id } = await newHouse(owner.cookie);
    await runInDurableObject(house(id), (_o: SpaceDO, state) => {
      const sql = state.storage.sql;
      const day = thaiMidnight(Date.UTC(2026, 11, 30, 12));
      const old = (uid: string, at: number, values: Record<string, number>) => {
        for (const [key, value] of Object.entries(values))
          sql.exec('INSERT INTO usage_days VALUES (?,?,?,?)', uid, at, key, value);
      };
      old(owner.uid, day - 2 * DAY, { online: 600, 'f.chat': 2 });
      old(owner.uid, day, { online: 60, mic: 30 });
      old('left', day - DAY, { online: 5 });
      // the day the form changed is in both
      addUsage(sql, owner.uid, day + 1000, { online: 40, 'f.dm': 1 });
      addUsage(sql, owner.uid, day + DAY, { online: 7 });
      const usage = readUsage(sql, day - DAY);
      // (people come in the order of their ids, and the owner's is random)
      expect(Object.fromEntries(usage.people.map((p) => [p.uid, p]))).toEqual({
        [owner.uid]: {
          uid: owner.uid,
          name: 'เจ้าของ',
          joined: expect.any(Number),
          days: [day, day + DAY],
          values: { online: 107, mic: 30, 'f.dm': 1 },
        },
        left: { uid: 'left', name: null, joined: null, days: [day - DAY], values: { online: 5 } },
      });
      expect(usage.daily).toEqual([
        { day: day - DAY, values: { online: 5 } },
        { day, values: { online: 100, mic: 30, 'f.dm': 1 } },
        { day: day + DAY, values: { online: 7 } },
      ]);
      eraseUsage(sql, 'left');
      pruneUsage(sql, day + 91 * DAY);
      expect(readUsage(sql, 0)).toEqual({
        people: [expect.objectContaining({ uid: owner.uid, days: [day + DAY] })],
        daily: [{ day: day + DAY, values: { online: 7 } }],
      });
    });
  });

  it('turns a traffic report into per-person keys, and those with media time into house-wide totals', () => {
    const values = netValues({
      p2p: { audio: [10, 20], screen: [0, 5] },
      turn: { video: [100, 0] },
      sfu: { audio: [1, 1] },
    });
    expect(values).toEqual({
      'n.p2p.audio.u': 10,
      'n.p2p.audio.d': 20,
      'n.p2p.screen.d': 5,
      'n.turn.video.u': 100,
      'n.sfu.audio.u': 1,
      'n.sfu.audio.d': 1,
    });
    expect(houseTotals({ ...values, mic: 30, cam: 20, share: 10, 'z.yard': 60, 'f.chat': 2 })).toEqual({
      micSec: 30,
      camSec: 20,
      shareSec: 10,
      netP2p: 35,
      netTurn: 100,
      netSfu: 2,
    });
  });

  it('adds up open spans and tallies of all tabs by person and day', () => {
    const now = thaiMidnight(Date.UTC(2026, 11, 10, 12)) + 9 * 3_600_000;
    const day = thaiMidnight(now);
    const spans = [
      { uid: 'a', from: now - 10_000, keys: ['z.yard', 'mic'], flags: 1 },
      { uid: 'a', from: now - 20_000, keys: ['z.yard'], flags: 0 },
    ];
    const tallies: ({ uid: string } & Tally)[] = [
      { uid: 'a', at: now - 60_000, n: { mic: 5, 'f.chat': 2 } },
      { uid: 'a', at: now - DAY, n: { 'f.chat': 7 } },
      { uid: 'b', at: now, n: { 'f.chat': 1 } },
    ];
    const { people, media } = sumUsage(spans, now, tallies);
    // (the media seconds are those of the open spans; the caller adds the tallied ones)
    expect(media).toEqual({ micSec: 10, camSec: 0, shareSec: 0 });
    expect(people).toEqual(
      new Map([
        [
          'a',
          new Map([
            [day, { 'z.yard': 30, mic: 15, 'f.chat': 2 }],
            [day - DAY, { 'f.chat': 7 }],
          ]),
        ],
        ['b', new Map([[day, { 'f.chat': 1 }]])],
      ]),
    );
  });

  it('writes two rows for a person at a flush, whatever they did', async () => {
    const { cookie } = await signup('เจ้าของ');
    const { id } = await newHouse(cookie);
    await runInDurableObject(house(id), (_o: SpaceDO, state) => {
      let count = 0;
      const sql = {
        exec: (query: string, ...values: SqlStorageValue[]) => {
          const cursor = state.storage.sql.exec(query, ...values);
          const list = cursor.toArray();
          count += cursor.rowsWritten;
          return { toArray: () => list };
        },
      } as unknown as SqlStorage;
      const start = thaiMidnight(Date.UTC(2026, 11, 10, 12)) + 9 * 3_600_000;
      personIn(sql, 'u1', start, false);
      for (let i = 1; i <= 3; i++) {
        count = 0;
        const now = start + i * USAGE_FLUSH_MS;
        const did = {
          mic: 300,
          'z.yard': 200,
          'z.common': 100,
          'f.chat': 2,
          'n.p2p.audio.u': 5000,
          'n.p2p.audio.d': 9000,
        };
        personTime(sql, 'u1', now, false, new Map([[thaiMidnight(now), did]]));
        expect(count).toBe(2);
      }
      expect(written(state.storage.sql, 'u1')[0]!.values).toMatchObject({ online: 900, mic: 900, 'f.chat': 6 });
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
  it('counts time in an area beside the house as time in the yard, not in a private room', async () => {
    const owner = await signup('เจ้าของ');
    const { id } = await newHouse(owner.cookie);
    await track(id);
    const s = await connect<SpaceServerMsg>(`/api/houses/${id}/ws`, owner.cookie);
    await s.next('welcome');
    try {
      s.send({ t: 'area.add', name: 'สวน', icon: 'tree', size: 's', door: 's', floor: 'grass' });
      await s.next('areas');
      s.send({ t: 'area.go', id: 1 });
      await s.next('area.in');
      await rewind(id, 60_000);
      const state = { status: 'free', sit: false, lock: false, call: false, label: '', ring: 112, pair: 0 };
      s.send({ t: 'state', ...state, zone: 'yard', mic: true, cam: false, share: false });
      expect(await counted(id, owner.uid, 'z.yard')).toBeGreaterThanOrEqual(60);
      for (const p of await kept(id, owner.uid)) expect(p.use?.n ?? {}).not.toHaveProperty('z.private');
    } finally {
      s.ws.close();
    }
  });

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
      expect(await counted(id, guest.uid, 'z.yard')).toBeGreaterThanOrEqual(60);
      // kept on the socket until the next flush
      expect(await rows(id, guest.uid)).not.toHaveProperty('z.yard');
      await rewind(id, 30_000);
      s.send({ t: 'state', ...state, zone: 'yard', mic: false, cam: false, share: true });
      s.send({ t: 'chat', text: 'สวัสดี', scope: 'all' });
      s.send({ t: 'net', p2p: { audio: [1000, 2000] }, turn: { screen: [5000, 0] } });
      // a second report within the minute is ignored
      s.send({ t: 'net', p2p: { audio: [9, 9] } });
      expect(await counted(id, guest.uid, 'n.p2p.audio.u')).toBe(1000);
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

  it('writes what the sockets counted once: with the flush, over midnight, and when a person is removed', async () => {
    const owner = await signup('เจ้าของ');
    const guest = await signup('แขก');
    const { id } = await newHouse(owner.cookie);
    await inviteAndJoin(owner.cookie, guest.cookie, id);
    await track(id);
    const tabs = [
      await connect<SpaceServerMsg>(`/api/houses/${id}/ws`, guest.cookie),
      await connect<SpaceServerMsg>(`/api/houses/${id}/ws`, guest.cookie),
    ];
    const chats = async () => (await rows(id, guest.uid))['f.chat'] ?? 0;
    const say = (tab: number) => tabs[tab]!.send({ t: 'chat', text: 'สวัสดี', scope: 'all' });
    try {
      for (const tab of tabs) await tab.next('welcome');
      say(0);
      say(1);
      say(1);
      await counted(id, guest.uid, 'f.chat', 3);
      expect(await chats()).toBe(0);
      const alarm = async () => {
        await runInDurableObject(house(id), (_o: SpaceDO, state) => state.storage.setAlarm(Date.now() + 60_000));
        await runDurableObjectAlarm(house(id));
      };
      // an alarm for something else leaves them; one when they are due writes both tabs, and the next finds no more
      await alarm();
      expect(await chats()).toBe(0);
      for (let i = 0; i < 2; i++) {
        await rewind(id, USAGE_FLUSH_MS);
        await alarm();
        expect(await chats()).toBe(3);
        expect((await kept(id, guest.uid)).map((p) => p.use)).toEqual([undefined, undefined]);
      }

      // what was counted yesterday is written as yesterday by the first count of today
      say(0);
      await counted(id, guest.uid, 'f.chat');
      const today = thaiMidnight(Date.now());
      await runInDurableObject(house(id), (_o: SpaceDO, state) => {
        for (const ws of state.getWebSockets()) {
          const p = ws.deserializeAttachment() as Kept;
          if (p.use) p.use.at -= DAY;
          ws.serializeAttachment(p);
        }
      });
      say(0);
      await waitFor(async () => ((await chats()) === 4 ? true : undefined));
      expect((await kept(id, guest.uid)).flatMap((p) => (p.use ? [p.use.n] : []))).toEqual([{ 'f.chat': 1 }]);
      // and an open span that began yesterday is a row for each day
      await rewind(id, DAY);
      const state = { status: 'free', sit: false, lock: false, call: false, label: '', ring: 112, pair: 0 };
      tabs[0]!.send({ t: 'state', ...state, zone: 'yard', mic: true, cam: false, share: false });
      await waitFor(async () => ((await kept(id, guest.uid)).some((p) => p.mic) ? true : undefined));
      const days = await runInDurableObject(house(id), (_o: SpaceDO, s) =>
        written(s.storage.sql, guest.uid).filter((r) => Object.keys(r.values).some((k) => k.startsWith('z.'))),
      );
      expect(days.map((r) => r.day)).toEqual([today - DAY, today]);

      // removed by the owner: what they did today still counts, once
      const url = `/api/houses/${id}/members/${guest.uid}/kick`;
      expect((await api(url, { body: {}, cookie: owner.cookie })).status).toBe(200);
      await waitFor(async () => ((await kept(id, guest.uid)).length ? undefined : true));
      expect(await chats()).toBe(5);
    } finally {
      for (const tab of tabs) tab.ws.close();
    }
  });

  it('forgets what an open tab has counted together with the rest', async () => {
    const owner = await signup('เจ้าของ');
    const guest = await signup('แขก');
    const { id } = await newHouse(owner.cookie);
    await inviteAndJoin(owner.cookie, guest.cookie, id);
    await track(id);
    const s = await connect<SpaceServerMsg>(`/api/houses/${id}/ws`, guest.cookie);
    try {
      await s.next('welcome');
      s.send({ t: 'chat', text: 'สวัสดี', scope: 'all' });
      await counted(id, guest.uid, 'f.chat');
      expect((await api(`/api/houses/${id}/forget-me`, { body: {}, cookie: guest.cookie })).status).toBe(200);
      await waitFor(async () => ((await kept(id, guest.uid)).length ? undefined : true));
      expect(await rows(id, guest.uid)).toEqual({});
    } finally {
      s.ws.close();
    }
  });

  it('tells the directory when the house fills and empties, not about everybody who comes and goes', async () => {
    const { cookie } = await signup('เจ้าของ');
    const { id } = await newHouse(cookie);
    await track(id);
    const told = () =>
      runInDurableObject(directory(env), (_o, state) =>
        state.storage.sql
          .exec<{ version: number; occupied: number }>(
            'SELECT version, occupied FROM monitor_presence WHERE house=?',
            id,
          )
          .toArray(),
      );
    /** Until the directory's answer has reached the house. */
    const confirmed = (occupied: boolean) =>
      waitFor(() =>
        runInDurableObject(house(id), (o: SpaceDO) =>
          (o as unknown as { occupancyTold?: boolean }).occupancyTold === occupied ? true : undefined,
        ),
      );
    const setDirectory = (of: DurableObjectNamespace) =>
      runInDurableObject(house(id), (o: SpaceDO) => {
        const self = o as unknown as { env: Env };
        self.env = { ...self.env, DIRECTORY: of as Env['DIRECTORY'] };
      });
    const open: Awaited<ReturnType<typeof connect<SpaceServerMsg>>>[] = [];
    const enter = async () => {
      const s = await connect<SpaceServerMsg>(`/api/houses/${id}/ws`, cookie);
      open.push(s);
      await s.next('welcome');
      return s;
    };
    const leave = async (left: number) => {
      open.pop()!.ws.close();
      await waitFor(() =>
        runInDurableObject(house(id), (o: SpaceDO) =>
          (o as unknown as { peers(): unknown[] }).peers().length === left ? true : undefined,
        ),
      );
    };
    try {
      await enter();
      await confirmed(true);
      expect(await told()).toEqual([{ version: 1, occupied: 1 }]);
      await enter();
      await leave(1);
      expect(await told()).toEqual([{ version: 1, occupied: 1 }]);
      await leave(0);
      await confirmed(false);
      expect(await told()).toEqual([{ version: 2, occupied: 0 }]);

      // a note that did not arrive is repeated with the next person
      const down = async () => {
        throw new Error('down');
      };
      const real = env.DIRECTORY as unknown as DurableObjectNamespace;
      await setDirectory({
        idFromName: real.idFromName.bind(real),
        get: () => ({ occupancy: down, count: down, touch: down }),
      } as unknown as DurableObjectNamespace);
      await enter();
      await setDirectory(real);
      expect(await told()).toEqual([{ version: 2, occupied: 0 }]);
      await enter();
      await confirmed(true);
      expect(await told()).toEqual([{ version: 4, occupied: 1 }]);
    } finally {
      for (const s of open) s.ws.close();
    }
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
