import { dayOf, plusDays } from '@tangwong/protocol/task-logic';
import { beforeEach, expect, it } from 'vitest';
import { sameDay } from './helpers';
import { card, code, crew, kit, settle, sql } from './task-helpers';

let today = '';
beforeEach(async () => {
  await sameDay(7 * 3_600_000);
  today = dayOf(Date.now());
}, 15_000);

it('puts cards into the sprint when work begins, takes them out in the backlog, and starts with chosen cards', async () => {
  const { cs } = await crew(1);
  const [a] = cs;
  const { id, lists, snap } = await kit(a, 'สปรินต์', { kit: 'agile' });
  const [backlog, todo, doing] = lists as [number, number, number];
  const planned = snap.sprints![0]!;
  const inside = await card(a, todo, 'อยู่ในรอบ');
  expect(inside.sprint).toBe(planned.id);
  const idea = await card(a, backlog, 'ไอเดีย', { pts: 3 });
  expect(idea.sprint).toBeUndefined();
  a.send({ t: 'tk.card.move', id: inside.id, list: backlog });
  expect(
    (await a.next('tk.card', (m) => m.card.id === inside.id && m.card.list === backlog)).card.sprint,
  ).toBeUndefined();
  a.send({ t: 'tk.card.move', id: inside.id, list: doing });
  expect((await a.next('tk.card', (m) => m.card.list === doing)).card.sprint).toBe(planned.id);

  // planned for next week, started now: it runs from today for as long as it was going to
  a.send({
    t: 'tk.sprint.edit',
    id: planned.id,
    goal: 'เปิดตัวหน้าแรก',
    start: plusDays(today, 7),
    end: plusDays(today, 14),
  });
  await a.next('tk.sprint', (m) => m.sprint.goal === 'เปิดตัวหน้าแรก');
  a.send({ t: 'tk.sprint.start', id: planned.id, cards: [idea.id, 999_999] });
  const moved = (await a.next('tk.card', (m) => m.card.id === idea.id && m.card.list === todo)).card;
  expect(moved).toMatchObject({ sprint: planned.id, pts: 3 });
  expect((await a.next('tk.sprint', (m) => m.sprint.state === 'on')).sprint).toMatchObject({
    start: today,
    end: plusDays(today, 7),
  });

  // one at a time, and not backwards
  a.send({ t: 'tk.sprint.add', board: id });
  const second = (await a.next('tk.sprint', (m) => m.sprint.id !== planned.id)).sprint;
  expect(second).toMatchObject({ name: 'Sprint 2', state: 'plan', start: plusDays(today, 8) });
  a.send({ t: 'tk.sprint.start', id: second.id });
  expect(await code(a)).toBe('tk_bad_target');
  a.send({ t: 'tk.sprint.edit', id: second.id, end: today });
  expect(await code(a)).toBe('tk_bad_target');
  a.send({ t: 'tk.sprint.del', id: planned.id });
  expect(await code(a)).toBe('tk_bad_target');
  // a card may be planned for a later one by hand, never for another board's
  a.send({ t: 'tk.card.edit', id: idea.id, sprint: second.id, pts: 5 });
  expect((await a.next('tk.card', (m) => m.card.pts === 5)).card.sprint).toBe(second.id);
  a.send({ t: 'tk.card.edit', id: idea.id, sprint: 999_999 });
  expect(await code(a)).toBe('tk_bad_target');
});

