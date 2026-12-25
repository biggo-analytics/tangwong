import { env, runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test';
import { PUSH_MUTE, type SpaceServerMsg } from '@tangwong/protocol';
import { afterEach, expect, it, vi } from 'vitest';
import { PUSH_GAP_MS } from '../src/push';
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

/* Counted room pushes wait for the end of a window; access is checked again when they are sent. */
async function world(people: string[]) {
  const a = await signup('ต้น');
  const who: Record<string, Awaited<ReturnType<typeof signup>>> = {};
  const house = await newHouse(a.cookie, 'บ้านริมคลอง');
  for (const n of people) {
    who[n] = await signup(n);
    await inviteAndJoin(a.cookie, who[n]!.cookie, house.id);
  }
  const calls = fakePushService();
  const subs: Record<string, Subscriber> = {};
  for (const n of people) {
    subs[n] = await subscriberKeys();
    await subscribe(house.id, who[n]!.cookie, subs[n]!);
  }
  const wa = await online(house.id, a.cookie);
  wa.send({ t: 'ch.add', name: 'ลับ', members: [a.uid, ...people.map((n) => who[n]!.uid)] });
  const ch = (await wa.next('ch')).channel.id;
  const rows = <T>(q: string, ...args: (string | number)[]) =>
    runInDurableObject(stub(house.id), (_o: SpaceDO, s) => s.storage.sql.exec(q, ...args).toArray() as T[]);
  const pushes = (n: string) => forSub(calls, subs[n]!).length;
  const away = (ws: { ws: WebSocket }) => {
    ws.ws.close();
    return waitFor(async () => (await runInDurableObject(stub(house.id), (o: SpaceDO) => o.adminInfo()))?.online === 1);
  };
  /** The window ends: age what is counted and let the alarm send it. */
  const flush = async () => {
    await runInDurableObject(stub(house.id), (_o: SpaceDO, s) => {
      s.storage.sql.exec('UPDATE push_batch SET last = last - ?', PUSH_GAP_MS);
      s.storage.setAlarm(Date.now() + 60_000);
    });
    await runDurableObjectAlarm(stub(house.id));
    await sleep(150);
  };
  return { a, who, house, ch, wa, rows, pushes, away, flush, calls, subs };
}

it('drops counted room pushes of someone banned, removed from the room or muted since, and sends the rest', async () => {
  const w = await world(['b', 'c', 'd', 'e']);
  const { who, ch, wa } = w;
  wa.send({ t: 'chat', text: 'หนึ่ง', scope: 'all', ch });
  for (const n of ['b', 'c', 'd', 'e']) await waitFor(() => w.pushes(n) === 1);
  wa.send({ t: 'chat', text: 'สอง', scope: 'all', ch });
  await waitFor(
    async () => (await w.rows('SELECT 1 FROM push_batch WHERE key = ? AND pending = 1', `r:${ch}`)).length === 4,
  );

  // b is taken out of the room, c mutes it, d is banned: all after the second message was counted
  wa.send({ t: 'ch.edit', id: ch, name: 'ลับ', members: [w.a.uid, who.c!.uid, who.d!.uid, who.e!.uid] });
  await sleep(150);
  const wc = await online(w.house.id, who.c!.cookie);
  wc.send({ t: 'chat.notify', ch, mode: 'mute' });
  await wc.next('chat.notify');
  await w.away(wc);
  await w.rows('UPDATE members SET banned = 1 WHERE uid = ?', who.d!.uid);
  await w.flush();

  const second = await waitFor(() => forSub(w.calls, w.subs.e!)[1]);
  const last = await readPush(second, w.subs.e!);
  expect(last.body).toContain('ต้น: สอง');
  expect(last.body).toContain('(ข้อความใหม่ 2 ข้อความ)');
  for (const n of ['b', 'c', 'd']) expect(w.pushes(n)).toBe(1);
  expect(await w.rows('SELECT uid FROM push_batch WHERE pending = 1')).toEqual([]);
  // the text of the dropped ones is gone from the house
  expect(await w.rows("SELECT uid FROM push_batch WHERE line LIKE '%สอง%'")).toEqual([]);
});

it('does the same for a mention and for a thread reply', async () => {
  const w = await world(['b', 'e']);
  const { who, ch, wa } = w;
  // a mention outside a thread (key m:<room>:<writer>)
  for (const t of ['หนึ่ง', 'สอง'])
    wa.send({ t: 'chat', text: `<@${who.b!.uid}> <@${who.e!.uid}> ${t}`, scope: 'all', ch });
  await waitFor(
    async () => (await w.rows("SELECT 1 FROM push_batch WHERE key LIKE 'm:%' AND pending = 1")).length === 2,
  );
  // a thread of b's own message: b follows it, e is mentioned in the replies (key t:<first message>)
  const wb = await online(w.house.id, who.b!.cookie);
  wb.send({ t: 'chat', text: 'เรื่องของแพรว', scope: 'all', ch });
  const root = (await wb.next('chat', (m) => m.msg.text === 'เรื่องของแพรว')).msg.id;
  await w.away(wb);
  for (const t of ['ตอบหนึ่ง', 'ตอบสอง'])
    wa.send({ t: 'chat', text: `<@${who.e!.uid}> ${t}`, scope: 'all', ch, parent: root });
  await waitFor(
    async () => (await w.rows(`SELECT 1 FROM push_batch WHERE key = 't:${root}' AND pending = 1`)).length === 2,
  );

  // b loses the room (and with it the thread); e stays
  wa.send({ t: 'ch.edit', id: ch, name: 'ลับ', members: [w.a.uid, who.e!.uid] });
  await sleep(150);
  const before = { b: w.pushes('b'), e: w.pushes('e') };
  await w.flush();
  await waitFor(() => w.pushes('e') > before.e);
  expect(w.pushes('b')).toBe(before.b);
  expect(await w.rows('SELECT key FROM push_batch WHERE uid = ? AND pending = 1', who.b!.uid)).toEqual([]);
});

it('sends one private group push per recipient using the direct-message preference', async () => {
  const w = await world(['b', 'c', 'd']);
  const { who, wa, house, subs } = w;
  await subscribe(house.id, who.c!.cookie, subs.c!, PUSH_MUTE.direct);
  wa.send({ t: 'ch.add', name: 'ทริป', members: [who.b!.uid, who.c!.uid], group: true });
  const ch = (await wa.next('ch')).channel.id;
  wa.send({ t: 'chat', text: 'ไปไหนดี', scope: 'all', ch });
  const first = await waitFor(() => forSub(w.calls, subs.b!)[0]);
  expect(await readPush(first, subs.b!)).toMatchObject({ tag: `${house.id}:g:${ch}`, url: `/h/${house.id}?ch=${ch}` });
  expect(await w.rows('SELECT uid, key FROM push_batch')).toEqual([{ uid: who.b!.uid, key: `g:${ch}` }]);
});
