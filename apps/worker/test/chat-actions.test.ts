import type { SpaceServerMsg } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import { connect, inviteAndJoin, newHouse, signup, sleep } from './helpers';

type M = SpaceServerMsg;

async function crew() {
  const a = await signup('ต้น'); // owner
  const b = await signup('แพรว');
  const c = await signup('บอย');
  const house = await newHouse(a.cookie, 'บ้านแอ็กชันแชท');
  await inviteAndJoin(a.cookie, b.cookie, house.id);
  await inviteAndJoin(a.cookie, c.cookie, house.id);
  const path = `/api/houses/${house.id}/ws`;
  const ca = await connect<M>(path, a.cookie);
  await ca.next('welcome');
  const cb = await connect<M>(path, b.cookie);
  await cb.next('welcome');
  const cc = await connect<M>(path, c.cookie);
  await cc.next('welcome');
  return { a, b, c, house, path, ca, cb, cc };
}

/** A room only a and b (plus staff) see, with one message from b in it. */
async function room(x: Awaited<ReturnType<typeof crew>>) {
  x.ca.send({ t: 'ch.add', name: 'ทีม', members: [x.a.uid, x.b.uid] });
  const ch = (await x.ca.next('ch')).channel.id;
  await x.cb.next('ch');
  x.cb.send({ t: 'chat', text: 'ในห้อง', scope: 'all', ch });
  const id = (await x.cb.next('chat', (m) => m.msg.ch === ch)).msg.id;
  await x.ca.next('chat', (m) => m.msg.ch === ch);
  return { ch, id };
}

async function houseMsg(x: Awaited<ReturnType<typeof crew>>, text = 'สวัสดี') {
  x.cb.send({ t: 'chat', text, scope: 'all' });
  const id = (await x.cb.next('chat', (m) => m.msg.text === text)).msg.id;
  await x.ca.next('chat', (m) => m.msg.id === id);
  await x.cc.next('chat', (m) => m.msg.id === id);
  return id;
}

it('reactions: add, remove, shared live, listed in history, limited and validated', async () => {
  const x = await crew();
  const id = await houseMsg(x);
  x.ca.send({ t: 'msg.rx', id, emoji: '👍', on: true });
  x.cb.send({ t: 'msg.rx', id, emoji: '👍', on: true });
  const seen = await x.cc.next('msg.rx', (m) => (m.rx['👍']?.length ?? 0) === 2);
  expect(seen.rx['👍']).toEqual([x.a.uid, x.b.uid]);
  // history on a new connection carries them
  const again = await connect<M>(x.path, x.c.cookie);
  expect((await again.next('welcome')).chat.find((m) => m.id === id)?.rx).toEqual({ '👍': [x.a.uid, x.b.uid] });
  x.ca.send({ t: 'msg.rx', id, emoji: '👍', on: false });
  expect((await x.cb.next('msg.rx', (m) => m.rx['👍']?.length === 1 && m.rx['👍'][0] === x.b.uid)).rx).toEqual({
    '👍': [x.b.uid],
  });

  // not an emoji: the schema refuses it (no reply, nothing stored)
  for (const bad of ['a', '<b>', '👍x', '😀'.repeat(13), ''])
    x.ca.send({ t: 'msg.rx', id, emoji: bad, on: true } as never);
  // zwj, flag, keycap, skin tone are fine
  for (const ok of ['🙇‍♀️', '🇹🇭', '1️⃣', '👍🏽']) x.ca.send({ t: 'msg.rx', id, emoji: ok, on: true });
  await x.cb.next('msg.rx', (m) => Object.keys(m.rx).length === 5);
  await sleep(1100); // the rate limit is per second

  // at most 20 different emoji on one message
  const many = ['😀', '😃', '😄', '😁', '😆', '😅', '🤣', '😂', '🙂', '🙃', '😉', '😊', '😇', '🥰', '😍'];
  for (const e of many) {
    x.ca.send({ t: 'msg.rx', id, emoji: e, on: true });
    await sleep(30);
  }
  await x.cb.next('msg.rx', (m) => Object.keys(m.rx).length === 20);
  x.ca.send({ t: 'msg.rx', id, emoji: '🤩', on: true });
  expect((await x.ca.next('error', (m) => m.code === 'too_many_reactions')).code).toBe('too_many_reactions');
  // an emoji already there can still be joined
  x.cc.send({ t: 'msg.rx', id, emoji: '😀', on: true });
  expect((await x.ca.next('msg.rx', (m) => !!m.rx['😀']?.includes(x.c.uid))).rx['😀']).toHaveLength(2);
});

it('reactions in a private room reach only people who can see it; outsiders get no_message', async () => {
  const x = await crew();
  const { ch, id } = await room(x);
  x.cb.send({ t: 'msg.rx', ch, id, emoji: '❤️', on: true });
  expect((await x.ca.next('msg.rx')).rx).toEqual({ '❤️': [x.b.uid] });
  x.cc.send({ t: 'msg.rx', ch, id, emoji: '😂', on: true });
  expect((await x.cc.next('error')).code).toBe('no_message');
  await sleep(50);
  expect(x.cc.msgs.some((m) => m.t === 'msg.rx')).toBe(false);
  // not even by naming it as a house message
  x.cc.send({ t: 'msg.rx', id, emoji: '😂', on: true });
  expect((await x.cc.next('error', (m) => m.code === 'no_message')).code).toBe('no_message');
});

