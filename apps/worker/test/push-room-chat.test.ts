import { env, runInDurableObject } from 'cloudflare:test';
import { PUSH_MUTE, type SpaceServerMsg } from '@tangwong/protocol';
import { afterEach, expect, it, vi } from 'vitest';
import type { SpaceDO } from '../src/space-do';
import { api, connect, inviteAndJoin, newHouse, signup, sleep, waitFor } from './helpers';
import { fakePushService, type PushCall, readPush, type Subscriber, subscriberKeys } from './push-helpers';

type M = SpaceServerMsg;
afterEach(() => vi.restoreAllMocks());

const stub = (id: string) => env.SPACE.get(env.SPACE.idFromName(id));
const forSub = (calls: PushCall[], sub: Subscriber) => calls.filter((c) => c.endpoint === sub.endpoint);
const subscribe = (house: string, cookie: string, sub: Subscriber, muted?: number) =>
  api(`/api/houses/${house}/push`, { body: muted ? { ...sub.json, muted } : sub.json, cookie });
async function online(house: string, cookie: string) {
  const ws = await connect<M>(`/api/houses/${house}/ws`, cookie);
  await ws.next('welcome');
  return ws;
}

it('pushes a room message to members who are away and asked for it: not the sender, not the muted, not the ones here; one per room in a window', async () => {
  const a = await signup('ต้น');
  const [b, c, d, e] = [await signup('แพรว'), await signup('ใบเตย'), await signup('มะลิ'), await signup('ฝน')];
  const house = await newHouse(a.cookie, 'บ้านริมคลอง');
  for (const m of [b, c, d, e]) await inviteAndJoin(a.cookie, m.cookie, house.id);
  const calls = fakePushService();
  const [sa, sb, sc, sd, se] = await Promise.all([1, 2, 3, 4, 5].map(() => subscriberKeys()));
  await subscribe(house.id, a.cookie, sa!);
  await subscribe(house.id, b.cookie, sb!);
  await subscribe(house.id, c.cookie, sc!, PUSH_MUTE.rooms);
  await subscribe(house.id, d.cookie, sd!);
  await subscribe(house.id, e.cookie, se!, PUSH_MUTE.preview);
  // D muted the house room (a setting the server keeps), and is away
  const wd = await online(house.id, d.cookie);
  wd.send({ t: 'chat.notify', ch: 0, mode: 'mute' });
  await wd.next('chat.notify');
  wd.ws.close();
  // the sender is in the house; so is nobody else
  const wa = await online(house.id, a.cookie);
  await waitFor(async () => (await runInDurableObject(stub(house.id), (o: SpaceDO) => o.adminInfo()))?.online === 1);

  wa.send({ t: 'chat', text: 'เย็นนี้กินข้าวด้วยกันไหม', scope: 'all' });
  const first = await waitFor(() => forSub(calls, sb!)[0]);
  expect(await readPush(first, sb!)).toEqual({
    v: 1,
    title: 'บ้านริมคลอง',
    body: 'ห้อง ทั้งบ้าน · ต้น: เย็นนี้กินข้าวด้วยกันไหม',
    tag: `${house.id}:r:0`,
    url: `/h/${house.id}?ch=0`,
  });
  // someone who hides the text gets a notice without it
  const hidden = await waitFor(() => forSub(calls, se!)[0]);
  expect(await readPush(hidden, se!)).toMatchObject({ private: true, title: 'ตั้งวง', body: 'มีการแจ้งเตือนใหม่' });

  // two more in the window are counted, not pushed
  wa.send({ t: 'chat', text: 'สอง', scope: 'all' });
  wa.send({ t: 'chat', text: 'สาม', scope: 'all' });
  await wa.next('chat', (m) => m.msg.text === 'สาม');
  await sleep(150);
  expect(forSub(calls, sb!)).toHaveLength(1);
  // the sender, the one who turned room messages off and the one who muted the room got nothing
  expect(forSub(calls, sa!)).toHaveLength(0);
  expect(forSub(calls, sc!)).toHaveLength(0);
  expect(forSub(calls, sd!)).toHaveLength(0);
  // the counted ones wait in a row that holds the latest line only
  const batch = await runInDurableObject(stub(house.id), (_o: SpaceDO, s) =>
    s.storage.sql.exec("SELECT pending, total, line FROM push_batch WHERE key = 'r:0' AND uid = ?", b.uid).toArray(),
  );
  expect(batch).toEqual([{ pending: 2, total: 3, line: 'ห้อง ทั้งบ้าน · ต้น: สาม' }]);

  // someone in the house (connected) is not pushed
  const wb = await online(house.id, b.cookie);
  const before = calls.length;
  wa.send({ t: 'chat', text: 'ยังอยู่ไหม', scope: 'all' });
  await wb.next('chat', (m) => m.msg.text === 'ยังอยู่ไหม');
  await sleep(150);
  expect(calls.length).toBe(before);
});

it('a private room message is pushed only to people who can read that room, and names the room', async () => {
  const a = await signup('ต้น');
  const [b, c] = [await signup('แพรว'), await signup('ใบเตย')];
  const house = await newHouse(a.cookie, 'บ้านริมคลอง');
  for (const m of [b, c]) await inviteAndJoin(a.cookie, m.cookie, house.id);
  const calls = fakePushService();
  const [sb, sc] = await Promise.all([subscriberKeys(), subscriberKeys()]);
  await subscribe(house.id, b.cookie, sb);
  await subscribe(house.id, c.cookie, sc);
  const wa = await online(house.id, a.cookie);
  wa.send({ t: 'ch.add', name: 'ลับ', members: [a.uid, b.uid] });
  const ch = (await wa.next('ch')).channel.id;
  wa.send({ t: 'chat', text: 'เรื่องลับ', scope: 'all', ch });
  const got = await waitFor(() => forSub(calls, sb)[0]);
  expect(await readPush(got, sb)).toMatchObject({
    body: 'ห้อง ลับ · ต้น: เรื่องลับ',
    tag: `${house.id}:r:${ch}`,
    url: `/h/${house.id}?ch=${ch}`,
  });
  await sleep(150);
  expect(forSub(calls, sc)).toHaveLength(0);
});
