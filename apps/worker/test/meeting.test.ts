import { env, runInDurableObject } from 'cloudflare:test';
import type { SpaceServerMsg } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import type { SpaceDO } from '../src/space-do';
import { api, connect, inviteAndJoin, newHouse, signup } from './helpers';

type M = SpaceServerMsg;

const STATE = { status: 'free', mic: true, cam: false, share: false, sit: true, lock: false, call: false };
const stroke = (n: number) => ({ c: 1, w: 4, e: false, p: [n, n, n + 10, n + 10] });

async function threeInHouse() {
  const a = await signup('ต้น');
  const b = await signup('แพรว');
  const c = await signup('บอย');
  const house = await newHouse(a.cookie);
  await inviteAndJoin(a.cookie, b.cookie, house.id);
  await inviteAndJoin(a.cookie, c.cookie, house.id);
  const ca = await connect<M>(`/api/houses/${house.id}/ws`, a.cookie);
  const cb = await connect<M>(`/api/houses/${house.id}/ws`, b.cookie);
  const cc = await connect<M>(`/api/houses/${house.id}/ws`, c.cookie);
  for (const cl of [ca, cb, cc]) expect((await cl.next('welcome')).meet.standup).toBeNull();
  return { a, b, c, house, ca, cb, cc };
}

it('runs a daily standup for the people in the meeting room', async () => {
  const { a, b, c, house, ca, cb, cc } = await threeInHouse();

  // only people standing in the room can start
  ca.send({ t: 'mt.start', shuffle: false, secs: 90 });
  expect((await ca.next('error')).code).toBe('mt_not_in_room');

  ca.send({ t: 'state', zone: 'meet', ...STATE });
  cb.send({ t: 'state', zone: 'meet', ...STATE });
  await cc.next('state', (m) => m.zone === 'meet');
  await cc.next('state', (m) => m.zone === 'meet');

  // a written update can come from anywhere (บอย is outside)
  cc.send({ t: 'mt.update', yesterday: 'ทำหน้าแรก', today: 'ต่อ API', blockers: 'รอ key' });
  const upd = (await ca.next('mt', (m) => m.meet.updates.length === 1)).meet;
  expect(upd.updates[0]).toMatchObject({ uid: c.uid, name: 'บอย', blockers: 'รอ key', day: upd.day });

  ca.send({ t: 'mt.start', shuffle: false, secs: 90 });
  const started = (await cc.next('mt', (m) => m.meet.standup !== null)).meet.standup!;
  expect(started.order.map((t) => t.uid)).toEqual([a.uid, b.uid]); // บอย is not in the room
  expect(started.by).toEqual({ uid: a.uid, name: 'ต้น' });
  ca.send({ t: 'mt.start', shuffle: false, secs: 90 });
  expect((await ca.next('error')).code).toBe('mt_standup_running');

  // บอย comes in late and queues; people outside cannot move the standup on
  cc.send({ t: 'mt.next' });
  expect((await cc.next('error')).code).toBe('mt_not_in_room');
  cc.send({ t: 'state', zone: 'meet', ...STATE });
  cc.send({ t: 'mt.join' });
  expect((await ca.next('mt', (m) => m.meet.standup?.order.length === 3)).meet.standup?.order[2]?.uid).toBe(c.uid);

  cb.send({ t: 'mt.next' });
  expect((await ca.next('mt', (m) => m.meet.standup?.at === 1)).meet.standup?.order[0]?.secs).not.toBeNull();
  cb.send({ t: 'mt.skip' });
  await ca.next('mt', (m) => m.meet.standup?.at === 2);
  cc.send({ t: 'mt.next' }); // the last speaker → the standup ends with a summary
  const done = (await cb.next('mt', (m) => m.meet.standup === null && m.meet.history.length === 1)).meet;
  expect(done.history[0]?.turns.map((t) => [t.name, t.skipped])).toEqual([
    ['ต้น', false],
    ['แพรว', true],
    ['บอย', false],
  ]);
  expect(done.history[0]?.blockers).toEqual([{ uid: c.uid, name: 'บอย', text: 'รอ key' }]);

  // a member who opens the house later sees the result
  const late = await connect<M>(`/api/houses/${house.id}/ws`, b.cookie);
  expect((await late.next('welcome')).meet.history[0]?.turns).toHaveLength(3);
});

