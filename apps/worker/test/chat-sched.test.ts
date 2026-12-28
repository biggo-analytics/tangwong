import type { SpaceServerMsg } from '@tangwong/protocol';
import { SCHED_MAX_PENDING } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import { api, connect, inviteAndJoin, newHouse, signup, sleep } from './helpers';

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
  return { a, b, house, path, ca, cb, wa };
}

it('a waiting message is listed to its writer only, posted as them at the time, and then gone from the list', async () => {
  const x = await crew();
  expect(x.wa.sched ?? []).toEqual([]);
  const at = Date.now() + 1500;
  x.ca.send({ t: 'sched.add', text: 'ตอนเช้าเจอกัน', at });
  const list = await x.ca.next('sched');
  expect(list.items).toEqual([{ id: expect.any(Number), ch: 0, text: 'ตอนเช้าเจอกัน', at }]);
  // nobody else hears of it, and it is not in the chat yet
  await sleep(200);
  expect(x.cb.msgs.some((m) => m.t === 'sched' || m.t === 'chat')).toBe(false);
  // when it is due it is posted as A, and the list empties
  const posted = await x.cb.next('chat', (m) => m.msg.text === 'ตอนเช้าเจอกัน');
  expect(posted.msg).toMatchObject({ uid: x.a.uid, name: 'ต้น' });
  expect((await x.ca.next('sched', (m) => m.items.length === 0)).items).toEqual([]);
  // after a reload the list is empty too
  const again = await connect<M>(x.path, x.a.cookie);
  expect((await again.next('welcome')).sched ?? []).toEqual([]);
});

it('a private message is posted to the other person; edit changes the text and time; cancel removes it', async () => {
  const x = await crew();
  x.ca.send({ t: 'sched.add', dm: x.b.uid, text: 'ฝากบอกตอนบ่าย', at: Date.now() + 60_000 });
  const id = (await x.ca.next('sched')).items[0]!.id;
  x.ca.send({ t: 'sched.edit', id, text: 'ฝากบอกตอนเย็น', at: Date.now() + 1500 });
  const changed = await x.ca.next('sched', (m) => m.items[0]?.text === 'ฝากบอกตอนเย็น');
  expect(changed.items[0]).toMatchObject({ id, dm: x.b.uid });
  const got = await x.cb.next('dm', (m) => m.msg.text === 'ฝากบอกตอนเย็น');
  expect(got.msg.uid).toBe(x.a.uid);
  // cancel
  x.ca.send({ t: 'sched.add', text: 'ยกเลิกฉัน', at: Date.now() + 1200 });
  const id2 = (await x.ca.next('sched', (m) => m.items.length === 1)).items[0]!.id;
  x.ca.send({ t: 'sched.cancel', id: id2 });
  expect((await x.ca.next('sched', (m) => m.items.length === 0)).items).toEqual([]);
  await sleep(1800);
  expect(x.cb.msgs.some((m) => m.t === 'chat' && m.msg.text === 'ยกเลิกฉัน')).toBe(false);
  // someone else's id is not found
  x.cb.send({ t: 'sched.cancel', id });
  expect((await x.cb.next('error')).code).toBe('no_message');
});

it('refuses a time in the past or more than 30 days ahead, a stranger, a room they cannot see, and a 21st message', async () => {
  const x = await crew();
  const err = async (m: Parameters<typeof x.ca.send>[0]) => {
    x.ca.send(m);
    return (await x.ca.next('error')).code;
  };
  expect(await err({ t: 'sched.add', text: 'x', at: Date.now() - 5 })).toBe('sched_time');
  expect(await err({ t: 'sched.add', text: 'x', at: Date.now() + 31 * 86_400_000 })).toBe('sched_time');
  expect(await err({ t: 'sched.add', dm: 'nobody', text: 'x', at: Date.now() + 5000 })).toBe('no_member');
  expect(await err({ t: 'sched.add', ch: 999, text: 'x', at: Date.now() + 5000 })).toBe('not_allowed');
  for (let i = 0; i < SCHED_MAX_PENDING; i++) {
    x.ca.send({ t: 'sched.add', text: `m${i}`, at: Date.now() + 600_000 + i });
    await sleep(120);
  }
  await x.ca.next('sched', (m) => m.items.length === SCHED_MAX_PENDING);
  expect(await err({ t: 'sched.add', text: 'เกิน', at: Date.now() + 5000 })).toBe('sched_full');
});

it('is dropped, not posted, when the room is gone', async () => {
  const x = await crew();
  x.ca.send({ t: 'ch.add', name: 'ห้องชั่วคราว', members: [x.a.uid, x.b.uid] });
  const ch = (await x.ca.next('ch')).channel.id;
  x.ca.send({ t: 'sched.add', ch, text: 'ไปห้องที่หาย', at: Date.now() + 1500 });
  await x.ca.next('sched');
  x.ca.send({ t: 'ch.del', id: ch });
  await x.ca.next('ch.gone');
  await sleep(2200);
  expect(x.cb.msgs.some((m) => m.t === 'chat' && m.msg.text === 'ไปห้องที่หาย')).toBe(false);
  expect((await x.ca.next('sched', (m) => m.items.length === 0)).items).toEqual([]);
});

it('is dropped, not posted, when the writer leaves the house', async () => {
  const x = await crew();
  x.cb.send({ t: 'sched.add', text: 'จากคนที่ออกไป', at: Date.now() + 1500 });
  await x.cb.next('sched');
  expect((await api(`/api/houses/${x.house.id}/leave`, { body: {}, cookie: x.b.cookie })).status).toBe(200);
  await sleep(2200);
  expect(x.ca.msgs.some((m) => m.t === 'chat' && m.msg.text === 'จากคนที่ออกไป')).toBe(false);
});