it('keeps a sprint to a year, so that every page can draw its days', async () => {
  const { cs, house } = await crew(1);
  const [a] = cs;
  const { id, snap } = await kit(a, 'ยาวเกิน', { kit: 'agile' });
  const one = snap.sprints![0]!.id;
  const [first, all] = ['0000-01-01', '9999-12-31'];
  a.send({ t: 'tk.sprint.edit', id: one, start: first, end: all });
  expect(await code(a)).toBe('tk_bad_target');
  a.send({ t: 'tk.sprint.edit', id: one, end: all });
  expect(await code(a)).toBe('tk_bad_target');
  a.send({ t: 'tk.sprint.add', board: id, start: first, end: all });
  expect(await code(a)).toBe('tk_bad_target');
  a.send({ t: 'tk.sprint.edit', id: one, start: today, end: plusDays(today, 365) });
  expect((await a.next('tk.sprint', (m) => m.sprint.id === one)).sprint.end).toBe(plusDays(today, 365));
  // only an end: it begins after the last one, which leaves it no room before that day
  a.send({ t: 'tk.sprint.add', board: id, end: all });
  expect((await a.next('tk.sprint', (m) => m.sprint.id !== one)).sprint).toMatchObject({
    start: plusDays(today, 366),
    end: '',
  });

  // one stored before there was a limit keeps its name editable, and runs for a year at most
  await sql(house, 'UPDATE tk_sprints SET start = ?, fin = ? WHERE id = ?', plusDays(today, 3), all, one);
  a.send({ t: 'tk.sprint.edit', id: one, name: 'รอบเก่า' });
  expect((await a.next('tk.sprint', (m) => m.sprint.name === 'รอบเก่า')).sprint.end).toBe(all);
  a.send({ t: 'tk.sprint.start', id: one });
  expect((await a.next('tk.sprint', (m) => m.sprint.state === 'on')).sprint).toMatchObject({
    start: today,
    end: plusDays(today, 365),
  });
  // after the last day of the calendar the next one has no days yet
  await sql(house, 'UPDATE tk_sprints SET start = ?, fin = ? WHERE id = ?', all, all, one);
  a.send({ t: 'tk.sprint.add', board: id, name: 'หลังสุด' });
  expect((await a.next('tk.sprint', (m) => m.sprint.name === 'หลังสุด')).sprint).toMatchObject({ start: '', end: '' });
});

it('finishes a sprint: its numbers stay, the rest goes to the next one or the backlog, and the done ones to the archive', async () => {
  const { cs, house } = await crew(1);
  const [a] = cs;
  const { id, lists, snap } = await kit(a, 'จบรอบ', { kit: 'agile' });
  const [backlog, todo, , , done] = lists as [number, number, number, number, number];
  const one = snap.sprints![0]!.id;
  a.send({ t: 'tk.sprint.end', id: one, rest: 'next' });
  expect(await code(a)).toBe('tk_bad_target');
  a.send({ t: 'tk.sprint.start', id: one });
  await a.next('tk.sprint', (m) => m.sprint.state === 'on');
  const ready = await card(a, todo, 'เสร็จทัน', { pts: 5 });
  const left = await card(a, todo, 'ค้าง', { pts: 2 });
  a.send({ t: 'tk.card.move', id: ready.id, list: done });
  await a.next('tk.card', (m) => m.card.id === ready.id && m.card.done);
  // archived while the sprint runs: the page is told what it can no longer count for itself
  const early = await card(a, done, 'เก็บก่อน', { pts: 1 });
  a.send({ t: 'tk.card.archive', id: early.id });
  const running = (await a.next('tk.sprint', (m) => !!m.sprint.past)).sprint;
  expect(running.past).toEqual([[1, expect.any(Number)]]);
  a.send({ t: 'tk.card.restore', id: early.id });
  expect((await a.next('tk.sprint', (m) => !m.sprint.past)).sprint.id).toBe(one);
  a.send({ t: 'tk.card.archive', id: early.id });
  await a.next('tk.sprint', (m) => !!m.sprint.past);

  a.send({ t: 'tk.sprint.end', id: one, rest: 'next', archive: true });
  const over = (await a.next('tk.sprint', (m) => m.sprint.state === 'done')).sprint;
  expect(over.stat).toMatchObject({ cards: 3, done: 2, pts: 8, donePts: 6, days: [[today, 2, 1]] });
  const next = (await a.next('tk.sprint', (m) => m.sprint.state === 'plan')).sprint;
  expect(next.name).toBe('Sprint 2');
  await settle(a);
  const rows = await sql<{ title: string; sprint: number; gone: number; list: number }>(
    house,
    "SELECT title, sprint, arch IS NOT NULL AS gone, list FROM tk_cards WHERE tpl = 0 AND title IN ('เสร็จทัน', 'ค้าง') ORDER BY title",
  );
  expect(rows).toEqual([
    { title: 'ค้าง', sprint: next.id, gone: 0, list: todo },
    { title: 'เสร็จทัน', sprint: one, gone: 1, list: done },
  ]);

  // the second one gives its leftovers back to the backlog
  a.send({ t: 'tk.sprint.start', id: next.id });
  await a.next('tk.sprint', (m) => m.sprint.id === next.id && m.sprint.state === 'on');
  a.send({ t: 'tk.sprint.end', id: next.id, rest: 'backlog' });
  const back = (await a.next('tk.card', (m) => m.card.id === left.id && m.card.list === backlog)).card;
  expect(back.sprint).toBeUndefined();
  // dates of a finished one are history; deleting it is an admin's, and its cards forget it
  a.send({ t: 'tk.sprint.edit', id: one, end: plusDays(today, 30) });
  expect(await code(a)).toBe('tk_bad_target');
  a.send({ t: 'tk.sprint.del', id: one });
  await a.next('tk.sprint.gone', (m) => m.id === one);
  expect(await sql(house, 'SELECT id FROM tk_cards WHERE sprint = ?', one)).toEqual([]);
  a.send({ t: 'tk.sprint.del', id: one });
  expect(await code(a)).toBe('tk_not_found');
  expect(id).toBeGreaterThan(0);
});

