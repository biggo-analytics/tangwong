import type { TkRule } from '@tangwong/protocol';
import { dayOf, dueAt, plusDays } from '@tangwong/protocol/task-logic';
import { expect, it } from 'vitest';
import { nextTime } from '../src/task-rules';
import { waitFor } from './helpers';
import { type Client, card, code, crew, kit, scan, settle, sql, wake } from './task-helpers';

const today = dayOf(Date.now());

async function rule(c: Client, board: number, name: string, trig: TkRule['trig'], acts: TkRule['acts']) {
  c.send({ t: 'tk.rule.add', board, name, trig, acts });
  return (await c.next('tk.rule', (m) => m.rule.name === name)).rule;
}

it('runs what a change sets off, in its own name, once, and never one rule after another', async () => {
  const { cs, people, house } = await crew(2);
  const [a, b] = cs;
  const [ann, bee] = people;
  const { id, lists, snap } = await kit(a, 'กฎ', { kit: 'kanban', members: [bee!.uid] });
  const [todo, doing, review, done] = lists as [number, number, number, number];
  const [urgent, major] = snap.labels.map((l) => l.id) as [number, number];
  a.send({ t: 'tk.rule.edit', id: snap.rules![0]!.id, off: true });
  await a.next('tk.rule', (m) => m.rule.off === true);
  await rule(a, id, 'เข้ากำลังทำ', { on: 'move', list: doing }, [
    { do: 'who', uid: 'me', on: true },
    { do: 'who', uid: bee!.uid, on: true },
    { do: 'due', days: 3 },
    { do: 'check', title: 'ก่อนส่ง', items: ['ลองเอง', 'ให้เพื่อนดู'] },
    { do: 'label', label: urgent, on: true },
    { do: 'comment', text: 'เริ่มแล้ว' },
  ]);
  // this one waits for the label the rule above puts on: rules do not set off rules
  await rule(a, id, 'ด่วนแล้วเก็บ', { on: 'label', label: urgent }, [{ do: 'archive' }]);
  const k = await card(a, todo, 'งานแรก');
  a.send({ t: 'tk.card.move', id: k.id, list: doing });
  const after = (await a.next('tk.card', (m) => m.card.id === k.id && m.card.list === doing)).card;
  expect(after).toMatchObject({ due: plusDays(today, 3), lbs: [urgent], ck: [0, 2], com: 1 });
  expect([...after.who].sort()).toEqual([ann.uid, bee!.uid].sort());
  // the one who moved it is not told of their own doing; the other one is, by the rule
  const told = await b.next('tk.notices', (m) => (m.fresh?.length ?? 0) > 0);
  expect(told.fresh![0]).toMatchObject({ kind: 'assign', card: k.id, actor: 'sys:rule' });
  await settle(a);
  expect(await sql(house, 'SELECT id FROM tk_notice WHERE uid = ?', ann.uid)).toEqual([]);
  const log = await sql<{ uid: string; kind: string }>(
    house,
    'SELECT uid, kind FROM tk_log WHERE card = ? ORDER BY id',
    k.id,
  );
  expect(log.filter((l) => l.uid === 'sys:rule').map((l) => l.kind)).toContain('comment.add');
  expect(log.find((l) => l.kind === 'rule.run')?.uid).toBe(ann.uid);
  // a person puts the label on another card: that does run it
  const k2 = await card(a, todo, 'งานสอง');
  a.send({ t: 'tk.card.edit', id: k2.id, lbs: [urgent, major] });
  await a.next('tk.gone', (m) => m.kind === 'card' && m.id === k2.id);

  // the last tick of a checklist, a finished card, an opened one, a new one and a new face
  await rule(a, id, 'ครบแล้วส่งตรวจ', { on: 'checks' }, [{ do: 'move', list: review }]);
  await rule(a, id, 'เสร็จแล้วปลดคน', { on: 'done' }, [
    { do: 'who', uid: bee!.uid, on: false },
    { do: 'due', days: null },
  ]);
  await rule(a, id, 'เปิดใหม่', { on: 'undone' }, [{ do: 'move', list: todo, top: true }]);
  await rule(a, id, 'ใบใหม่', { on: 'add', list: review }, [{ do: 'done', on: true }]);
  await rule(a, id, 'มีคนรับ', { on: 'who' }, [{ do: 'label', label: major, on: true }]);
  const items = await sql<{ id: number }>(house, 'SELECT id FROM tk_items WHERE card = ? ORDER BY pos', k.id);
  for (const i of items) a.send({ t: 'tk.item.edit', id: i.id, done: true });
  expect((await a.next('tk.card', (m) => m.card.ck[0] === 2)).card.list).toBe(review);
  a.send({ t: 'tk.card.edit', id: k.id, done: true });
  expect((await a.next('tk.card', (m) => m.card.id === k.id && m.card.done)).card).toMatchObject({
    who: [ann.uid],
    due: '',
  });
  a.send({ t: 'tk.card.edit', id: k.id, done: false });
  await a.next('tk.card', (m) => m.card.id === k.id && !m.card.done && m.card.list === todo);
  expect((await card(a, review, 'ใบใหม่ในรอตรวจ')).done).toBe(true);
  const k3 = await card(a, done, 'ใบที่สาม');
  a.send({ t: 'tk.card.edit', id: k3.id, who: [bee!.uid] });
  expect((await a.next('tk.card', (m) => m.card.id === k3.id && m.card.who.length === 1)).card.lbs).toEqual([major]);
});