it('reactions in a private conversation: only the two people, each sees the other as dm', async () => {
  const x = await crew();
  x.ca.send({ t: 'dm', to: x.b.uid, text: 'ลับ' });
  const id = (await x.cb.next('dm')).msg.id;
  x.cb.send({ t: 'msg.rx', dm: x.a.uid, id, emoji: '🙏', on: true });
  expect(await x.ca.next('msg.rx')).toMatchObject({ dm: x.b.uid, id, rx: { '🙏': [x.b.uid] } });
  expect(await x.cb.next('msg.rx')).toMatchObject({ dm: x.a.uid });
  x.cc.send({ t: 'msg.rx', dm: x.a.uid, id, emoji: '🙏', on: true });
  expect((await x.cc.next('error')).code).toBe('no_message');
  expect(x.cc.msgs.some((m) => m.t === 'msg.rx')).toBe(false);
  // the history has it
  x.cb.send({ t: 'dm.sync', with: x.a.uid });
  expect((await x.cb.next('dm.chats')).msgs[0]?.rx).toEqual({ '🙏': [x.b.uid] });
});

it('pins: anyone who can see the room pins; only the pinner or staff unpins; private chat: either person', async () => {
  const x = await crew();
  const id = await houseMsg(x, 'ประกาศ');
  x.cc.send({ t: 'msg.pin', id, on: true });
  const pinned = await x.ca.next('pins', (m) => m.pins.length === 1);
  expect(pinned.pins[0]).toMatchObject({ by: x.c.uid, msg: { id, text: 'ประกาศ' } });
  // b is a plain member and did not pin it
  x.cb.send({ t: 'msg.pin', id, on: false });
  expect((await x.cb.next('error')).code).toBe('not_allowed');
  // staff may
  x.ca.send({ t: 'msg.pin', id, on: false });
  expect((await x.cb.next('pins', (m) => m.pins.length === 0)).pins).toEqual([]);
  // the pinner may
  x.cc.send({ t: 'msg.pin', id, on: true });
  await x.cb.next('pins', (m) => m.pins.length === 1);
  x.cc.send({ t: 'msg.pin', id, on: false });
  await x.cb.next('pins', (m) => m.pins.length === 0);

  // a new connection learns the house pins on welcome
  x.cb.send({ t: 'msg.pin', id, on: true });
  await x.ca.next('pins', (m) => m.pins.length === 1);
  const w = await (await connect<M>(x.path, x.c.cookie)).next('welcome');
  expect(w.pins).toHaveLength(1);

  // private chat: the receiver may pin and unpin although the sender wrote it
  x.ca.send({ t: 'dm', to: x.b.uid, text: 'โน้ต' });
  const did = (await x.cb.next('dm')).msg.id;
  x.cb.send({ t: 'msg.pin', dm: x.a.uid, id: did, on: true });
  expect((await x.ca.next('pins', (m) => m.dm === x.b.uid && m.pins.length === 1)).pins[0]?.msg.text).toBe('โน้ต');
  x.ca.send({ t: 'msg.pin', dm: x.b.uid, id: did, on: false });
  await x.cb.next('pins', (m) => m.dm === x.a.uid && m.pins.length === 0);
  // someone else cannot pin in it
  x.cc.send({ t: 'msg.pin', dm: x.a.uid, id: did, on: true });
  expect((await x.cc.next('error')).code).toBe('no_message');
});

it('pins are limited per conversation', async () => {
  const x = await crew();
  const ids: number[] = [];
  for (let i = 0; i < 21; i++) {
    x.cb.send({ t: 'chat', text: `m${i}`, scope: 'all' });
    await sleep(60);
    ids.push((await x.cb.next('chat', (m) => m.msg.text === `m${i}`)).msg.id);
  }
  for (const id of ids.slice(0, 20)) {
    x.cb.send({ t: 'msg.pin', id, on: true });
    await sleep(60);
  }
  await x.cb.next('pins', (m) => m.pins.length === 20);
  x.cb.send({ t: 'msg.pin', id: ids[20]!, on: true });
  expect((await x.cb.next('error')).code).toBe('too_many_pins');
});