it('keeps the meeting whiteboard to the room, and raised hands to the people still in it', async () => {
  const { a, ca, cb, cc } = await threeInHouse();
  ca.send({ t: 'state', zone: 'meet', ...STATE });
  cb.send({ t: 'state', zone: 'meet', ...STATE });
  await cc.next('state', (m) => m.zone === 'meet');
  await cc.next('state', (m) => m.zone === 'meet');

  cc.send({ t: 'mt.stroke', stroke: stroke(1) });
  expect((await cc.next('error')).code).toBe('mt_not_in_room');
  ca.send({ t: 'mt.stroke', stroke: stroke(5) });
  expect((await cb.next('mt.stroke')).stroke.p[0]).toBe(5);
  // Reading stored strokes follows the same room boundary as receiving live strokes.
  cc.send({ t: 'mt.wb.sync' });
  expect((await cc.next('error')).code).toBe('mt_not_in_room');
  expect(cc.msgs.some((m) => m.t === 'mt.stroke' || m.t === 'mt.strokes')).toBe(false);
  cb.send({ t: 'mt.wb.sync' });
  expect((await cb.next('mt.strokes')).strokes).toEqual([stroke(5)]);
  cb.send({ t: 'mt.wb.clear' });
  await ca.next('mt.wb.clear');
  ca.send({ t: 'mt.wb.sync' });
  expect((await ca.next('mt.strokes')).strokes).toEqual([]);

  // hands: up in the room only; down when walking out or closing the house
  cc.send({ t: 'mt.hand', up: true });
  expect((await cc.next('error')).code).toBe('mt_not_in_room');
  ca.send({ t: 'mt.hand', up: true });
  cb.send({ t: 'mt.hand', up: true });
  const two = (await cc.next('mt', (m) => m.meet.hands.length === 2)).meet;
  expect(two.hands[0]?.uid).toBe(a.uid);
  ca.send({ t: 'state', zone: 'under', ...STATE });
  await cc.next('mt', (m) => m.meet.hands.length === 1 && m.meet.hands[0]?.name === 'แพรว');
  cb.ws.close(1000);
  await cc.next('mt', (m) => m.meet.hands.length === 0);
});

it('keeps near chat inside the meeting room even for people standing right outside', async () => {
  const { ca, cb, cc } = await threeInHouse();
  ca.send({ t: 'state', zone: 'meet', ...STATE });
  cb.send({ t: 'state', zone: 'meet', ...STATE });
  await cc.next('state', (m) => m.zone === 'meet');
  await cc.next('state', (m) => m.zone === 'meet');
  // everyone stands on the spawn point, so บอย is within earshot by distance, but not in the room
  ca.send({ t: 'chat', text: 'เรื่องในห้องประชุม', scope: 'near' });
  expect((await cb.next('chat')).msg.text).toBe('เรื่องในห้องประชุม');
  cc.send({ t: 'chat', text: 'ข้างนอก', scope: 'all' });
  await ca.next('chat', (m) => m.msg.text === 'ข้างนอก');
  expect(cc.msgs.some((m) => m.t === 'chat' && m.msg.text === 'เรื่องในห้องประชุม')).toBe(false);
});

it('lets staff set the daily time, keeps the agenda and action items, and erases a member who leaves', async () => {
  const { b, house, ca, cb, cc } = await threeInHouse();
  cb.send({ t: 'mt.config', daily: '09:30', days: [1, 2, 3, 4, 5], turnSecs: 120 });
  expect((await cb.next('error')).code).toBe('mt_not_allowed');
  ca.send({ t: 'mt.config', daily: '09:30', days: [1, 2, 3, 4, 5], turnSecs: 120 });
  expect((await cc.next('mt', (m) => m.meet.settings.daily === '09:30')).meet.settings.turnSecs).toBe(120);

  cb.send({ t: 'mt.add', list: 'agenda', text: 'แผนสปรินต์หน้า', who: '' });
  cb.send({ t: 'mt.add', list: 'todo', text: 'ส่งรายงาน', who: 'บอย' });
  const lists = (await ca.next('mt', (m) => m.meet.todo.length === 1)).meet;
  expect(lists.agenda[0]?.text).toBe('แผนสปรินต์หน้า');
  const todoId = lists.todo[0]!.id;
  cc.send({ t: 'mt.done', id: todoId, done: true });
  await ca.next('mt', (m) => m.meet.todo[0]?.done === true);
  cc.send({ t: 'mt.del', id: todoId });
  expect((await cc.next('error')).code).toBe('mt_not_allowed');
  cb.send({ t: 'mt.update', yesterday: '', today: 'เขียนเทสต์', blockers: '' });
  await ca.next('mt', (m) => m.meet.updates.length === 1);

  // แพรว leaves and erases her data: her update and her entries go too
  const res = await api(`/api/houses/${house.id}/forget-me`, { method: 'POST', body: {}, cookie: b.cookie });
  expect(res.status).toBe(200);
  const after = (await ca.next('mt', (m) => m.meet.updates.length === 0)).meet;
  expect(after.agenda).toEqual([]);
  expect(after.todo).toEqual([]);
  expect(JSON.stringify(after)).not.toContain('แพรว');
});