it('presses buttons on a card and on the board, and lets only admins change rules', async () => {
  const { cs, people } = await crew(2);
  const [a, b] = cs;
  const bee = people[1]!.uid;
  const { id, lists } = await kit(a, 'ปุ่ม', { kit: 'agile', members: [bee] });
  const [backlog, , doing, , done] = lists as [number, number, number, number, number];
  b.send({ t: 'tk.open', board: id });
  const mine = (await b.next('tk.board')).rules!;
  const take = mine.find((r) => r.name === 'รับงานนี้')!;
  const k = await card(b, backlog, 'ขอทำเอง');
  b.send({ t: 'tk.rule.run', id: take.id, card: k.id });
  expect((await b.next('tk.card', (m) => m.card.list === doing)).card.who).toEqual([bee]);
  // not without a card, not by a member who would change it, not when it is off
  b.send({ t: 'tk.rule.run', id: take.id });
  expect(await code(b)).toBe('tk_bad_target');
  b.send({ t: 'tk.rule.edit', id: take.id, name: 'ของฉัน' });
  expect(await code(b)).toBe('tk_not_allowed');
  b.send({ t: 'tk.rule.add', board: id, name: 'x', trig: { on: 'button' }, acts: [{ do: 'archive' }] });
  expect(await code(b)).toBe('tk_not_allowed');

  const sweep = await rule(a, id, 'เก็บของที่เสร็จ', { on: 'board' }, [
    { do: 'clear', list: done },
    { do: 'add', list: backlog, title: 'ทบทวนรอบนี้' },
    { do: 'sort', list: backlog, by: 'title' },
  ]);
  const fin = await card(b, done, 'เสร็จ');
  b.send({ t: 'tk.rule.run', id: sweep.id });
  await b.next('tk.gone', (m) => m.kind === 'card' && m.id === fin.id);
  expect((await b.next('tk.card', (m) => m.card.title === 'ทบทวนรอบนี้')).card.list).toBe(backlog);
  // a board button has no card to work on
  for (const acts of [[{ do: 'archive' }], [{ do: 'clear', list: done, to: done }], [{ do: 'clear', list: 999_999 }]]) {
    a.send({ t: 'tk.rule.add', board: id, name: 'ผิด', trig: { on: 'board' }, acts });
    expect(await code(a)).toBe('tk_bad_target');
  }
  for (const m of [
    { trig: { on: 'label', label: 999_999 }, acts: [{ do: 'archive' }] },
    { trig: { on: 'add', list: 999_999 }, acts: [{ do: 'archive' }] },
    { trig: { on: 'done' }, acts: [{ do: 'who', uid: 'nobody', on: true }] },
    { trig: { on: 'done' }, acts: [{ do: 'label', label: 999_999, on: true }] },
  ]) {
    a.send({ t: 'tk.rule.add', board: id, name: 'ผิด', ...m });
    expect(await code(a)).toBe('tk_bad_target');
  }
  a.send({ t: 'tk.rule.edit', id: sweep.id, name: 'พัก', off: true });
  await b.next('tk.rule', (m) => m.rule.name === 'พัก' && m.rule.off === true);
  b.send({ t: 'tk.rule.run', id: sweep.id });
  expect(await code(b)).toBe('tk_bad_target');
  a.send({ t: 'tk.rule.del', id: sweep.id });
  await b.next('tk.rule.gone', (m) => m.id === sweep.id);
  a.send({ t: 'tk.rule.del', id: sweep.id });
  expect(await code(a)).toBe('tk_not_found');
});