it('saved messages are per person, include private ones, and follow room visibility', async () => {
  const x = await crew();
  const id = await houseMsg(x, 'เก็บไว้');
  const { ch, id: rid } = await room(x);
  x.cb.send({ t: 'msg.save', id, on: true });
  x.cb.send({ t: 'msg.save', ch, id: rid, on: true });
  const list = await x.cb.next('saved', (m) => m.items.length === 2);
  expect(list.items.map((i) => i.msg.text).sort()).toEqual(['เก็บไว้', 'ในห้อง'].sort());
  expect(list.items.find((i) => i.msg.text === 'ในห้อง')?.ch).toBe(ch);
  // nobody else gets anything, and c cannot save the room message
  x.cc.send({ t: 'msg.save', ch, id: rid, on: true });
  expect((await x.cc.next('error')).code).toBe('no_message');
  expect(x.ca.msgs.some((m) => m.t === 'saved')).toBe(false);
  const w = await (await connect<M>(x.path, x.b.cookie)).next('welcome');
  expect(w.saved).toHaveLength(2);
  expect((await (await connect<M>(x.path, x.c.cookie)).next('welcome')).saved).toEqual([]);
  // un-save
  x.cb.send({ t: 'msg.save', id, on: false });
  expect(
    (await x.cb.next('saved', (m) => m.items.length === 1 && m.items[0]?.msg.text === 'ในห้อง')).items[0]?.msg.text,
  ).toBe('ในห้อง');
  // b is taken out of the room: the saved copy disappears from their list
  x.ca.send({ t: 'ch.edit', id: ch, name: 'ทีม', members: [x.a.uid] });
  x.cb.send({ t: 'msg.save', id, on: true });
  expect(
    (await x.cb.next('saved', (m) => m.items.length === 1 && m.items[0]?.msg.text === 'เก็บไว้')).items[0]?.msg.text,
  ).toBe('เก็บไว้');
});

it('mark unread is per person, counts from that message and clears when read', async () => {
  const x = await crew();
  const first = await houseMsg(x, 'หนึ่ง');
  await houseMsg(x, 'สอง');
  await houseMsg(x, 'สาม');
  x.cc.send({ t: 'msg.unread', id: first });
  expect((await x.cc.next('marks')).marks).toEqual([{ ch: 0, id: first, n: 3 }]);
  await sleep(50);
  expect(x.ca.msgs.some((m) => m.t === 'marks')).toBe(false);
  const w = await (await connect<M>(x.path, x.c.cookie)).next('welcome');
  expect(w.marks).toEqual([{ ch: 0, id: first, n: 3 }]);
  x.cc.send({ t: 'msg.read', ch: 0 });
  expect((await x.cc.next('marks', (m) => m.marks.length === 0)).marks).toEqual([]);

  // private conversation
  x.ca.send({ t: 'dm', to: x.b.uid, text: 'หนึ่ง' });
  const d1 = (await x.cb.next('dm')).msg.id;
  x.ca.send({ t: 'dm', to: x.b.uid, text: 'สอง' });
  await x.cb.next('dm', (m) => m.msg.text === 'สอง');
  x.cb.send({ t: 'msg.unread', dm: x.a.uid, id: d1 });
  expect((await x.cb.next('marks')).marks).toEqual([{ with: x.a.uid, id: d1, n: 2 }]);
});

it('delete: your own message, or any message for staff in the house and rooms, never in a private chat', async () => {
  const x = await crew();
  const id = await houseMsg(x, 'ลบฉัน');
  x.cc.send({ t: 'msg.del', id });
  expect((await x.cc.next('error')).code).toBe('not_allowed');
  x.cb.send({ t: 'msg.pin', id, on: true });
  x.cb.send({ t: 'msg.rx', id, emoji: '👍', on: true });
  x.cb.send({ t: 'msg.save', id, on: true });
  await x.cb.next('saved');
  x.cb.send({ t: 'msg.del', id });
  expect((await x.cc.next('msg.gone')).id).toBe(id);
  await x.cb.next('saved', (m) => m.items.length === 0);
  const w = await (await connect<M>(x.path, x.c.cookie)).next('welcome');
  expect(w.chat.some((m) => m.id === id)).toBe(false);
  expect(w.pins).toEqual([]);

  const id2 = await houseMsg(x, 'ผู้ดูแลลบ');
  x.ca.send({ t: 'msg.del', id: id2 });
  expect((await x.cb.next('msg.gone', (m) => m.id === id2)).id).toBe(id2);

  x.cb.send({ t: 'dm', to: x.a.uid, text: 'ส่วนตัว' });
  const d = (await x.ca.next('dm')).msg.id;
  x.ca.send({ t: 'msg.del', dm: x.b.uid, id: d });
  expect((await x.ca.next('error')).code).toBe('not_allowed');
  x.cb.send({ t: 'msg.del', dm: x.a.uid, id: d });
  expect((await x.ca.next('msg.gone', (m) => m.dm !== undefined)).dm).toBe(x.b.uid);
});

it('forwarding is an ordinary message: it respects who may see the target room', async () => {
  const x = await crew();
  const { ch } = await room(x);
  // c cannot post into the hidden room, so cannot forward there
  x.cc.send({ t: 'chat', text: 'ส่งต่อ ↪ ต้น: “สวัสดี”', scope: 'all', ch });
  expect((await x.cc.next('error')).code).toBe('not_allowed');
  // b can, and a gets it
  x.cb.send({ t: 'chat', text: 'ส่งต่อ ↪ ต้น: “สวัสดี”', scope: 'all', ch });
  expect((await x.ca.next('chat', (m) => m.msg.text.startsWith('ส่งต่อ'))).msg.ch).toBe(ch);
});