it('keeps a meeting chat for the people in the room, with history for late joiners and erasure', async () => {
  const { b, house, ca, cb, cc } = await threeInHouse();
  ca.send({ t: 'mt.chat', text: 'จากข้างนอก' });
  expect((await ca.next('error')).code).toBe('mt_not_in_room');
  ca.send({ t: 'mt.chat.sync' });
  expect((await ca.next('error')).code).toBe('mt_not_in_room');

  ca.send({ t: 'state', zone: 'meet', ...STATE });
  cb.send({ t: 'state', zone: 'meet', ...STATE });
  await cc.next('state', (m) => m.zone === 'meet');
  await cc.next('state', (m) => m.zone === 'meet');
  ca.send({ t: 'mt.chat', text: 'ลิงก์เอกสาร https://example.com/doc' });
  expect((await cb.next('mt.chat')).msg).toMatchObject({ name: 'ต้น', text: 'ลิงก์เอกสาร https://example.com/doc' });
  await ca.next('mt.chat'); // the sender gets it too, with its id
  cb.send({ t: 'mt.chat', text: 'รับทราบ' });
  await ca.next('mt.chat', (m) => m.msg.text === 'รับทราบ');
  expect(cc.msgs.some((m) => m.t === 'mt.chat')).toBe(false); // บอย is outside

  // บอย walks in later and reads what was said
  cc.send({ t: 'state', zone: 'meet', ...STATE });
  cc.send({ t: 'mt.chat.sync' });
  expect((await cc.next('mt.chats')).msgs.map((m) => m.text)).toEqual(['ลิงก์เอกสาร https://example.com/doc', 'รับทราบ']);

  // แพรว erases her data: her messages go
  await api(`/api/houses/${house.id}/forget-me`, { method: 'POST', body: {}, cookie: b.cookie });
  await cc.next('purge', (m) => m.uid === b.uid);
  cc.send({ t: 'mt.chat.sync' });
  expect((await cc.next('mt.chats')).msgs.map((m) => m.text)).toEqual(['ลิงก์เอกสาร https://example.com/doc']);
});

it('keeps every meeting chat message, and hands the history over a page at a time', async () => {
  const { a, house, ca } = await threeInHouse();
  ca.send({ t: 'state', zone: 'meet', ...STATE });
  await ca.next('state', (m) => m.zone === 'meet');
  // 260 messages: more than the old 200 and more than one page (100)
  await runInDurableObject(env.SPACE.get(env.SPACE.idFromName(house.id)), (_o: SpaceDO, state) => {
    for (let i = 1; i <= 260; i++)
      state.storage.sql.exec(
        "INSERT INTO meet_chat(uid, name, text, at) VALUES (?, 'ต้น', ?, ?)",
        a.uid,
        `ข้อความ ${i}`,
        1000 + i,
      );
  });
  // a message sent now would have pruned the old ones (every 50th id) under the 200 limit
  ca.send({ t: 'mt.chat', text: 'ล่าสุด' });
  await ca.next('mt.chat');
  const count = await runInDurableObject(
    env.SPACE.get(env.SPACE.idFromName(house.id)),
    (_o: SpaceDO, state) => state.storage.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM meet_chat').one().n,
  );
  expect(count).toBe(261);
  // the newest page, then older ones until the first message
  ca.send({ t: 'mt.chat.sync' });
  const p1 = await ca.next('mt.chats');
  expect(p1.msgs).toHaveLength(100);
  expect(p1.msgs.at(-1)!.text).toBe('ล่าสุด');
  expect(p1.more).toBe(true);
  expect(p1.older).toBeUndefined();
  const texts = [...p1.msgs.map((m) => m.text)];
  let first = p1.msgs[0]!.id;
  let more = true;
  while (more) {
    ca.send({ t: 'mt.chat.sync', before: first });
    const page = await ca.next('mt.chats', (m) => m.older === true && m.msgs.length > 0 && m.msgs.at(-1)!.id < first);
    expect(page.older).toBe(true);
    texts.unshift(...page.msgs.map((m) => m.text));
    first = page.msgs[0]!.id;
    more = !!page.more;
  }
  expect(texts).toHaveLength(261);
  expect(texts[0]).toBe('ข้อความ 1');
  expect(texts.at(-1)).toBe('ล่าสุด');
});

it('starts a standup in the order the starter picked, and ignores people who are not in the room', async () => {
  const { a, b, c, ca, cb, cc } = await threeInHouse();
  ca.send({ t: 'state', zone: 'meet', ...STATE });
  cb.send({ t: 'state', zone: 'meet', ...STATE });
  await cc.next('state', (m) => m.zone === 'meet');
  await cc.next('state', (m) => m.zone === 'meet');
  // บอย (outside) and a stranger are named: they are left out; แพรว goes first
  ca.send({ t: 'mt.start', shuffle: false, secs: 90, first: [c.uid, b.uid, 'nobody'] });
  const started = (await cc.next('mt', (m) => m.meet.standup !== null)).meet.standup!;
  expect(started.order.map((t) => t.uid)).toEqual([b.uid, a.uid]);
});