it('stops quietly at what is no longer there, and forgets a person who left', async () => {
  const { cs, people, house } = await crew(2);
  const [a, b] = cs;
  const bee = people[1]!.uid;
  const { id, lists } = await kit(a, 'ของหาย', { kit: 'kanban', members: [bee] });
  const [todo, doing] = lists as [number, number];
  const gives = await rule(a, id, 'ให้แพรว', { on: 'button' }, [{ do: 'who', uid: bee, on: true }]);
  const both = await rule(a, id, 'ให้แพรวแล้วย้าย', { on: 'button' }, [
    { do: 'who', uid: bee, on: true },
    { do: 'move', list: doing },
    { do: 'comment', text: 'ยังทำต่อได้' },
  ]);
  const theirs = await card(a, todo, 'ของแพรว', { who: [bee] });
  b.send({ t: 'tk.card.vote', id: theirs.id, on: true });
  await a.next('tk.card', (m) => m.card.votes === 1);
  b.send({ t: 'tk.board.leave', board: id });
  await a.next('tk.members', (m) => m.members.length === 1);
  // a board that is open hears what went with them
  expect((await a.next('tk.card', (m) => m.card.id === theirs.id && !m.card.who.length)).card.votes).toBeUndefined();
  await a.next('tk.rule.gone', (m) => m.id === gives.id);
  await a.next('tk.rule', (m) => m.rule.id === both.id && m.rule.acts.length === 2);
  a.send({ t: 'tk.open', board: id });
  const left = (await a.next('tk.board')).rules!;
  expect(left.map((r) => r.id)).not.toContain(gives.id);
  expect(left.find((r) => r.id === both.id)!.acts).toHaveLength(2);
  a.send({ t: 'tk.list.archive', id: doing });
  await a.next('tk.gone', (m) => m.kind === 'list');
  const k = await card(a, todo, 'อยู่ที่เดิม');
  a.send({ t: 'tk.rule.run', id: both.id, card: k.id });
  expect((await a.next('tk.card', (m) => m.card.com === 1)).card.list).toBe(todo);
  // a copied board gets the rules that still make sense, for its own columns, and one that was off stays off
  const nightly = await rule(a, id, 'ล้างทุกคืน', { on: 'time', time: '00:00' }, [{ do: 'clear', list: todo }]);
  a.send({ t: 'tk.rule.edit', id: nightly.id, off: true });
  await a.next('tk.rule', (m) => m.rule.off === true);
  a.send({ t: 'tk.board.copy', from: id, name: 'สำเนา', ref: 'c' });
  const copy = (await a.next('tk.board.created', (m) => m.ref === 'c')).board;
  a.send({ t: 'tk.open', board: copy });
  const there = await a.next('tk.board', (m) => m.board.id === copy);
  expect(there.rules!.map((r) => [r.name, !!r.off])).toEqual([
    ['ติ๊กเสร็จแล้วย้ายไปคอลัมน์สุดท้าย', false],
    ['ล้างทุกคืน', true],
  ]);
  expect(there.lists.map((l) => l.id)).toContain((there.rules![0]!.acts[0] as { list: number }).list);
  await sql(
    house,
    `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 40)
     INSERT INTO tk_rules(board, name, trig, acts, at) SELECT ?, 'x', '{"on":"button"}', '[]', 1 FROM n`,
    id,
  );
  a.send({ t: 'tk.rule.add', board: id, name: 'เกิน', trig: { on: 'button' }, acts: [{ do: 'archive' }] });
  expect(await code(a)).toBe('tk_limit');
});