it('counts what was put away in a sprint only when it was finished', async () => {
  const { cs, house } = await crew(1);
  const [a] = cs;
  const { lists, snap } = await kit(a, 'เก็บคอลัมน์', { kit: 'agile' });
  const [, todo, doing, , done] = lists as [number, number, number, number, number];
  const id = snap.sprints![0]!.id;
  a.send({ t: 'tk.sprint.start', id });
  await a.next('tk.sprint', (m) => m.sprint.state === 'on');
  // a finished card in the archive counts until it is deleted
  const wrong = await card(a, done, 'ลบทิ้ง', { pts: 3 });
  a.send({ t: 'tk.card.archive', id: wrong.id });
  await a.next('tk.sprint', (m) => !!m.sprint.past);
  a.send({ t: 'tk.card.del', id: wrong.id });
  await a.next('tk.sprint', (m) => !m.sprint.past);
  await card(a, todo, 'อยู่ต่อ', { pts: 1 });
  await card(a, doing, 'พับไว้', { pts: 2 });
  await card(a, done, 'เสร็จแล้ว', { pts: 4 });
  const tpl = await card(a, todo, 'แม่แบบ');
  a.send({ t: 'tk.card.edit', id: tpl.id, tpl: true, sprint: id });
  await a.next('tk.card', (m) => m.card.id === tpl.id && m.card.tpl && m.card.sprint === id);
  for (const list of [doing, done]) {
    a.send({ t: 'tk.list.archive', id: list });
    await a.next('tk.gone', (m) => m.kind === 'list' && m.id === list);
  }
  a.send({ t: 'tk.sprint.end', id, rest: 'backlog' });
  await a.next('tk.card', (m) => m.card.id === tpl.id && m.card.sprint === undefined);
  const over = (await a.next('tk.sprint', (m) => m.sprint.state === 'done')).sprint;
  expect(over.stat).toMatchObject({ cards: 2, done: 1, pts: 5, donePts: 4 });
  await settle(a);
  // the open one stays in its column in the archive, and is free for a later sprint
  expect(await sql(house, "SELECT list, sprint FROM tk_cards WHERE title = 'พับไว้'")).toEqual([
    { list: doing, sprint: null },
  ]);
});

