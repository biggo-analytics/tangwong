import { TK_KITS, TK_MAX_BOARDS_PER_PERSON } from '@tangwong/protocol';
import { dayOf, plusDays, TK_KIT_INFO } from '@tangwong/protocol/task-logic';
import { expect, it } from 'vitest';
import { card, code, crew, kit, scan, settle, sleep, sql, wake } from './task-helpers';

it('makes every ready-made board with the columns the picker shows, and rules that name what is there', async () => {
  const { cs, house } = await crew(1);
  const [a] = cs;
  for (const k of TK_KITS) {
    const b = await kit(a, `บอร์ด ${k}`, { kit: k });
    expect(b.snap.lists.map((l) => l.name)).toEqual(TK_KIT_INFO[k].lists);
    expect(b.snap.board).toMatchObject({ color: TK_KIT_INFO[k].color, role: 'admin' });
    for (const r of b.snap.rules ?? [])
      for (const act of r.acts) if ('list' in act) expect(b.lists).toContain(act.list);
    const labels = b.snap.labels.map((l) => l.id);
    for (const c of [...b.snap.cards, ...b.snap.templates]) for (const l of c.lbs) expect(labels).toContain(l);
    await sleep(120);
  }
  // the first one is the sprint board: a planned sprint, points, templates and one card that says how to begin
  const [first] = await sql<{ id: number }>(house, 'SELECT id FROM tk_boards ORDER BY id LIMIT 1');
  a.send({ t: 'tk.open', board: first!.id });
  const agile = await a.next('tk.board', (m) => m.board.id === first!.id);
  expect(agile.board).toMatchObject({ agile: true, cards: 1 });
  expect(agile.lists.map((l) => l.stage)).toEqual(['backlog', 'todo', 'doing', 'review', 'done']);
  expect(agile.lists[2]).toMatchObject({ lim: 5 });
  const today = dayOf(Date.now());
  expect(agile.sprints).toEqual([
    expect.objectContaining({ name: 'Sprint 1', state: 'plan', start: today, end: plusDays(today, 13) }),
  ]);
  expect(agile.templates.map((c) => c.title)).toEqual([
    'User story',
    'แจ้งบั๊ก',
    'Spike: หาคำตอบ',
    'Sprint retrospective',
  ]);
  expect(agile.cards[0]!.ck).toEqual([0, 5]);
  expect(agile.fields[0]).toMatchObject({ name: 'ความสำคัญ', front: true });
});

it('finishes a card that enters a done column, opens it again when it leaves, and moves one that was ticked', async () => {
  const { cs, house } = await crew(1);
  const [a] = cs;
  const { lists } = await kit(a);
  const [todo, doing, , done] = lists as [number, number, number, number];
  const k = await card(a, todo, 'ทำรายงาน');
  a.send({ t: 'tk.card.move', id: k.id, list: done });
  const there = (await a.next('tk.card', (m) => m.card.list === done)).card;
  expect(there.done).toBe(true);
  expect(there.doneAt).toBeGreaterThan(Date.now() - 60_000);
  a.send({ t: 'tk.card.move', id: k.id, list: doing });
  const back = (await a.next('tk.card', (m) => m.card.list === doing)).card;
  expect(back).toMatchObject({ done: false });
  expect(back.doneAt).toBeUndefined();
  // the board's own rule: ticked done, it goes to the top of the last column
  await card(a, done, 'เสร็จไปก่อน');
  a.send({ t: 'tk.card.edit', id: k.id, done: true });
  expect((await a.next('tk.card', (m) => m.card.id === k.id && m.card.done)).card.list).toBe(done);
  const order = await sql<{ id: number }>(house, 'SELECT id FROM tk_cards WHERE list = ? ORDER BY pos', done);
  expect(order[0]!.id).toBe(k.id);
  // a column that becomes the one for finished work finishes what is in it
  const other = await card(a, doing, 'ค้างอยู่');
  a.send({ t: 'tk.list.edit', id: doing, stage: 'done' });
  expect((await a.next('tk.card', (m) => m.card.id === other.id && m.card.done)).card.list).toBe(doing);
  // copying it copies its colour, limit and purpose
  a.send({ t: 'tk.list.edit', id: doing, color: '#2c9d6a', lim: 3 });
  await a.next('tk.list', (m) => m.list.lim === 3);
  a.send({ t: 'tk.list.copy', id: doing });
  expect((await a.next('tk.list', (m) => m.list.name.endsWith('(สำเนา)'))).list).toMatchObject({
    color: '#2c9d6a',
    lim: 3,
    stage: 'done',
  });
});

