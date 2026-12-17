import type { SpaceServerMsg } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import { api, connect, inviteAndJoin, newHouse, signup } from './helpers';

async function setup() {
  const first = await signup('ต้น');
  const second = await signup('แพรว');
  const id = (await newHouse(first.cookie)).id;
  await inviteAndJoin(first.cookie, second.cookie, id);
  const path = `/api/houses/${id}/ws`;
  const a = await connect<SpaceServerMsg>(path, first.cookie);
  const b = await connect<SpaceServerMsg>(path, second.cookie);
  await a.next('welcome');
  await b.next('welcome');
  return { a, b, id, path, first, second };
}
const room = {
  t: 'state',
  zone: 'meet',
  status: 'free',
  mic: false,
  cam: false,
  share: false,
  sit: true,
  lock: false,
  call: false,
};

it('shows questions only to sockets in the unlocked seminar, and invalidates their view on exit', async () => {
  const { a, b, first, second, id, path } = await setup();
  const third = await signup('จอย');
  await inviteAndJoin(first.cookie, third.cookie, id);
  const c = await connect<SpaceServerMsg>(path, third.cookie);
  await c.next('welcome');
  const present = { t: 'office', action: { kind: 'present', title: 'หัวข้อ' } };
  a.send(present);
  expect((await a.next('activity.error')).message).toContain('เข้าห้อง');
  a.send(room);
  b.send(room);
  b.send(present);
  expect((await b.next('activity.error')).message).toContain('ผู้จอง');
  a.send(present);
  const stage = (await b.next('office.view')).view.stages[0]!;
  expect(stage.uid).toBe(first.uid);
  await c.next('office.view');
  const ask = { t: 'office', action: { kind: 'ask', id: stage.id, text: 'คำถามจากในห้อง' } };
  c.send(ask);
  expect((await c.next('activity.error')).message).toContain('เข้าห้อง');
  b.send(ask);
  const q = (await a.next('office.view', (m) => m.view.stages[0]?.questions.length === 1)).view.stages[0]!
    .questions[0]!;
  expect(q).toMatchObject({ uid: second.uid, text: ask.action.text });
  expect((await c.next('office.view')).view.stages[0]?.questions).toEqual([]);
  const answer = { t: 'office', action: { kind: 'answer', id: stage.id, question: q.id, text: 'คำตอบของผู้บรรยาย' } };
  b.send(answer);
  expect((await b.next('activity.error')).message).toContain('สิทธิ์');
  a.send(answer);
  await b.next('office.view', (m) => m.view.stages[0]?.questions[0]?.answer === answer.action.text);
  expect((await c.next('office.view')).view.stages[0]?.questions).toEqual([]);
  c.send(room);
  expect((await c.next('office.view')).view.stages[0]?.questions[0]?.answer).toBe(answer.action.text);
  c.send({ ...room, zone: 'yard' });
  expect((await c.next('office.view')).view.stages[0]?.questions).toEqual([]);
  a.send({ t: 'office', action: { kind: 'end', id: stage.id } });
  expect((await b.next('office.view', (m) => !m.view.stages.length)).view.stages).toEqual([]);
  for (const client of [a, b, c]) client.ws.close();
});

it('rejects double bookings and resolves an assignment from active membership before erasure', async () => {
  const { a, b, id, path, first, second } = await setup();
  const start = Date.now() + 1800000;
  const book = { t: 'office', action: { kind: 'book', zone: 'meet', title: 'คุยแผนงาน', start, end: start + 1800000 } };
  a.send(book);
  const booking = (await b.next('office.view')).view.bookings[0]!;
  expect(booking.uid).toBe(first.uid);
  b.send(book);
  expect((await b.next('activity.error')).message).toContain('มีคนจอง');
  b.send({ t: 'office', action: { kind: 'cancel', id: booking.id } });
  expect((await b.next('activity.error')).message).toContain('สิทธิ์');
  b.send({ t: 'office', action: { kind: 'attend', id: booking.id, on: true } });
  await a.next('office.view', (m) => m.view.bookings[0]?.attendees.length === 2);
  const add = { t: 'mt.add', list: 'todo', text: 'เตรียมสไลด์', who: 'ชื่ออื่น' };
  a.send({ ...add, assignee: 'missing' });
  expect((await a.next('error')).code).toBe('mt_not_allowed');
  a.send({ ...add, assignee: second.uid });
  const task = (await b.next('mt')).meet.todo[0]!;
  expect(task).toMatchObject({ who: 'แพรว', assignee: second.uid, uid: first.uid });
  b.send({ t: 'office', action: { kind: 'help', text: 'ช่วยดูสไลด์' } });
  await a.next('office.view', (m) => m.view.help[0]?.uid === second.uid);
  const res = await api(`/api/houses/${id}/forget-me`, { body: {}, cookie: second.cookie });
  expect(res.ok).toBe(true);
  const again = await connect<SpaceServerMsg>(path, first.cookie);
  const fresh = await again.next('welcome');
  expect(fresh.office?.bookings[0]?.attendees).toEqual([first.uid]);
  expect(fresh.office?.help).toEqual([]);
  expect(fresh.meet.todo[0]).not.toHaveProperty('assignee');
  expect(fresh.meet.todo[0]?.who).toBe('');
  a.ws.close();
  again.ws.close();
});

it('deleting a room ends its stage and reservations, undo cannot restore an erased assignee', async () => {
  const { a, b, id, first, second } = await setup();
  a.send({ t: 'land.add', x: 59, y: 0, w: 32, h: 32 });
  await a.next('layout', (m) => m.did === 'land');
  a.send({ t: 'room.prefab', prefab: 'meeting', x: 61, y: 2 });
  const built = await a.next('layout', (m) => m.did === 'prefab');
  const zone = `rm${built.room}`;
  const start = Date.now() + 3600000;
  a.send({ t: 'office', action: { kind: 'book', zone, title: 'ทดสอบกู้ห้อง', start, end: start + 3600000 } });
  await a.next('office.view', (m) => m.view.bookings.length === 1);
  a.send({ ...room, zone });
  a.send({ t: 'office', action: { kind: 'present', title: 'สัมมนา' } });
  await a.next('office.view', (m) => m.view.stages.length === 1);
  a.send({ t: 'mt.add', room: zone, list: 'todo', text: 'เตรียมสไลด์', who: '', assignee: second.uid });
  await a.next('mt.room', (m) => m.zone === zone && m.meet.todo[0]?.assignee === second.uid);
  a.send({ ...room, zone: 'yard', sit: false });
  await a.next('office.view', (m) => m.view.stages.length === 1);
  a.send({ t: 'room.del', id: built.room });
  await a.next('layout', (m) => m.did === 'room.del');
  expect((await a.next('office.view')).view).toMatchObject({ bookings: [], stages: [] });
  expect((await api(`/api/houses/${id}/forget-me`, { cookie: second.cookie, body: {} })).ok).toBe(true);
  a.send({ t: 'room.undo', id: built.room });
  await a.next('layout', (m) => m.did === 'room.undo');
  const restored = await a.next('mt.room', (m) => m.zone === zone && m.meet.todo.length === 1);
  expect(restored.meet.todo[0]?.uid).toBe(first.uid);
  expect(restored.meet.todo[0]?.assignee).toBeUndefined();
  expect(restored.meet.todo[0]?.who).toBe('');
  a.ws.close();
  b.ws.close();
});