it('runs rules by the clock: once for each due date, and a schedule once however late', async () => {
  const { cs, house } = await crew(1);
  const [a] = cs;
  const { id, lists } = await kit(a, 'นาฬิกา', { kit: 'kanban' });
  const [todo, doing] = lists as [number, number];
  const old = await card(a, todo, 'เลยมาก่อนมีกฎ', { due: '2020-01-01' });
  await rule(a, id, 'ใกล้กำหนด', { on: 'due', mins: 60 }, [{ do: 'move', list: doing }]);
  const far = await card(a, todo, 'อีกนาน', { due: '2090-01-01', dueTime: '12:00' });
  a.send({ t: 'tk.card.edit', id: far.id, rem: 'ไม่เตือน' });
  await a.next('tk.card', (m) => m.card.rem === 'ไม่เตือน');
  a.send({ t: 'tk.card.edit', id: old.id, rem: 'ไม่เตือน' });
  await a.next('tk.card', (m) => m.card.id === old.id && !!m.card.rem);
  expect(await wake(house)).toBe(Date.parse('2090-01-01T11:00:00+07:00'));
  // the time comes (the rule is as old as the card in this story)
  await sql(house, 'UPDATE tk_rules SET at = 0');
  await scan(house);
  await scan(house);
  await a.next('tk.card', (m) => m.card.id === old.id && m.card.list === doing);
  const runs = () => sql(house, "SELECT id FROM tk_log WHERE kind = 'rule.run'");
  expect(await runs()).toHaveLength(1);

  const weekly = await rule(a, id, 'ทุกเช้า', { on: 'time', time: '08:00' }, [
    { do: 'add', list: todo, title: 'เช็กระบบ' },
  ]);
  const next = async () =>
    (await sql<{ next: number }>(house, 'SELECT next FROM tk_rules WHERE id = ?', weekly.id))[0]!.next;
  expect(await next()).toBe(nextTime({ on: 'time', time: '08:00' }, Date.now()));
  await sql(house, 'UPDATE tk_rules SET next = 5 WHERE id = ?', weekly.id);
  await scan(house);
  await scan(house);
  await a.next('tk.card', (m) => m.card.title === 'เช็กระบบ');
  expect(await sql(house, "SELECT id FROM tk_cards WHERE title = 'เช็กระบบ'")).toHaveLength(1);
  expect(await next()).toBeGreaterThan(Date.now());
  // a closed board sleeps, and does not make up for it when it is opened again
  a.send({ t: 'tk.board.close', board: id, on: true });
  await a.next('tk.board', (m) => !!m.board.closed);
  await sql(house, 'UPDATE tk_rules SET next = 5 WHERE id = ?', weekly.id);
  await scan(house);
  expect(await wake(house)).toBe(0);
  a.send({ t: 'tk.board.close', board: id, on: false });
  await a.next('tk.board', (m) => !m.board.closed);
  expect(await next()).toBeGreaterThan(Date.now());
  // switched on again after a pause: from now on too
  a.send({ t: 'tk.rule.edit', id: weekly.id, off: true });
  await a.next('tk.rule', (m) => m.rule.off === true);
  await sql(house, 'UPDATE tk_rules SET next = 5 WHERE id = ?', weekly.id);
  a.send({ t: 'tk.rule.edit', id: weekly.id, off: false });
  await a.next('tk.rule', (m) => !m.rule.off);
  expect(await next()).toBeGreaterThan(Date.now());
});

it('takes back a clock rule that fails and goes on, and tells the screens once for all its cards', async () => {
  const { cs, people, house } = await crew(2);
  const [a, b] = cs;
  const bee = people[1]!.uid;
  const { id, lists } = await kit(a, 'พังแล้วไปต่อ', { kit: 'kanban', members: [bee] });
  const [todo, doing] = lists as [number, number];
  const late = [];
  for (const title of ['ก', 'ข', 'ค']) late.push(await card(a, todo, title, { due: '2020-01-01', who: [bee] }));
  // stored by hand: a number of days nobody can send
  await sql(
    house,
    `INSERT INTO tk_rules(board, name, trig, acts, at) VALUES (?, 'พัง', '{"on":"due","mins":0}', ?, 0)`,
    id,
    JSON.stringify([
      { do: 'comment', text: 'ไม่ควรเห็น' },
      { do: 'due', days: 1e9 },
    ]),
  );
  await rule(a, id, 'เลยแล้วเริ่มทำ', { on: 'due', mins: 0 }, [{ do: 'move', list: doing }]);
  await settle(b);
  // the alarm of the house may have sent the reminders already: from the start
  for (const t of ['tk_notice', 'tk_sent']) await sql(house, `DELETE FROM ${t}`);
  b.msgs.length = 0;
  await sql(house, 'UPDATE tk_rules SET at = 0');
  await scan(house);
  for (const k of late) await a.next('tk.card', (m) => m.card.id === k.id && m.card.list === doing);
  await settle(b);
  expect(await sql(house, 'SELECT id FROM tk_comments')).toEqual([]);
  // the one that failed is not tried again, and the reminders of the house still went out
  await scan(house);
  expect(await sql(house, "SELECT id FROM tk_log WHERE kind = 'rule.run'")).toHaveLength(3);
  expect(await sql(house, "SELECT id FROM tk_notice WHERE uid = ? AND kind = 'due'", bee)).toHaveLength(3);
  expect(b.msgs.filter((m) => m.t === 'tk.boards').length).toBeLessThan(3);
});