it('makes one card for each pasted line, in order, or none at all', async () => {
  const { cs, house, people } = await crew(1);
  const [a] = cs;
  const { lists, snap } = await kit(a);
  const list = lists[0]!;
  const last = await card(a, list, 'ท้ายแถว');
  const more = ['สอง', 'สาม'];
  const lbs = [snap.labels[0]!.id];
  a.send({ t: 'tk.card.add', list, title: 'หนึ่ง', more, after: null, who: [people[0].uid], lbs, pts: 2 });
  const third = (await a.next('tk.card', (m) => m.card.title === 'สาม')).card;
  expect(third).toMatchObject({ who: [people[0].uid], lbs, pts: 2 });
  const titles = await sql<{ title: string }>(house, 'SELECT title FROM tk_cards WHERE list = ? ORDER BY pos', list);
  expect(titles.map((r) => r.title)).toEqual(['หนึ่ง', 'สอง', 'สาม', last.title]);
  a.send({ t: 'tk.card.add', list, title: 'ก', more, lbs: [999_999] });
  expect(await code(a)).toBe('tk_bad_target');
  a.send({ t: 'tk.card.add', list, title: 'ก', more, from: last.id });
  expect(await code(a)).toBe('tk_bad_target');
  expect(await sql(house, "SELECT id FROM tk_cards WHERE title = 'ก'")).toEqual([]);
});

it('makes the next card of a repeating one, once, with its people and its checklist open again', async () => {
  const { cs, people, house } = await crew(1);
  const [a] = cs;
  const { lists } = await kit(a);
  const today = dayOf(Date.now());
  const k = await card(a, lists[1]!, 'รดน้ำต้นไม้', { who: [people[0].uid], due: today, dueTime: '09:00' });
  a.send({ t: 'tk.check.add', card: k.id, title: 'ขั้นตอน' });
  await a.next('tk.card', (m) => m.card.id === k.id);
  const [chk] = await sql<{ id: number }>(house, 'SELECT id FROM tk_checks WHERE card = ?', k.id);
  a.send({ t: 'tk.item.add', check: chk!.id, text: 'ริมหน้าต่าง' });
  const [item] = await (async () => {
    await a.next('tk.card', (m) => m.card.ck[1] === 1);
    return sql<{ id: number }>(house, 'SELECT id FROM tk_items WHERE card = ?', k.id);
  })();
  a.send({ t: 'tk.item.edit', id: item!.id, done: true });
  await a.next('tk.card', (m) => m.card.ck[0] === 1);
  a.send({ t: 'tk.card.edit', id: k.id, rep: 'ทุกสัปดาห์', start: plusDays(today, -1), done: true });
  const next = (await a.next('tk.card', (m) => m.card.title === k.title && m.card.id !== k.id)).card;
  expect(next).toMatchObject({
    list: lists[0],
    done: false,
    due: plusDays(today, 7),
    start: plusDays(today, 6),
    dueTime: '09:00',
    rep: 'ทุกสัปดาห์',
    who: [people[0].uid],
    ck: [0, 1],
  });
  // open and finish the old one again: it had its turn
  a.send({ t: 'tk.card.edit', id: k.id, done: false });
  a.send({ t: 'tk.card.edit', id: k.id, done: true });
  await settle(a);
  expect(await sql(house, 'SELECT id FROM tk_cards WHERE title = ?', k.title)).toHaveLength(2);
});

it('keeps the day of the month of a repeating card, and never makes one that is late already', async () => {
  const { cs, house } = await crew(1);
  const [a] = cs;
  const { lists } = await kit(a);
  const finish = async (id: number, over: Record<string, unknown> = {}) => {
    a.send({ t: 'tk.card.edit', id, ...over, done: true });
    return (await a.next('tk.card', (m) => m.card.id > id && !m.card.done)).card;
  };
  const jan = await card(a, lists[1]!, 'จ่ายค่าเช่า', { due: '2090-01-31' });
  const feb = await finish(jan.id, { rep: 'ทุกเดือน' });
  const mar = await finish(feb.id);
  const apr = await finish(mar.id);
  expect([feb.due, mar.due, apr.due]).toEqual(['2090-02-28', '2090-03-31', '2090-04-30']);
  // somebody gives it another day: that one counts from now on
  expect((await finish(apr.id, { due: '2090-04-15' })).due).toBe('2090-05-15');
  // due yesterday at midnight and finished today: today's midnight has gone by too
  const today = dayOf(Date.now());
  const daily = await card(a, lists[1]!, 'รดน้ำ', { due: plusDays(today, -1), dueTime: '00:00' });
  expect((await finish(daily.id, { rep: 'ทุกวัน' })).due).toBe(plusDays(today, 1));
  // a start that does not exist was stored by an older version: it is left out, and the card is finished all the same
  const odd = await card(a, lists[1]!, 'วันแปลก', { due: today });
  await sql(house, "UPDATE tk_cards SET start = '2027-13-01' WHERE id = ?", odd.id);
  expect(await finish(odd.id, { rep: 'ทุกวัน' })).toMatchObject({ due: plusDays(today, 1) });
  expect(await sql(house, "SELECT start FROM tk_cards WHERE title = 'วันแปลก' ORDER BY id DESC LIMIT 1")).toEqual([
    { start: '' },
  ]);
});

