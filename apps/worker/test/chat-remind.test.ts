import { env, runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test';
import { REMIND_MAX_AHEAD_MS, REMIND_MAX_PENDING, type SpaceServerMsg } from '@tangwong/protocol';
import { afterEach, expect, it, vi } from 'vitest';
import type { SpaceDO } from '../src/space-do';
import { api, connect, inviteAndJoin, newHouse, signup, waitFor } from './helpers';
import { decryptPush, fakePushService, subscriberKeys } from './push-helpers';

type M = SpaceServerMsg;
afterEach(() => {
  vi.restoreAllMocks();
});

async function pair() {
  const a = await signup('ต้น'); // owner
  const b = await signup('แพรว');
  const house = await newHouse(a.cookie, 'บ้านเตือน');
  await inviteAndJoin(a.cookie, b.cookie, house.id);
  const path = `/api/houses/${house.id}/ws`;
  const ca = await connect<M>(path, a.cookie);
  await ca.next('welcome');
  const cb = await connect<M>(path, b.cookie);
  await cb.next('welcome');
  const space = env.SPACE.get(env.SPACE.idFromName(house.id));
  return { a, b, house, path, ca, cb, space };
}
type Pair = Awaited<ReturnType<typeof pair>>;

async function say(x: Pair, text: string, ch = 0) {
  x.ca.send({ t: 'chat', text, scope: 'all', ...(ch ? { ch } : {}) });
  return (await x.cb.next('chat', (m) => m.msg.text === text)).msg.id;
}
const hour = () => Date.now() + 3_600_000;
/** Make every waiting reminder due and run the house's alarm. */
async function fire(x: Pair) {
  await runInDurableObject(x.space, (_: SpaceDO, state) => {
    state.storage.sql.exec('UPDATE chat_remind SET at = ?', Date.now() - 1);
  });
  await runDurableObjectAlarm(x.space);
}
const count = (x: Pair) =>
  runInDurableObject(
    x.space,
    (_: SpaceDO, state) => state.storage.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM chat_remind').one().n,
  );

it('keeps a reminder private, moves it when asked again, and cancels it', async () => {
  const x = await pair();
  const id = await say(x, 'ช่วยดูสไลด์');
  const at = hour();
  x.cb.send({ t: 'msg.remind', id, at });
  const [row] = (await x.cb.next('reminds')).items;
  expect(row).toMatchObject({ at, ch: 0, msg: { id, text: 'ช่วยดูสไลด์' } });
  await runInDurableObject(x.space, async (_: SpaceDO, state) => {
    expect(await state.storage.getAlarm()).toBeLessThanOrEqual(at);
  });
  x.cb.send({ t: 'msg.remind', id, at: at + 1000 });
  expect((await x.cb.next('reminds', (m) => m.items[0]?.at === at + 1000)).items).toHaveLength(1);
  // another person neither sees it nor can cancel it
  x.ca.send({ t: 'remind.cancel', id: row!.id });
  expect((await x.ca.next('reminds')).items).toEqual([]);
  expect(await count(x)).toBe(1);
  x.cb.send({ t: 'remind.cancel', id: row!.id });
  await x.cb.next('reminds', (m) => m.items.length === 0);
  expect(await count(x)).toBe(0);
});

it('refuses times outside the next 30 days, unknown messages and more than the limit', async () => {
  const x = await pair();
  const id = await say(x, 'หนึ่ง');
  for (const at of [Date.now() - 1000, Date.now() + REMIND_MAX_AHEAD_MS + 60_000]) {
    x.cb.send({ t: 'msg.remind', id, at });
    await x.cb.next('error', (m) => m.code === 'bad_remind_time');
  }
  x.cb.send({ t: 'msg.remind', id: id + 999, at: hour() });
  await x.cb.next('error', (m) => m.code === 'no_message');
  await runInDurableObject(x.space, (_: SpaceDO, state) => {
    for (let i = 0; i < REMIND_MAX_PENDING; i++)
      state.storage.sql.exec(
        "INSERT INTO chat_remind(uid, kind, mid, at) VALUES (?, 'c', ?, ?)",
        x.b.uid,
        id + 1000 + i,
        hour(),
      );
  });
  x.cb.send({ t: 'msg.remind', id, at: hour() });
  await x.cb.next('error', (m) => m.code === 'too_many_reminds');
  expect(await count(x)).toBe(REMIND_MAX_PENDING);
});

it('fires once into the activity feed with a link to the message, in chat and in a private chat', async () => {
  const x = await pair();
  const id = await say(x, 'ส่งงานด้วย');
  x.cb.send({ t: 'msg.remind', id, at: hour() });
  await x.cb.next('reminds');
  await fire(x);
  const act = await x.cb.next('act', (m) => !!m.fresh?.length);
  expect(act.fresh![0]).toMatchObject({ type: 'remind', ch: 0, msg: { id }, actor: x.a.uid, read: false });
  expect(await count(x)).toBe(0);
  await runDurableObjectAlarm(x.space);
  // a later connection still finds it unread
  const again = await connect<M>(x.path, x.b.cookie);
  const feed = (await again.next('welcome')).act!;
  expect(feed.items.filter((i) => i.type === 'remind')).toHaveLength(1);

  x.ca.send({ t: 'dm', to: x.b.uid, text: 'ลับ' });
  const dm = (await x.cb.next('dm', (m) => m.msg.text === 'ลับ')).msg.id;
  x.cb.send({ t: 'msg.remind', dm: x.a.uid, id: dm, at: hour() });
  await x.cb.next('reminds', (m) => m.items.length === 1);
  await fire(x);
  const private_ = await x.cb.next('act', (m) => m.fresh?.[0]?.msg.id === dm);
  expect(private_.fresh![0]).toMatchObject({ type: 'remind', with: x.a.uid });
});

it('says a deleted message was deleted, and says nothing about a room that closed to the person', async () => {
  const x = await pair();
  const gone = await say(x, 'จะถูกลบ');
  x.cb.send({ t: 'msg.remind', id: gone, at: hour() });
  await x.cb.next('reminds');
  x.ca.send({ t: 'msg.del', id: gone });
  await x.cb.next('msg.gone');
  x.cb.send({ t: 'remind.list' });
  expect((await x.cb.next('reminds', (m) => !!m.items[0] && !m.items[0].msg)).items[0]).not.toHaveProperty('ch');
  await fire(x);
  const act = await x.cb.next('act', (m) => !!m.fresh?.length);
  expect(act.fresh![0]).toMatchObject({ type: 'remind', gone: true, msg: { text: '' } });

  x.ca.send({ t: 'ch.add', name: 'ทีม', members: [x.a.uid, x.b.uid] });
  const ch = (await x.ca.next('ch')).channel.id;
  await x.cb.next('ch');
  const secret = await say(x, 'ในห้องทีม', ch);
  x.cb.send({ t: 'msg.remind', ch, id: secret, at: hour() });
  await x.cb.next('reminds', (m) => m.items.length === 1);
  x.ca.send({ t: 'ch.edit', id: ch, name: 'ทีม', members: [x.a.uid] });
  await x.cb.next('ch.gone');
  await fire(x);
  await x.cb.next('reminds', (m) => m.items.length === 0);
  x.cb.send({ t: 'remind.list' });
  await x.cb.next('reminds');
  const again = await connect<M>(x.path, x.b.cookie);
  const items = (await again.next('welcome')).act!.items;
  expect(items.some((i) => i.msg.text === 'ในห้องทีม')).toBe(false);
});

it('pushes to a person who is away', async () => {
  const x = await pair();
  const sub = await subscriberKeys();
  const calls = fakePushService();
  expect((await api(`/api/houses/${x.house.id}/push`, { cookie: x.b.cookie, body: sub.json })).status).toBe(200);
  const id = await say(x, 'อย่าลืมประชุม');
  x.cb.send({ t: 'msg.remind', id, at: hour() });
  await x.cb.next('reminds');
  x.cb.ws.close();
  await waitFor(async () => (await x.space.adminInfo())?.online === 1);
  await fire(x);
  const call = await waitFor(() => calls[0]);
  const payload = JSON.parse(await decryptPush(call.body, sub.privateKey, sub.p256dh, sub.auth)) as { body: string };
  expect(payload.body).toBe('เตือน: ข้อความจาก ต้น: อย่าลืมประชุม');
});

it.each(['forget-me', 'kick', 'ban'] as const)('deletes waiting reminders on %s', async (how) => {
  const x = await pair();
  const id = await say(x, 'ไว้ก่อน');
  x.cb.send({ t: 'msg.remind', id, at: hour() });
  await x.cb.next('reminds');
  if (how === 'forget-me') {
    const res = await api(`/api/houses/${x.house.id}/forget-me`, { cookie: x.b.cookie, body: {} });
    expect(res.status).toBe(200);
  } else
    expect(await runInDurableObject(x.space, (o: SpaceDO) => o.remove(x.a.uid, x.b.uid, how === 'ban'))).toEqual({
      ok: true,
    });
  expect(await count(x)).toBe(0);
});