it('puts the open cards of a copied column, a copied board and a column from elsewhere into the sprint', async () => {
  const { cs, house } = await crew(1);
  const [a] = cs;
  const { id, lists, snap } = await kit(a, 'ต้นทาง', { kit: 'agile' });
  const [backlog, todo] = lists as [number, number];
  const now = snap.sprints![0]!.id;
  // (a finished card would go to the last column by itself)
  a.send({ t: 'tk.rule.edit', id: snap.rules![0]!.id, off: true });
  await a.next('tk.rule', (m) => m.rule.off === true);
  await card(a, backlog, 'ไอเดีย');
  await card(a, todo, 'ทำต่อ');
  const ticked = await card(a, todo, 'ติ๊กแล้ว');
  a.send({ t: 'tk.card.edit', id: ticked.id, done: true });
  await a.next('tk.card', (m) => m.card.id === ticked.id && m.card.done);
  const inList = (list: number) =>
    sql<{ title: string; sprint: number | null }>(
      house,
      'SELECT title, sprint FROM tk_cards WHERE list = ? ORDER BY pos',
      list,
    );

  a.send({ t: 'tk.list.copy', id: todo, name: 'สำเนา' });
  const copied = (await a.next('tk.list', (m) => m.list.name === 'สำเนา')).list.id;
  await settle(a);
  // (the copy of a finished card is an open one)
  expect(await inList(copied)).toEqual([
    { title: 'ทำต่อ', sprint: now },
    { title: 'ติ๊กแล้ว', sprint: now },
  ]);
  a.send({ t: 'tk.list.copy', id: backlog, name: 'สำเนาคลัง' });
  const later = (await a.next('tk.list', (m) => m.list.name === 'สำเนาคลัง')).list.id;
  await settle(a);
  expect(await inList(later)).toContainEqual({ title: 'ไอเดีย', sprint: null });

  // the copy of a board has a sprint of its own
  a.send({ t: 'tk.board.copy', from: id, name: 'บอร์ดใหม่', cards: true, ref: 'copy' });
  const { board } = await a.next('tk.board.created', (m) => m.ref === 'copy');
  a.send({ t: 'tk.open', board });
  const other = await a.next('tk.board', (m) => m.board.id === board);
  const theirs = other.sprints![0]!.id;
  expect(theirs).not.toBe(now);
  const sprintOf = (title: string) => other.cards.filter((c) => c.title === title).map((c) => c.sprint);
  expect(sprintOf('ไอเดีย')).toEqual([undefined, undefined]);
  expect(sprintOf('ทำต่อ')).toEqual([theirs, theirs]);

  // a whole column sent over there: the card that is finished already is no work of that sprint
  a.send({ t: 'tk.list.send', id: todo, board });
  await settle(a);
  expect(await inList(todo)).toEqual([
    { title: 'ทำต่อ', sprint: theirs },
    { title: 'ติ๊กแล้ว', sprint: null },
  ]);
});

it('turns sprints on for an ordinary board, and keeps finished ones from members who are not admins', async () => {
  const { cs, people, house } = await crew(2);
  const [a, b] = cs;
  const { id } = await kit(a, 'ค่อยเปิดใช้', { members: [people[1]!.uid] });
  b.send({ t: 'tk.open', board: id });
  expect((await b.next('tk.board')).sprints).toBeUndefined();
  a.send({ t: 'tk.board.edit', board: id, agile: true });
  const snap = await b.next('tk.board', (m) => m.board.agile === true);
  expect(snap.sprints).toHaveLength(1);
  b.send({ t: 'tk.sprint.start', id: snap.sprints![0]!.id });
  await b.next('tk.sprint', (m) => m.sprint.state === 'on');
  b.send({ t: 'tk.sprint.end', id: snap.sprints![0]!.id, rest: 'backlog' });
  await b.next('tk.sprint', (m) => m.sprint.state === 'done');
  b.send({ t: 'tk.sprint.del', id: snap.sprints![0]!.id });
  expect(await code(b)).toBe('tk_not_allowed');
  // adding one to a board without sprints turns them on
  a.send({ t: 'tk.board.edit', board: id, agile: false });
  await a.next('tk.board', (m) => !m.board.agile);
  b.send({ t: 'tk.sprint.add', board: id, name: 'รอบพิเศษ', start: today, end: plusDays(today, 4) });
  expect((await b.next('tk.board', (m) => m.board.agile === true)).sprints!.at(-1)).toMatchObject({ name: 'รอบพิเศษ' });
  b.send({ t: 'tk.sprint.add', board: id, start: today, end: plusDays(today, -4) });
  expect(await code(b)).toBe('tk_bad_target');
  await sql(
    house,
    `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 100)
     INSERT INTO tk_sprints(board, name, at) SELECT ?, 'x', 1 FROM n`,
    id,
  );
  b.send({ t: 'tk.sprint.add', board: id });
  expect(await code(b)).toBe('tk_limit');
});
