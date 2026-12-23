import { env, runInDurableObject } from 'cloudflare:test';
import type { SpaceServerMsg } from '@tangwong/protocol';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SpaceDO } from '../src/space-do';
import { api, connect, inviteAndJoin, newHouse, signup, sleep, waitFor } from './helpers';
import { fakePushService, type PushCall, readPush, type Subscriber, subscriberKeys } from './push-helpers';

type M = SpaceServerMsg;
afterEach(() => vi.restoreAllMocks());

const stub = (id: string) => env.SPACE.get(env.SPACE.idFromName(id));
const rows = <T>(id: string, q: string, ...args: (string | number)[]) =>
  runInDurableObject(stub(id), (_o: SpaceDO, state) => state.storage.sql.exec(q, ...args).toArray() as T[]);

async function houseOfTwo(name = 'บ้านริมคลอง') {
  const a = await signup('ต้น');
  const b = await signup('แพรว');
  const house = await newHouse(a.cookie, name);
  await inviteAndJoin(a.cookie, b.cookie, house.id);
  return { a, b, house };
}

const subscribe = (house: string, cookie: string, sub: Subscriber | object) =>
  api(`/api/houses/${house}/push`, { body: 'json' in sub ? sub.json : sub, cookie });

async function owner(house: string, cookie: string) {
  const ws = await connect<M>(`/api/houses/${house}/ws`, cookie);
  await ws.next('welcome');
  return ws;
}

const forSub = (calls: PushCall[], sub: Subscriber) => calls.filter((c) => c.endpoint === sub.endpoint);

async function awayB() {
  const { a, b, house } = await houseOfTwo();
  const calls = fakePushService();
  const subB = await subscriberKeys();
  await subscribe(house.id, b.cookie, subB);
  const wa = await owner(house.id, a.cookie);
  const wb = await owner(house.id, b.cookie);
  return { a, b, house, calls, subB, wa, wb };
}
const bAway = async (house: string, wb: { ws: WebSocket }) => {
  wb.ws.close();
  await waitFor(async () => (await runInDurableObject(stub(house), (o: SpaceDO) => o.adminInfo()))?.online === 1);
};

