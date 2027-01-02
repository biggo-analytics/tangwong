import { env, runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test';
import { SCHED_MAX_PENDING, type SpaceServerMsg } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import { api, connect, inviteAndJoin, newHouse, signup } from './helpers';

type M = SpaceServerMsg;

async function crew() {
  const a = await signup('ต้น');
  const b = await signup('แพรว');
  const house = await newHouse(a.cookie, 'บ้านตั้งเวลา');
  await inviteAndJoin(a.cookie, b.cookie, house.id);
  const path = `/api/houses/${house.id}/ws`;
  const ca = await connect<M>(path, a.cookie);
  const wa = await ca.next('welcome');
  const cb = await connect<M>(path, b.cookie);
  await cb.next('welcome');
  const space = env.SPACE.get(env.SPACE.idFromName(house.id));
  return { a, b, house, path, ca, cb, wa, space };
}

type Crew = Awaited<ReturnType<typeof crew>>;
const later = () => Date.now() + 60_000;

/** Make messages due without waiting for wall time, then run the alarm the house actually scheduled. */
async function fire(x: Crew) {
  await runInDurableObject(x.space, (_o, state) => {
    state.storage.sql.exec('UPDATE chat_sched SET at = ?', Date.now() - 1);
  });
  expect(await runDurableObjectAlarm(x.space)).toBe(true);
}

it('a waiting message is listed to its writer only, posted as them at the time, and then gone from the list', async () => {
  const x = await crew();
  expect(x.wa.sched ?? []).toEqual([]);
  const at = later();
  x.ca.send({ t: 'sched.add', text: 'ตอนเช้าเจอกัน', at });
  const list = await x.ca.next('sched');
  expect(list.items).toEqual([{ id: expect.any(Number), ch: 0, text: 'ตอนเช้าเจอกัน', at }]);
  // An earlier alarm for another house feature must leave this message waiting.
  expect(await runDurableObjectAlarm(x.space)).toBe(true);
  await runInDurableObject(x.space, async (_o, state) => {
    expect(await state.storage.getAlarm()).toBeLessThanOrEqual(at);
    expect(state.storage.sql.exec('SELECT at FROM chat_sched').one()).toEqual({ at });
  });
  expect(x.cb.msgs.some((m) => m.t === 'sched' || m.t === 'chat')).toBe(false);
  await fire(x);
  const posted = await x.cb.next('chat', (m) => m.msg.text === 'ตอนเช้าเจอกัน');
  expect(posted.msg).toMatchObject({ uid: x.a.uid, name: 'ต้น' });
  expect((await x.ca.next('sched')).items).toEqual([]);
  const again = await connect<M>(x.path, x.a.cookie);
  expect((await again.next('welcome')).sched ?? []).toEqual([]);
});

it('only the writer can edit or cancel a waiting message, and only the edited DM is delivered', async () => {
  const x = await crew();
  x.ca.send({ t: 'sched.add', dm: x.b.uid, text: 'ฝากบอกตอนบ่าย', at: later() });
  const id = (await x.ca.next('sched')).items[0]!.id;
  // Check ownership while the message still exists.
  x.cb.send({ t: 'sched.edit', id, text: 'ข้อความของคนอื่น' });
  expect((await x.cb.next('error')).code).toBe('no_message');
  x.cb.send({ t: 'sched.cancel', id });
  expect((await x.cb.next('error')).code).toBe('no_message');

  const at = later() + 60_000;
  x.ca.send({ t: 'sched.edit', id, text: 'ฝากบอกตอนเย็น', at });
  const changed = await x.ca.next('sched');
  expect(changed.items).toEqual([{ id, dm: x.b.uid, text: 'ฝากบอกตอนเย็น', at }]);
  x.ca.send({ t: 'sched.add', text: 'ยกเลิกฉัน', at: at + 1 });
  const id2 = (await x.ca.next('sched')).items[1]!.id;
  x.ca.send({ t: 'sched.cancel', id: id2 });
  expect((await x.ca.next('sched')).items).toEqual(changed.items);

  await fire(x);
  expect((await x.cb.next('dm')).msg).toMatchObject({ uid: x.a.uid, text: 'ฝากบอกตอนเย็น' });
  expect((await x.ca.next('sched')).items).toEqual([]);
  expect(x.cb.msgs.some((m) => m.t === 'chat' && m.msg.text === 'ยกเลิกฉัน')).toBe(false);
  await runInDurableObject(x.space, (_o, state) => {
    expect(state.storage.sql.exec('SELECT id FROM chat WHERE text = ?', 'ยกเลิกฉัน').toArray()).toEqual([]);
  });
});

it('refuses a time in the past or more than 30 days ahead, a stranger, a room they cannot see, and a 21st message', async () => {
  const x = await crew();
  const err = async (m: Parameters<typeof x.ca.send>[0]) => {
    x.ca.send(m);
    return (await x.ca.next('error')).code;
  };
  expect(await err({ t: 'sched.add', text: 'x', at: Date.now() - 5 })).toBe('sched_time');
  expect(await err({ t: 'sched.add', text: 'x', at: Date.now() + 31 * 86_400_000 })).toBe('sched_time');
  expect(await err({ t: 'sched.add', dm: 'nobody', text: 'x', at: later() })).toBe('no_member');
  expect(await err({ t: 'sched.add', ch: 999, text: 'x', at: later() })).toBe('not_allowed');
  // Fill up to the boundary without hitting the unrelated WebSocket frame limit.
  await runInDurableObject(x.space, (_o, state) => {
    const { sql } = state.storage;
    for (let i = 1; i < SCHED_MAX_PENDING; i++) {
      sql.exec('INSERT INTO chat_sched(uid, ch, text, at) VALUES (?, 0, ?, ?)', x.a.uid, `m${i}`, later());
    }
  });
  x.ca.send({ t: 'sched.add', text: 'พอดี', at: later() });
  expect((await x.ca.next('sched')).items).toHaveLength(SCHED_MAX_PENDING);
  expect(await err({ t: 'sched.add', text: 'เกิน', at: later() })).toBe('sched_full');
  x.cb.send({ t: 'sched.add', text: 'อีกคน', at: later() });
  expect((await x.cb.next('sched')).items).toHaveLength(1);
});

it('is dropped, not posted, when the room is gone', async () => {
  const x = await crew();
  x.ca.send({ t: 'ch.add', name: 'ห้องชั่วคราว', members: [x.a.uid, x.b.uid] });
  const ch = (await x.ca.next('ch')).channel.id;
  x.ca.send({ t: 'sched.add', ch, text: 'ไปห้องที่หาย', at: later() });
  await x.ca.next('sched');
  x.ca.send({ t: 'ch.del', id: ch });
  await x.ca.next('ch.gone');
  await fire(x);
  expect((await x.ca.next('sched')).items).toEqual([]);
  expect(x.cb.msgs.some((m) => m.t === 'chat' && m.msg.text === 'ไปห้องที่หาย')).toBe(false);
  await runInDurableObject(x.space, (_o, state) => {
    expect(state.storage.sql.exec('SELECT id FROM chat WHERE ch = ?', ch).toArray()).toEqual([]);
  });
});

it('rechecks the sender’s room membership at delivery even when the room still exists', async () => {
  const x = await crew();
  x.ca.send({ t: 'ch.add', name: 'ทีม', members: [x.a.uid, x.b.uid] });
  const ch = (await x.ca.next('ch')).channel.id;
  await x.cb.next('ch');
  x.cb.send({ t: 'sched.add', ch, text: 'ข้อความเดิม', at: later() });
  expect((await x.cb.next('sched')).items[0]?.ch).toBe(ch);
  x.ca.send({ t: 'ch.edit', id: ch, name: 'ทีม', members: [x.a.uid] });
  await x.cb.next('ch.gone');
  await fire(x);
  await runInDurableObject(x.space, (_o, state) => {
    expect(state.storage.sql.exec('SELECT id FROM chat_sched WHERE uid = ?', x.b.uid).toArray()).toEqual([]);
    expect(state.storage.sql.exec('SELECT id FROM chat WHERE ch = ? AND text = ?', ch, 'ข้อความเดิม').toArray()).toEqual(
      [],
    );
  });
});

it('removes messages by members who leave and drops DMs addressed to them', async () => {
  const x = await crew();
  x.cb.send({ t: 'sched.add', text: 'จากคนที่ออกไป', at: later() });
  await x.cb.next('sched');
  x.ca.send({ t: 'sched.add', dm: x.b.uid, text: 'ถึงคนที่ออกไป', at: later() });
  await x.ca.next('sched');
  expect((await api(`/api/houses/${x.house.id}/leave`, { body: {}, cookie: x.b.cookie })).status).toBe(200);
  await runInDurableObject(x.space, (_o, state) => {
    expect(state.storage.sql.exec('SELECT uid FROM chat_sched').toArray()).toEqual([{ uid: x.a.uid }]);
  });
  await fire(x);
  expect((await x.ca.next('sched')).items).toEqual([]);
  expect(x.ca.msgs.some((m) => m.t === 'chat' && m.msg.text === 'จากคนที่ออกไป')).toBe(false);
  await runInDurableObject(x.space, (_o, state) => {
    expect(state.storage.sql.exec('SELECT id FROM dm WHERE text = ?', 'ถึงคนที่ออกไป').toArray()).toEqual([]);
  });
});