it('finishes a repeating card on the last day of the calendar, by hand and by a clock rule, without a next one', async () => {
  const { cs, house } = await crew(1);
  const [a] = cs;
  const { id, lists } = await kit(a, 'สิ้นปฏิทิน');
  const last = { due: '9999-12-31', rep: 'ทุกวันทำงาน' };
  const byHand = await card(a, lists[1]!, 'ปิดเอง');
  a.send({ t: 'tk.card.edit', id: byHand.id, ...last, done: true });
  expect((await a.next('tk.card', (m) => m.card.id === byHand.id && m.card.done)).card).toMatchObject(last);

  // the same from the alarm of the house: a rule by the clock empties the column into the last one
  const byRule = await card(a, lists[0]!, 'กฎปิดให้');
  a.send({ t: 'tk.card.edit', id: byRule.id, ...last });
  await a.next('tk.card', (m) => m.card.id === byRule.id && m.card.rep === last.rep);
  a.send({
    t: 'tk.rule.add',
    board: id,
    name: 'เก็บทุกวัน',
    trig: { on: 'time', time: '09:00' },
    acts: [{ do: 'clear', list: lists[0], to: lists.at(-1) }],
  });
  await a.next('tk.rule', (m) => m.rule.name === 'เก็บทุกวัน');
  await sql(house, "UPDATE tk_rules SET next = 5 WHERE name = 'เก็บทุกวัน'");
  await scan(house);
  await a.next('tk.card', (m) => m.card.id === byRule.id && m.card.done);
  await settle(a);
  expect(await sql(house, "SELECT id FROM tk_cards WHERE title IN ('ปิดเอง', 'กฎปิดให้')")).toHaveLength(2);
});

it('reminds when the card says to, and not at all when it says so', async () => {
  const { cs, people, house } = await crew(2);
  const [a, b] = cs;
  const who = [people[1]!.uid];
  const { lists } = await kit(a, 'เตือน', { members: who });
  const at = Date.parse('2090-05-10T10:00:00+07:00');
  const k = await card(a, lists[0]!, 'ส่งของ', { who, due: '2090-05-10', dueTime: '10:00' });
  expect(await wake(house)).toBe(at - 86_400_000);
  a.send({ t: 'tk.card.edit', id: k.id, rem: 'ก่อน 1 ชม.' });
  await a.next('tk.card', (m) => m.card.rem === 'ก่อน 1 ชม.');
  expect(await wake(house)).toBe(at - 3_600_000);
  a.send({ t: 'tk.card.edit', id: k.id, rem: 'ไม่เตือน' });
  await a.next('tk.card', (m) => m.card.rem === 'ไม่เตือน');
  expect(await wake(house)).toBe(0);
  a.send({ t: 'tk.card.edit', id: k.id, due: '2020-01-01' });
  await a.next('tk.card', (m) => m.card.due === '2020-01-01');
  await scan(house);
  expect(await sql(house, "SELECT id FROM tk_notice WHERE kind = 'due'")).toEqual([]);
  // reminded at the due time itself, it says that the time has come
  a.send({ t: 'tk.card.edit', id: k.id, rem: 'ตอนครบกำหนด' });
  await a.next('tk.card', (m) => m.card.rem === 'ตอนครบกำหนด');
  await scan(house);
  const told = await b.next('tk.notices', (m) => m.fresh?.some((n) => n.kind === 'due') === true);
  expect(told.fresh).toEqual([expect.objectContaining({ card: k.id, ev: 'over' })]);
  await scan(house);
  expect(await sql(house, "SELECT id FROM tk_notice WHERE kind = 'due'")).toHaveLength(1);
});

it('keeps to the limit of open boards, and a closed board takes no place', async () => {
  const { cs, house } = await crew(1);
  const [a] = cs;
  const first = await kit(a, 'แรก', { kit: 'blank' });
  await sql(
    house,
    `WITH RECURSIVE n(i) AS (SELECT 2 UNION ALL SELECT i + 1 FROM n WHERE i < ${TK_MAX_BOARDS_PER_PERSON})
     INSERT INTO tk_boards(name, by, at) SELECT 'เติม', (SELECT by FROM tk_boards LIMIT 1), 1 FROM n`,
  );
  a.send({ t: 'tk.board.add', name: 'เกิน' });
  expect(await code(a)).toBe('tk_limit');
  a.send({ t: 'tk.board.close', board: first.id, on: true });
  await a.next('tk.boards', (m) => !!m.boards.find((b) => b.id === first.id)?.closed);
  a.send({ t: 'tk.board.add', name: 'พอดี', ref: 'z' });
  await a.next('tk.board.created', (m) => m.ref === 'z');
});
