import { env, runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test';
import { type Look, type SpaceServerMsg, STALE_MS } from '@tangwong/protocol';
import { describe, expect, it } from 'vitest';
import { issueSession, SESSION_COOKIE } from '../src/auth';
import { LONE_STALE_MS, type SpaceDO } from '../src/space-do';
import { USAGE_FLUSH_MS } from '../src/usage';
import { api, connect, inviteAndJoin, json, LOOK, newHouse, signup, sleep, waitFor } from './helpers';

type M = SpaceServerMsg;

const NEW_LOOK: Look = { skin: 4, hair: 5, style: 'short', shirt: 6, pattern: 'none' };

describe('the same person twice (ghost)', () => {
  it('a new socket of the same person and tab replaces the old one; another tab keeps both', async () => {
    const a = await signup('แพรว');
    const b = await signup('บอย');
    const house = await newHouse(a.cookie);
    await inviteAndJoin(a.cookie, b.cookie, house.id);
    const path = (tab?: string) => `/api/houses/${house.id}/ws${tab ? `?tab=${tab}` : ''}`;

    const watcher = await connect<M>(path('watcher-tab-01'), b.cookie);
    await watcher.next('welcome');

    const first = await connect<M>(path('tab-aaaaaaaa'), a.cookie);
    const sid1 = (await first.next('welcome')).sid;
    await watcher.next('join', (m) => m.peer.sid === sid1);

    // the same tab comes back (its old socket died silently): the old sid leaves, the new one joins
    const second = await connect<M>(path('tab-aaaaaaaa'), a.cookie);
    const w2 = await second.next('welcome');
    expect(w2.peers.map((p) => p.sid)).not.toContain(sid1);
    await watcher.next('leave', (m) => m.sid === sid1);
    await watcher.next('join', (m) => m.peer.sid === w2.sid);
    expect(w2.sid).not.toBe(sid1);

    // another tab of the same person (and an old client without an id) stays next to it
    const other = await connect<M>(path('tab-bbbbbbbb'), a.cookie);
    const sid3 = (await other.next('welcome')).sid;
    const old = await connect<M>(path(), a.cookie);
    const sid4 = (await old.next('welcome')).sid;
    await watcher.next('join', (m) => m.peer.sid === sid4);
    expect(watcher.msgs.filter((m) => m.t === 'leave')).toEqual([]);
    const late = await connect<M>(path('late-tab-0001'), b.cookie);
    const roster = (await late.next('welcome')).peers.map((p) => p.sid);
    expect(roster).toEqual(expect.arrayContaining([w2.sid, sid3, sid4]));
    expect(roster).not.toContain(sid1);

    // a malformed id counts as none
    const bad = await connect<M>(path('x'), a.cookie);
    await bad.next('welcome');
    expect(watcher.msgs.some((m) => m.t === 'leave')).toBe(false);
    for (const c of [watcher, first, second, other, old, late, bad]) c.ws.close();
  });

  it('answers ping with pong, and the sweep drops a silent pinging socket but not an old client', async () => {
    const a = await signup('แพรว');
    const b = await signup('บอย');
    const house = await newHouse(a.cookie);
    await inviteAndJoin(a.cookie, b.cookie, house.id);
    const watcher = await connect<M>(`/api/houses/${house.id}/ws`, b.cookie);
    await watcher.next('welcome');

    const pinger = await connect<M>(`/api/houses/${house.id}/ws?tab=ping-tab-0001`, a.cookie);
    const sidP = (await pinger.next('welcome')).sid;
    pinger.ws.send('ping');
    await waitFor(() => pinger.pongs > 0 || undefined);
    // she comes back on other pages after it went quiet: those are livelier, so the quiet one is a ghost
    await sleep(20);
    const old = await connect<M>(`/api/houses/${house.id}/ws`, a.cookie);
    const sidO = (await old.next('welcome')).sid;
    const quiet = await connect<M>(`/api/houses/${house.id}/ws?tab=quiet-tab-001`, a.cookie);
    const sidQ = (await quiet.next('welcome')).sid;

    const stub = env.SPACE.get(env.SPACE.idFromName(house.id));
    const sweep = (now: number) =>
      runInDurableObject(stub, (o: SpaceDO) => (o as unknown as { sweepStale(n: number): void }).sweepStale(now));
    // nothing is stale yet
    await sweep(Date.now() + 10_000);
    await sleep(30);
    expect(watcher.msgs.some((m) => m.t === 'leave')).toBe(false);
    // a minute and a half later: the one that pinged and went quiet is gone; the old client and the one that never pinged stay
    await sweep(Date.now() + 100_000);
    await watcher.next('leave', (m) => m.sid === sidP);
    await sleep(30);
    expect(watcher.msgs.filter((m) => m.t === 'leave')).toEqual([]);
    const late = await connect<M>(`/api/houses/${house.id}/ws`, b.cookie);
    const roster = (await late.next('welcome')).peers.map((p) => p.sid);
    expect(roster).toEqual(expect.arrayContaining([sidO, sidQ]));
    expect(roster).not.toContain(sidP);
    for (const c of [watcher, pinger, old, quiet, late]) c.ws.close();
  });

  it("keeps a person's only silent socket for a long while (a phone in a pocket), then lets it go", async () => {
    const a = await signup('แพรว');
    const b = await signup('บอย');
    const house = await newHouse(a.cookie);
    await inviteAndJoin(a.cookie, b.cookie, house.id);
    const watcher = await connect<M>(`/api/houses/${house.id}/ws`, b.cookie);
    await watcher.next('welcome');
    const phone = await connect<M>(`/api/houses/${house.id}/ws?tab=phone-tab-001`, a.cookie);
    const sid = (await phone.next('welcome')).sid;
    phone.ws.send('ping');
    await waitFor(() => phone.pongs > 0 || undefined);
    const stub = env.SPACE.get(env.SPACE.idFromName(house.id));
    const sweep = (now: number) =>
      runInDurableObject(stub, (o: SpaceDO) => (o as unknown as { sweepStale(n: number): void }).sweepStale(now));
    // silent for a few minutes with no other page of hers: still in the house
    await sweep(Date.now() + 5 * 60_000);
    await sleep(30);
    expect(watcher.msgs.some((m) => m.t === 'leave')).toBe(false);
    // past LONE_STALE_MS: gone
    await sweep(Date.now() + LONE_STALE_MS + 60_000);
    await watcher.next('leave', (m) => m.sid === sid);
    for (const c of [watcher, phone]) c.ws.close();
  });

  it('keeps an alarm only while a client that keeps alive is connected', async () => {
    const a = await signup('แพรว');
    const house = await newHouse(a.cookie);
    const stub = env.SPACE.get(env.SPACE.idFromName(house.id));
    const alarm = () => runInDurableObject(stub, (_o: SpaceDO, state) => state.storage.getAlarm());
    const old = await connect<M>(`/api/houses/${house.id}/ws`, a.cookie);
    await old.next('welcome');
    expect(await alarm()).toBeNull();
    const c = await connect<M>(`/api/houses/${house.id}/ws?tab=alarm-tab-001`, a.cookie);
    await c.next('welcome');
    expect(await alarm()).not.toBeNull();
    old.ws.close();
    c.ws.close();
  });

  it('sleeps until a socket can have gone silent, or the usage counts are due', async () => {
    const a = await signup('แพรว');
    const house = await newHouse(a.cookie);
    const stub = env.SPACE.get(env.SPACE.idFromName(house.id));
    /** Run the alarm now; how long until the next one? */
    const wake = async () => {
      await runDurableObjectAlarm(stub);
      return runInDurableObject(stub, async (_o: SpaceDO, state) => (await state.storage.getAlarm())! - Date.now());
    };
    const open = async (tab: string) => {
      const c = await connect<M>(`/api/houses/${house.id}/ws?tab=${tab}`, a.cookie);
      await c.next('welcome');
      c.ws.send('ping');
      await waitFor(() => c.pongs > 0 || undefined);
      return c;
    };
    const near = (ms: number) => ({ min: ms - 5000, max: ms + 1000 });
    const between = (n: number, { min, max }: { min: number; max: number }) => {
      expect(n).toBeGreaterThan(min);
      expect(n).toBeLessThan(max);
    };
    const laptop = await open('laptop-tab-01');
    between(await wake(), near(LONE_STALE_MS));
    // a second device of the same person: the first may be a ghost in a minute and a half
    const phone = await open('phone-tab-001');
    between(await wake(), near(STALE_MS));
    // where the monitor is on, the counts are written every five minutes
    phone.ws.close();
    await waitFor(async () =>
      runInDurableObject(stub, (o: SpaceDO) => {
        const self = o as unknown as { env: Env; peers(): { ws: WebSocket; p: { ua?: number } }[] };
        if (self.peers().length !== 1) return undefined;
        self.env = { ...self.env, MONITOR_ACCESS_TEAM: 'team', MONITOR_ACCESS_AUD: 'aud' };
        const { ws, p } = self.peers()[0]!;
        ws.serializeAttachment({ ...p, ua: Date.now() });
        return true;
      }),
    );
    between(await wake(), near(USAGE_FLUSH_MS));
    laptop.ws.close();
  });
});

describe("a signed-in account shows its saved look, not the cookie's", () => {
  /** A signed-in account whose cookie still carries the old name and look while the profile has moved on. */
  async function stale() {
    const g = await signup('ชื่อเก่า');
    const accounts = env.ACCOUNTS.get(env.ACCOUNTS.idFromName('accounts'));
    await accounts.resolve({
      key: `k-ghost-${g.uid}`,
      provider: 'google',
      current: { uid: g.uid, name: 'ชื่อเก่า', look: LOOK },
      fresh: { uid: 'unused', name: 'x' },
    });
    await accounts.saveProfile(g.uid, 'ชื่อใหม่', NEW_LOOK);
    const token = await issueSession(env.SESSION_SECRET, {
      uid: g.uid,
      name: 'ชื่อเก่า',
      look: LOOK,
      provider: 'google',
    });
    return { uid: g.uid, cookie: `${SESSION_COOKIE}=${token}` };
  }

  it('GET /api/me returns the profile and re-issues the cookie', async () => {
    const u = await stale();
    const res = await api('/api/me', { cookie: u.cookie });
    const { me } = await json<{ me: { name: string; look: Look } }>(res.clone());
    expect(me.name).toBe('ชื่อใหม่');
    expect(me.look).toEqual(NEW_LOOK);
    const set = res.headers.get('Set-Cookie');
    expect(set).toContain(`${SESSION_COOKIE}=`);
    // the new cookie alone carries the new look (a second read finds nothing more to refresh)
    const fresh = set!.split(';')[0]!;
    const again = await api('/api/me', { cookie: fresh });
    expect((await json<{ me: { look: Look } }>(again.clone())).me.look).toEqual(NEW_LOOK);
    expect(again.headers.get('Set-Cookie')).toBeNull();
  });

  it('a guest keeps what its cookie says', async () => {
    const g = await signup('แขก');
    const res = await api('/api/me', { cookie: g.cookie });
    expect(res.headers.get('Set-Cookie')).toBeNull();
    expect((await json<{ me: { name: string } }>(res)).me.name).toBe('แขก');
  });

  it('joining a house shows the profile look to the others', async () => {
    const u = await stale();
    const owner = await signup('เจ้าของ');
    const house = await newHouse(owner.cookie);
    await inviteAndJoin(owner.cookie, u.cookie, house.id);
    const watcher = await connect<M>(`/api/houses/${house.id}/ws`, owner.cookie);
    await watcher.next('welcome');
    const c = await connect<M>(`/api/houses/${house.id}/ws`, u.cookie);
    await c.next('welcome');
    const join = await watcher.next('join');
    expect(join.peer.name).toBe('ชื่อใหม่');
    expect(join.peer.look).toEqual(NEW_LOOK);
    watcher.ws.close();
    c.ws.close();
  });
});