it('sorts a column by a rule only when it is out of order', async () => {
  const { cs, house } = await crew(1);
  const [a] = cs;
  const { id, lists } = await kit(a, 'เรียงเอง', { kit: 'kanban' });
  const list = lists[0]!;
  for (const title of ['ก', 'ค']) await card(a, list, title);
  await rule(a, id, 'เรียงตามชื่อ', { on: 'add' }, [{ do: 'sort', list, by: 'title' }]);
  const order = () =>
    sql<{ title: string; pos: string }>(house, 'SELECT title, pos FROM tk_cards WHERE list = ? ORDER BY pos', list);
  await card(a, list, 'ข');
  await settle(a);
  expect((await order()).map((r) => r.title)).toEqual(['ก', 'ข', 'ค']);
  // the last one is where it belongs: the keys of the others stay as they are
  await sql(house, "UPDATE tk_cards SET pos = CASE title WHEN 'ก' THEN 'A' WHEN 'ข' THEN 'B' ELSE 'C' END");
  await card(a, list, 'ง');
  await settle(a);
  expect((await order()).slice(0, 3).map((r) => r.pos)).toEqual(['A', 'B', 'C']);
});

it('runs for every card of a big column, and says how many cards one change did not get to', async () => {
  const { cs, house } = await crew(1);
  const [a] = cs;
  const { id, lists, snap } = await kit(a, 'คอลัมน์ใหญ่', { kit: 'kanban' });
  const [todo, doing, review] = lists as [number, number, number];
  const label = snap.labels[0]!.id;
  const N = 1500;
  await sql(
    house,
    `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ${N})
     INSERT INTO tk_cards(board, list, title, descr, pos, by, created, active)
     SELECT ?, ?, 'งาน ' || i, '', printf('%05d5', i), '', 1, 1 FROM n`,
    id,
    todo,
  );
  const count = async (from: string) => (await sql<{ n: number }>(house, `SELECT COUNT(*) AS n FROM ${from}`))[0]!.n;
  await rule(a, id, 'ป้าย', { on: 'move', list: doing }, [{ do: 'label', label, on: true }]);
  // thousands of actions in one change: a busy machine needs longer for them than the 3 seconds other answers get
  const LONG = 15_000;
  a.send({ t: 'tk.list.clear', id: todo, to: doing });
  await waitFor(async () => (await count('tk_card_labels')) === N || undefined, LONG);
  await settle(a);
  expect(a.msgs.some((m) => m.t === 'tk.rule.left')).toBe(false);

  // 9,000 actions are more than one change may set off: the first 1,333 cards get all six of theirs
  await rule(a, id, 'หกอย่าง', { on: 'move', list: review }, [
    { do: 'label', label, on: false },
    { do: 'due', days: 1 },
    { do: 'due', days: 2 },
    { do: 'due', days: 3 },
    { do: 'due', days: 4 },
    { do: 'due', days: 5 },
  ]);
  a.send({ t: 'tk.list.clear', id: doing, to: review });
  const left = await waitFor(() => a.msgs.find((m) => m.t === 'tk.rule.left'), LONG);
  expect(left).toMatchObject({ board: id, cards: N - 1333 });
  expect(await count(`tk_cards WHERE list = ${review}`)).toBe(N);
  expect(await count(`tk_cards WHERE due = '${plusDays(today, 5)}'`)).toBe(1333);
  expect(await count('tk_card_labels')).toBe(N - 1333);
});

it('finds the next time of a schedule in Bangkok (pure)', () => {
  // 2030-01-31 is a Thursday
  const now = Date.parse('2030-01-31T09:00:00+07:00');
  const at = (over: object) => nextTime({ on: 'time', time: '08:00', ...over }, now);
  expect(at({})).toBe(dueAt('2030-02-01', '08:00'));
  expect(at({ time: '10:00' })).toBe(dueAt('2030-01-31', '10:00'));
  expect(at({ wd: [1] })).toBe(dueAt('2030-02-04', '08:00'));
  expect(at({ wd: [4] })).toBe(dueAt('2030-02-07', '08:00'));
  expect(at({ md: 31 })).toBe(dueAt('2030-02-28', '08:00'));
  expect(at({ md: 1 })).toBe(dueAt('2030-02-01', '08:00'));
  expect(nextTime({ on: 'done' }, now)).toBeNull();
});