describe('chat room sound settings', () => {
  it('"every message" pushes plain messages of that room to someone away; "tagged only" and "mute" do not; settings survive a reconnect and end by themselves', async () => {
    const { b, house, calls, subB, wa, wb } = await awayB();
    wb.send({ t: 'chat.notify', ch: 0, mode: 'all' });
    const set = await wb.next('chat.notify');
    expect(set.items).toEqual([{ ch: 0, mode: 'all' }]);
    await bAway(house.id, wb);
    wa.send({ t: 'chat', text: 'สวัสดีทุกคน', scope: 'all' });
    const first = await waitFor(() => forSub(calls, subB)[0]);
    expect(await readPush(first, subB)).toMatchObject({ body: 'ต้น: สวัสดีทุกคน' });

    // back, change to tagged only: plain messages stay quiet, a mention still goes out
    const wb2 = await owner(house.id, b.cookie);
    wb2.send({ t: 'chat.notify', ch: 0, mode: 'mentions', until: Date.now() + 3600_000 });
    expect((await wb2.next('chat.notify')).items[0]).toMatchObject({ ch: 0, mode: 'mentions' });
    await bAway(house.id, wb2);
    wa.send({ t: 'chat', text: 'เรื่องเล็ก', scope: 'all' });
    await wa.next('chat', (m) => m.msg.text === 'เรื่องเล็ก');
    await sleep(100);
    expect(forSub(calls, subB)).toHaveLength(1);
    wa.send({ t: 'chat', text: `<@${b.uid}> เรื่องใหญ่`, scope: 'all' });
    await waitFor(() => forSub(calls, subB)[1]);

    // muted: not even a mention; and the welcome of a new connection carries the setting
    const wb3 = await owner(house.id, b.cookie);
    wb3.send({ t: 'chat.notify', ch: 0, mode: 'mute', until: Date.now() + 3600_000 });
    await wb3.next('chat.notify');
    const w = await connect<M>(`/api/houses/${house.id}/ws`, b.cookie);
    expect((await w.next('welcome')).notify).toMatchObject([{ ch: 0, mode: 'mute' }]);
    w.ws.close();
    await bAway(house.id, wb3);
    wa.send({ t: 'chat', text: `<@${b.uid}> ได้ยินไหม`, scope: 'all' });
    await wa.next('chat', (m) => m.msg.text.includes('ได้ยินไหม'));
    await sleep(100);
    expect(forSub(calls, subB)).toHaveLength(2);

    // the end time passes: back to the default (mentions are pushed again)
    await runInDurableObject(stub(house.id), (_o: SpaceDO, state) => {
      state.storage.sql.exec(
        'UPDATE kv SET v = ? WHERE k = ?',
        JSON.stringify({ 0: { mode: 'mute', until: Date.now() - 1 } }),
        `cn:${b.uid}`,
      );
    });
    wa.send({ t: 'chat', text: `<@${b.uid}> ตอนนี้ล่ะ`, scope: 'all' });
    await waitFor(() => forSub(calls, subB)[2]);
  });

  it('only a room the person can see can be set, an end time cannot go with "all", "default" clears, forgetting erases', async () => {
    const { a, b, house, wa, wb } = await awayB();
    wa.send({ t: 'ch.add', name: 'ลับ', members: [a.uid] });
    const ch = (await wa.next('ch')).channel.id;
    wb.send({ t: 'chat.notify', ch, mode: 'mute' });
    expect((await wb.next('error')).code).toBe('no_channel');
    wb.send({ t: 'chat.notify', ch: 0, mode: 'all', until: Date.now() + 1000 });
    expect((await wb.next('error')).code).toBe('bad_request');
    wb.send({ t: 'chat.notify', ch: 0, mode: 'mute', until: Date.now() + 365 * 86400_000 });
    const [e] = (await wb.next('chat.notify')).items;
    expect(e!.until!).toBeLessThanOrEqual(Date.now() + 36 * 3600_000);
    expect(await rows(house.id, 'SELECT k FROM kv WHERE k = ?', `cn:${b.uid}`)).toHaveLength(1);
    wb.send({ t: 'chat.notify', ch: 0, mode: 'default' });
    expect((await wb.next('chat.notify', (m) => m.items.length === 0)).items).toEqual([]);
    expect(await rows(house.id, 'SELECT k FROM kv WHERE k = ?', `cn:${b.uid}`)).toHaveLength(0);
    // erased with the account
    wb.send({ t: 'chat.notify', ch: 0, mode: 'mute' });
    await wb.next('chat.notify');
    await runInDurableObject(stub(house.id), (o: SpaceDO) => o.forget(b.uid));
    expect(await rows(house.id, 'SELECT k FROM kv WHERE k = ?', `cn:${b.uid}`)).toHaveLength(0);
  });

  it('a muted private chat sends no push for that person only, and ends by itself; only a member can be set; forgetting the sender clears it', async () => {
    const { a, b, house, calls, subB, wa, wb } = await awayB();
    const c = await signup('ใบเตย');
    await inviteAndJoin(a.cookie, c.cookie, house.id);
    wb.send({ t: 'chat.notify', dm: a.uid, mode: 'mentions' });
    expect((await wb.next('error')).code).toBe('bad_request');
    wb.send({ t: 'chat.notify', dm: 'nobody', mode: 'mute' });
    expect((await wb.next('error')).code).toBe('no_member');
    wb.send({ t: 'chat.notify', dm: b.uid, mode: 'mute' });
    expect((await wb.next('error')).code).toBe('no_member');
    wb.send({ t: 'chat.notify', ch: 0, dm: a.uid, mode: 'mute' });
    expect((await wb.next('error')).code).toBe('bad_request');
    wb.send({ t: 'chat.notify', mode: 'mute' });
    expect((await wb.next('error')).code).toBe('bad_request');

    wb.send({ t: 'chat.notify', dm: a.uid, mode: 'mute', until: Date.now() + 3600_000 });
    expect((await wb.next('chat.notify')).items).toMatchObject([{ ch: -1, dm: a.uid, mode: 'mute' }]);
    // rooms and private chats live side by side
    wb.send({ t: 'chat.notify', ch: 0, mode: 'all' });
    expect((await wb.next('chat.notify', (m) => m.items.length === 2)).items).toHaveLength(2);
    await bAway(house.id, wb);

    wa.send({ t: 'dm', to: b.uid, text: 'เงียบไว้' });
    await wa.next('dm');
    const wc = await owner(house.id, c.cookie);
    wc.send({ t: 'dm', to: b.uid, text: 'คนอื่นเรียก' });
    await wc.next('dm');
    await waitFor(() => forSub(calls, subB)[0]);
    await sleep(100);
    expect(forSub(calls, subB)).toHaveLength(1);
    expect(JSON.stringify(await readPush(forSub(calls, subB)[0]!, subB))).toContain('ใบเตย');

    // the end time passes: pushed again
    await runInDurableObject(stub(house.id), (_o: SpaceDO, state) => {
      state.storage.sql.exec(
        'UPDATE kv SET v = ? WHERE k = ?',
        JSON.stringify({ [`d:${a.uid}`]: { mode: 'mute', until: Date.now() - 1 } }),
        `cn:${b.uid}`,
      );
    });
    wa.send({ t: 'dm', to: b.uid, text: 'ตอนนี้ล่ะ' });
    await waitFor(() => forSub(calls, subB)[1]);

    // forgetting the sender takes the setting out of the other person's record
    await runInDurableObject(stub(house.id), (_o: SpaceDO, state) => {
      state.storage.sql.exec(
        'UPDATE kv SET v = ? WHERE k = ?',
        JSON.stringify({ [`d:${c.uid}`]: { mode: 'mute' }, 0: { mode: 'all' } }),
        `cn:${b.uid}`,
      );
    });
    await runInDurableObject(stub(house.id), (o: SpaceDO) => o.forget(c.uid));
    const [r] = await rows<{ v: string }>(house.id, 'SELECT v FROM kv WHERE k = ?', `cn:${b.uid}`);
    expect(JSON.parse(r!.v)).toEqual({ 0: { mode: 'all' } });
  });
});
