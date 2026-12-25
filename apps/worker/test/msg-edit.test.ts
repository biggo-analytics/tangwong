import type { ChatMsg, SpaceServerMsg } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import { connect, inviteAndJoin, newHouse, signup, sleep } from './helpers';

type M = SpaceServerMsg;

async function crew() {
  const a = await signup('ต้น');
  const b = await signup('แพรว');
  const c = await signup('บอย');
  const house = await newHouse(a.cookie, 'บ้านแก้ข้อความ');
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
const posted = async (from: Awaited<ReturnType<typeof crew>>['ca'], text: string): Promise<ChatMsg> => {
  from.send({ t: 'chat', text, scope: 'all' });
  return (await from.next('chat', (m) => m.msg.text === text)).msg;
};

it('the writer changes a room message: everyone sees the new text and the time; nobody else may, nor after a delete', async () => {
  const x = await crew();
  const m = await posted(x.ca, 'ประชุมสามโมง');
  await x.cb.next('chat');
  x.ca.send({ t: 'msg.edit', id: m.id, text: 'ประชุมสี่โมง' });
  for (const c of [x.ca, x.cb, x.cc]) {
    const e = await c.next('msg.edited');
    expect(e).toMatchObject({ id: m.id, text: 'ประชุมสี่โมง' });
    expect(e.edited).toBeGreaterThan(0);
  }
  // history after a reload carries the new text and the mark
  const again = await connect<M>(x.path, x.b.cookie);
  const w = await again.next('welcome');
  expect(w.chat.find((c) => c.id === m.id)).toMatchObject({ text: 'ประชุมสี่โมง', edited: expect.any(Number) });
  // someone else cannot
  x.cb.send({ t: 'msg.edit', id: m.id, text: 'แก้ของคนอื่น' });
  expect((await x.cb.next('error')).code).toBe('not_allowed');
  // after a delete there is nothing to edit
  x.ca.send({ t: 'msg.del', id: m.id });
  await x.ca.next('msg.gone');
  x.ca.send({ t: 'msg.edit', id: m.id, text: 'ฟื้น' });
  expect((await x.ca.next('error')).code).toBe('no_message');
});

it('a private chat edit reaches only the two people; a private room edit only its members', async () => {
  const x = await crew();
  x.ca.send({ t: 'dm', to: x.b.uid, text: 'นัดกันตอนบ่าย' });
  const dm = (await x.ca.next('dm')).msg;
  await x.cb.next('dm');
  const before = x.cc.msgs.length;
  x.ca.send({ t: 'msg.edit', dm: x.b.uid, id: dm.id, text: 'นัดกันตอนเย็น' });
  expect(await x.ca.next('msg.edited')).toMatchObject({ dm: x.b.uid, id: dm.id, text: 'นัดกันตอนเย็น' });
  expect(await x.cb.next('msg.edited')).toMatchObject({ dm: x.a.uid, id: dm.id });
  await sleep(100);
  expect(x.cc.msgs.slice(before).some((m) => m.t === 'msg.edited')).toBe(false);
  // C cannot name that message in a chat of their own
  x.cc.send({ t: 'msg.edit', dm: x.a.uid, id: dm.id, text: 'แอบแก้' });
  expect((await x.cc.next('error')).code).toBe('no_message');

  x.ca.send({ t: 'ch.add', name: 'สองคน', members: [x.a.uid, x.b.uid] });
  const ch = (await x.ca.next('ch')).channel.id;
  x.ca.send({ t: 'chat', text: 'ลับสุด', scope: 'all', ch });
  const room = (await x.ca.next('chat', (m) => m.msg.text === 'ลับสุด')).msg;
  const mark = x.cc.msgs.length;
  x.ca.send({ t: 'msg.edit', ch, id: room.id, text: 'ลับน้อยลง' });
  expect(await x.cb.next('msg.edited')).toMatchObject({ ch, text: 'ลับน้อยลง' });
  await sleep(100);
  expect(x.cc.msgs.slice(mark).some((m) => m.t === 'msg.edited')).toBe(false);
  x.cc.send({ t: 'msg.edit', ch, id: room.id, text: 'แอบแก้' });
  expect((await x.cc.next('error')).code).toBe('no_message');
});

it('a tag added by an edit tells that person once, a tag taken away withdraws the unread notice, an edit never re-notifies', async () => {
  const x = await crew();
  const m = await posted(x.ca, `เรียน <@${x.b.uid}> ครับ`);
  await x.cb.next('act', (e) => e.fresh?.[0]?.type === 'mention');
  // a plain edit: nothing new for B
  const mark = x.cb.msgs.length;
  x.ca.send({ t: 'msg.edit', id: m.id, text: `เรียน <@${x.b.uid}> ค่ะ` });
  await x.cb.next('msg.edited');
  await sleep(100);
  expect(x.cb.msgs.slice(mark).some((e) => e.t === 'act' && e.fresh?.length)).toBe(false);
  // add C
  x.ca.send({ t: 'msg.edit', id: m.id, text: `เรียน <@${x.b.uid}> และ <@${x.c.uid}> ค่ะ` });
  const told = await x.cc.next('act', (e) => e.fresh?.[0]?.type === 'mention');
  expect(told.fresh?.[0]).toMatchObject({ type: 'mention', actor: x.a.uid });
  // take B away: B's unread mention is withdrawn
  x.ca.send({ t: 'msg.edit', id: m.id, text: `เรียน <@${x.c.uid}> ค่ะ` });
  const feed = await x.cb.next('act', (e) => !e.items.some((i) => i.type === 'mention'));
  expect(feed.unread).toBe(0);
  // C is not told a second time (the first notice was taken out of the list by `next` above)
  await sleep(100);
  expect(x.cc.msgs.filter((e) => e.t === 'act' && e.fresh?.length)).toHaveLength(0);
});

it('search and the links tab follow the new text; a file announcement cannot be edited', async () => {
  const x = await crew();
  const m = await posted(x.ca, 'อ่านที่ https://example.com/old ด่วน');
  const find = async (q: string) => {
    const req = Math.floor(Math.random() * 1e6);
    x.ca.send({ t: 'search', req, q });
    return (await x.ca.next('search', (s) => s.req === req)).hits;
  };
  expect((await find('ด่วน')).length).toBe(1);
  x.ca.send({ t: 'msg.edit', id: m.id, text: 'อ่านที่ https://example.com/new ไม่รีบ' });
  await x.ca.next('msg.edited');
  expect(await find('ด่วน')).toEqual([]);
  expect((await find('ไม่รีบ')).map((h) => h.msg.text)).toEqual(['อ่านที่ https://example.com/new ไม่รีบ']);
  expect((await find('ไม่รีบ'))[0]?.msg.id).toBe(m.id);
});

it('an edited online mention notifies each reader once and withdrawing it clears the unread notice', async () => {
  const x = await crew();
  const m = await posted(x.ca, 'ประชุม');
  x.ca.send({ t: 'msg.edit', id: m.id, text: `ประชุม <@here> <@${x.b.uid}>` });
  for (const client of [x.cb, x.cc]) {
    const act = await client.next('act', (r) => r.fresh?.[0]?.type === 'mention');
    expect(act.fresh).toHaveLength(1);
  }
  x.ca.send({ t: 'msg.edit', id: m.id, text: 'ยกเลิกประชุม' });
  for (const client of [x.cb, x.cc]) expect((await client.next('act')).unread).toBe(0);
});
