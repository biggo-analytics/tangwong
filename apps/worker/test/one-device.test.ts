import type { SpaceServerMsg } from '@tangwong/protocol';
import { CLOSE_BUSY, CLOSE_DISPLACED } from '@tangwong/protocol';
import { describe, expect, it } from 'vitest';
import { connect, inviteAndJoin, newHouse, signup, waitFor } from './helpers';

type M = SpaceServerMsg;

const closed = (ws: WebSocket) =>
  new Promise<number>((resolve) => ws.addEventListener('close', (e) => resolve(e.code), { once: true }));

describe('one device per account', () => {
  it('asks the second device, and moves the account over only when it says so', async () => {
    const a = await signup('แพรว');
    const b = await signup('บอย');
    const house = await newHouse(a.cookie);
    await inviteAndJoin(a.cookie, b.cookie, house.id);
    const path = (q: string) => `/api/houses/${house.id}/ws?${q}`;
    const watcher = await connect<M>(path('tab=watcher-tab-01&dev=watcher-dev-01'), b.cookie);
    await watcher.next('welcome');

    const phone = await connect<M>(path('tab=phone-tab-001&dev=phone-dev-0001'), a.cookie);
    const sidPhone = (await phone.next('welcome')).sid;
    await watcher.next('join', (m) => m.peer.sid === sidPhone);

    // a second tab of the same device is asked first: the first tab keeps working
    const tab2 = await connect<M>(path('tab=phone-tab-002&dev=phone-dev-0001'), a.cookie);
    const tabRefused = closed(tab2.ws);
    expect(await tab2.next('busy')).toMatchObject({ by: 'tab' });
    expect(await tabRefused).toBe(CLOSE_BUSY);
    expect(phone.msgs.some((m) => m.t === 'displaced')).toBe(false);

    // and takes over when it says so
    const goneTab1 = closed(phone.ws);
    const tab2b = await connect<M>(path('tab=phone-tab-002&dev=phone-dev-0001&take=1'), a.cookie);
    const sidTab2 = (await tab2b.next('welcome')).sid;
    expect(await phone.next('displaced')).toMatchObject({ by: 'tab' });
    expect(await goneTab1).toBe(CLOSE_DISPLACED);
    await watcher.next('leave', (m) => m.sid === sidPhone);
    await watcher.next('join', (m) => m.peer.sid === sidTab2);
    watcher.msgs.length = 0;

    // another device without the ask: told it is busy, never joins, nobody sees it
    const laptop = await connect<M>(path('tab=laptop-tab-01&dev=laptop-dev-001'), a.cookie);
    const refused = closed(laptop.ws);
    expect(await laptop.next('busy')).not.toHaveProperty('by');
    expect(await refused).toBe(CLOSE_BUSY);
    expect(laptop.msgs.some((m) => m.t === 'welcome')).toBe(false);
    expect(watcher.msgs.some((m) => m.t === 'join' || m.t === 'leave')).toBe(false);

    // the same tab reconnecting (a refresh, a new sid) is not asked
    const phone2 = await connect<M>(path('tab=phone-tab-002&dev=phone-dev-0001'), a.cookie);
    await phone2.next('welcome');

    // taking over: the old device is let go without the tab wording, the new one joins
    const gonePhone = closed(phone2.ws);
    const laptop2 = await connect<M>(path('tab=laptop-tab-01&dev=laptop-dev-001&take=1'), a.cookie);
    const w = await laptop2.next('welcome');
    expect(await phone2.next('displaced')).not.toHaveProperty('by');
    expect(await gonePhone).toBe(CLOSE_DISPLACED);
    expect(w.peers.map((p) => p.name)).not.toContain('แพรว');
    await waitFor(() => watcher.msgs.filter((m) => m.t === 'leave').length >= 2 || undefined);

    // and back again from the first device
    const back = await connect<M>(path('tab=phone-tab-009&dev=phone-dev-0001'), a.cookie);
    await back.next('busy');
    const back2 = await connect<M>(path('tab=phone-tab-009&dev=phone-dev-0001&take=1'), a.cookie);
    await back2.next('welcome');
    await laptop2.next('displaced');
    for (const c of [watcher, phone, back2]) c.ws.close();
  });

  it('never counts or refuses a client without a device id (an old page left open keeps working)', async () => {
    const a = await signup('แพรว');
    const house = await newHouse(a.cookie);
    const old = await connect<M>(`/api/houses/${house.id}/ws?tab=old-tab-0001`, a.cookie);
    await old.next('welcome');
    const next = await connect<M>(`/api/houses/${house.id}/ws?tab=new-tab-0001&dev=new-device-001`, a.cookie);
    await next.next('welcome');
    const old2 = await connect<M>(`/api/houses/${house.id}/ws`, a.cookie);
    await old2.next('welcome');
    expect(old.msgs.some((m) => m.t === 'displaced')).toBe(false);
    for (const c of [old, next, old2]) c.ws.close();
  });

  it('a malformed device id counts as none', async () => {
    const a = await signup('แพรว');
    const house = await newHouse(a.cookie);
    const one = await connect<M>(`/api/houses/${house.id}/ws?dev=good-device-1`, a.cookie);
    await one.next('welcome');
    const two = await connect<M>(`/api/houses/${house.id}/ws?dev=x`, a.cookie);
    await two.next('welcome');
    one.ws.close();
    two.ws.close();
  });
});
