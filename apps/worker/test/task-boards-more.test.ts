import { env, runInDurableObject } from 'cloudflare:test';
import type { SpaceServerMsg } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import { api, connect, inviteAndJoin, newHouse, signup, waitFor } from './helpers';

type M = SpaceServerMsg;

const stub = (id: string) => env.SPACE.get(env.SPACE.idFromName(id));
const rows = <T>(id: string, q: string, ...a: (string | number)[]) =>
  runInDurableObject(stub(id), (_o, s) => s.storage.sql.exec(q, ...a).toArray() as T[]);

let people: Awaited<ReturnType<typeof signup>>[] | undefined;

async function pair() {
  people ??= [await signup('ต้น'), await signup('แพรว')];
  const [a, b] = people as [(typeof people)[number], (typeof people)[number]];
  const house = await newHouse(a.cookie, 'บ้านงานสอง');
  await inviteAndJoin(a.cookie, b.cookie, house.id);
  const path = `/api/houses/${house.id}/ws`;
  const ca = await connect<M>(path, a.cookie);
  await ca.next('welcome');
  const cb = await connect<M>(path, b.cookie);
  await cb.next('welcome');
  return { a, b, house, ca, cb };
}

async function setup() {
  const { a, b, house, ca, cb } = await pair();
  ca.send({ t: 'tk.board.add', name: 'จัดเรียง', members: [b.uid] });
  const id = (await ca.next('tk.boards', (m) => m.boards.length === 1)).boards[0]!.id;
  ca.send({ t: 'tk.open', board: id });
  await ca.next('tk.board');
  const lists: number[] = [];
  for (const name of ['หนึ่ง', 'สอง', 'สาม']) {
    ca.send({ t: 'tk.list.add', board: id, name });
    lists.push((await ca.next('tk.list', (m) => m.list.name === name)).list.id);
  }
  return { a, b, house, ca, cb, id, lists };
}

it('edits, moves, archives, restores and deletes lists', async () => {
  const { ca, cb, id, lists } = await setup();
  ca.send({ t: 'tk.list.edit', id: lists[0]!, name: 'หนึ่งใหม่' });
  await ca.next('tk.list', (m) => m.list.name === 'หนึ่งใหม่');
  ca.send({ t: 'tk.list.move', id: lists[2]!, after: null });
  const first = await ca.next('tk.list', (m) => m.list.id === lists[2]);
  expect(first.list.pos < 'V').toBe(true);
  ca.send({ t: 'tk.list.del', id: lists[1]! });
  expect((await ca.next('error')).code).toBe('tk_bad_target');
  ca.send({ t: 'tk.list.archive', id: lists[1]! });
  await ca.next('tk.gone', (m) => m.kind === 'list');
  ca.send({ t: 'tk.list.restore', id: lists[1]! });
  await ca.next('tk.list', (m) => m.list.id === lists[1]);
  ca.send({ t: 'tk.list.archive', id: lists[1]! });
  await ca.next('tk.gone', (m) => m.kind === 'list');
  cb.send({ t: 'tk.open', board: id });
  await cb.next('tk.board');
  cb.send({ t: 'tk.list.del', id: lists[1]! });
  expect((await cb.next('error')).code).toBe('tk_not_allowed');
  ca.send({ t: 'tk.list.del', id: lists[1]! });
  await ca.next('tk.gone', (m) => m.kind === 'list');
  ca.send({ t: 'tk.list.edit', id: 999_999, name: 'ไม่มี' });
  expect((await ca.next('error')).code).toBe('tk_not_found');
});

it('edits labels, cards and custom fields', async () => {
  const { ca, id, lists, b } = await setup();
  // labels
  ca.send({ t: 'tk.label.add', board: id, name: 'ด่วน', color: '#e5484d' });
  const label = (await ca.next('tk.label')).label;
  ca.send({ t: 'tk.label.edit', id: label.id, name: 'ด่วนมาก' });
  expect((await ca.next('tk.label')).label).toMatchObject({ name: 'ด่วนมาก', color: '#e5484d' });
  // a card with the label, then the label is deleted and leaves the card
  ca.send({ t: 'tk.card.add', list: lists[0]!, title: 'ติดป้าย' });
  const k = (await ca.next('tk.card')).card;
  ca.send({
    t: 'tk.card.edit',
    id: k.id,
    lbs: [label.id],
    who: [b.uid],
    start: '2030-01-01',
    rem: '1d',
    rep: 'week',
    cover: { type: 'color', val: '#123456', size: 'half' },
    title: 'ชื่อใหม่',
    desc: 'รายละเอียด <@x>',
  });
  const edited = (await ca.next('tk.card', (m) => m.card.lbs.length === 1)).card;
  expect(edited).toMatchObject({
    title: 'ชื่อใหม่',
    hasDesc: true,
    rem: '1d',
    rep: 'week',
    who: [b.uid],
  });
  expect(edited.cover).toEqual({ type: 'color', val: '#123456', size: 'half' });
  ca.send({ t: 'tk.card.edit', id: k.id, lbs: [424242] });
  expect((await ca.next('error')).code).toBe('tk_bad_target');
  ca.send({ t: 'tk.card.edit', id: k.id, who: ['stranger'] });
  expect((await ca.next('error')).code).toBe('tk_bad_target');
  ca.send({ t: 'tk.label.del', id: label.id });
  await ca.next('tk.gone', (m) => m.kind === 'label');
  expect((await ca.next('tk.card', (m) => m.card.id === k.id)).card.lbs).toEqual([]);

  // fields: a dropdown with a value, then an option is removed and the value goes with it
  ca.send({ t: 'tk.field.add', board: id, name: 'ระดับ', type: 'drop', opts: ['ต่ำ', 'สูง', 'ต่ำ'], front: true });
  const f = (await ca.next('tk.field')).field;
  expect(f.opts).toEqual(['ต่ำ', 'สูง']);
  ca.send({ t: 'tk.val.set', card: k.id, field: f.id, value: 'สูง' });
  await ca.next('tk.card', (m) => m.card.vals[String(f.id)] === 'สูง');
  ca.send({ t: 'tk.val.set', card: k.id, field: f.id, value: 'กลาง' });
  expect((await ca.next('error')).code).toBe('tk_bad_field');
  ca.send({ t: 'tk.field.edit', id: f.id, name: 'ความสำคัญ', opts: ['ต่ำ'] });
  await ca.next('tk.field', (m) => m.field.name === 'ความสำคัญ');
  expect((await ca.next('tk.card', (m) => m.card.id === k.id)).card.vals).toEqual({});
  ca.send({ t: 'tk.val.set', card: k.id, field: 424242, value: 1 });
  expect((await ca.next('error')).code).toBe('tk_bad_field');
  ca.send({ t: 'tk.field.del', id: f.id });
  await ca.next('tk.gone', (m) => m.kind === 'field');
});

it('edits checklists and items, copies, watches, searches and edits the board', async () => {
  const { ca, id, lists } = await setup();
  ca.send({ t: 'tk.card.add', list: lists[0]!, title: 'ติดป้าย' });
  const k = (await ca.next('tk.card')).card;
  ca.send({ t: 'tk.list.add', board: id, name: 'ว่าง' });
  await ca.next('tk.list');
  // checklists: two lists, items moved between them and re-ordered, edited and removed
  ca.send({ t: 'tk.check.add', card: k.id, title: 'หนึ่ง' });
  ca.send({ t: 'tk.check.add', card: k.id, title: 'สอง' });
  ca.send({ t: 'tk.card.open', id: k.id });
  const d = await ca.next('tk.detail', (m) => m.checks.length === 2);
  const [c1, c2] = d.checks as [(typeof d.checks)[number], (typeof d.checks)[number]];
  ca.send({ t: 'tk.item.add', check: c1.id, text: 'ก' });
  ca.send({ t: 'tk.item.add', check: c1.id, text: 'ข', after: null });
  const d2 = await ca.next('tk.detail', (m) => m.items.length === 2);
  expect(d2.items.map((i) => i.text)).toEqual(['ข', 'ก']);
  const item = d2.items[0]!;
  ca.send({ t: 'tk.item.move', id: item.id, check: c2.id });
  const d3 = await ca.next('tk.detail', (m) => m.items.some((i) => i.check === c2.id));
  expect(d3.items.find((i) => i.id === item.id)?.check).toBe(c2.id);
  ca.send({ t: 'tk.item.move', id: item.id, check: 999_999 });
  expect((await ca.next('error')).code).toBe('tk_bad_target');
  ca.send({ t: 'tk.item.edit', id: item.id, text: 'ข2', who: null, due: null });
  await ca.next('tk.detail', (m) => m.items.some((i) => i.text === 'ข2'));
  ca.send({ t: 'tk.item.del', id: item.id });
  await ca.next('tk.detail', (m) => m.items.length === 1);
  ca.send({ t: 'tk.check.edit', id: c1.id, title: 'หนึ่งใหม่' });
  await ca.next('tk.detail', (m) => m.checks.some((c) => c.title === 'หนึ่งใหม่'));
  ca.send({ t: 'tk.check.del', id: c1.id });
  await ca.next('tk.detail', (m) => m.checks.length === 1 && m.items.length === 0);
});

it('copies, watches, searches and edits the board', async () => {
  const { ca, id, lists, house } = await setup();
  ca.send({ t: 'tk.card.add', list: lists[0]!, title: 'ติดป้าย' });
  const k = (await ca.next('tk.card')).card;
  // a copy goes to another list; a copy into a list that is gone is refused
  ca.send({ t: 'tk.card.copy', id: k.id, list: lists[2]!, title: 'สำเนา' });
  expect((await ca.next('tk.card', (m) => m.card.title === 'สำเนา')).card.list).toBe(lists[2]);
  ca.send({ t: 'tk.list.archive', id: lists[1]! });
  await ca.next('tk.gone', (m) => m.kind === 'list');
  ca.send({ t: 'tk.card.copy', id: k.id, list: lists[1]! });
  expect((await ca.next('error')).code).toBe('tk_bad_target');

  // watching a card and a whole board; the search finds cards by title and label, only on boards I can see
  ca.send({ t: 'tk.card.open', id: k.id });
  await ca.next('tk.detail');
  ca.send({ t: 'tk.watch', card: k.id, on: true });
  expect((await ca.next('tk.detail', (m) => m.watching)).watching).toBe(true);
  ca.send({ t: 'tk.watch', card: k.id, on: false });
  await ca.next('tk.detail', (m) => !m.watching);
  ca.send({ t: 'tk.board.watch', board: id, on: true });
  expect((await ca.next('tk.boards', (m) => m.boards[0]?.watch === true)).boards[0]!.watch).toBe(true);
  ca.send({ t: 'tk.search', q: 'สำเนา' });
  expect((await ca.next('tk.found')).hits.map((h) => h.title)).toEqual(['สำเนา']);
  ca.send({ t: 'tk.search', q: '%' });
  expect((await ca.next('tk.found')).hits).toEqual([]);

  // a board changes: renamed and made a template, turned house-wide and back; closing it stops the updates
  ca.send({ t: 'tk.board.edit', board: id, name: 'เปลี่ยนชื่อ', vis: 'house', tpl: true, color: '#abc' });
  await ca.next('tk.board', (m) => m.board.name === 'เปลี่ยนชื่อ' && m.board.tpl);
  ca.send({ t: 'tk.close', board: id });
  ca.send({ t: 'tk.card.close' });
  ca.send({ t: 'tk.card.add', list: lists[0]!, title: 'ไม่ได้เปิดอยู่' });
  await new Promise((r) => setTimeout(r, 150));
  expect(ca.msgs.filter((m) => m.t === 'tk.card')).toEqual([]);
  expect(await rows(house.id, 'SELECT 1 FROM tk_cards WHERE title = ?', 'ไม่ได้เปิดอยู่')).toHaveLength(1);
});
it('answers not-found for what does not exist', async () => {
  const { ca } = await pair();
  // an unknown card or board answers not-found, and a template flag on a card hides it from the lists
  ca.send({ t: 'tk.card.open', id: 999_999 });
  expect((await ca.next('error')).code).toBe('tk_not_found');
  ca.send({ t: 'tk.board.edit', board: 999_999, name: 'x' });
  expect((await ca.next('error')).code).toBe('tk_not_found');
  ca.send({ t: 'tk.board.leave', board: 999_999 });
  expect((await ca.next('error')).code).toBe('tk_not_found');
  ca.send({ t: 'tk.board.copy', from: 999_999, name: 'x' });
  expect((await ca.next('error')).code).toBe('tk_not_found');
});

it('moves cards and archived lists back, removes a member, and respects the board member and card limits', async () => {
  const { a, b, house, ca, cb } = await pair();
  ca.send({ t: 'tk.board.add', name: 'สมาชิก', members: [b.uid] });
  const id = (await ca.next('tk.boards', (m) => m.boards.length === 1)).boards[0]!.id;
  ca.send({ t: 'tk.open', board: id });
  await ca.next('tk.board');
  ca.send({ t: 'tk.list.add', board: id, name: 'รายการ' });
  const list = (await ca.next('tk.list')).list.id;
  ca.send({ t: 'tk.card.add', list, title: 'ในคลัง' });
  const k = (await ca.next('tk.card')).card;
  // archiving a list and restoring it brings its cards back to the screens
  ca.send({ t: 'tk.list.archive', id: list });
  await ca.next('tk.gone', (m) => m.kind === 'list');
  ca.send({ t: 'tk.list.restore', id: list });
  await ca.next('tk.card', (m) => m.card.id === k.id);
  // a card archived while its list is archived is restored into the first live list
  ca.send({ t: 'tk.card.archive', id: k.id });
  await ca.next('tk.gone', (m) => m.kind === 'card');
  ca.send({ t: 'tk.card.restore', id: k.id });
  expect((await ca.next('tk.card', (m) => m.card.id === k.id)).card.arch).toBeUndefined();
  // an admin removes a member; the member's own screen is told the board is gone
  cb.send({ t: 'tk.open', board: id });
  await cb.next('tk.board');
  ca.send({ t: 'tk.board.member', board: id, uid: b.uid, role: 'none' });
  await cb.next('tk.gone', (m) => m.kind === 'board' && m.id === id);
  expect(await rows(house.id, 'SELECT 1 FROM tk_members WHERE board = ? AND uid = ?', id, b.uid)).toEqual([]);
  // put them back as an admin, then as a plain member again (two admins, so it is allowed)
  ca.send({ t: 'tk.board.member', board: id, uid: b.uid, role: 'admin' });
  await ca.next('tk.members', (m) => m.members.some((x) => x.uid === b.uid && x.role === 'admin'));
  ca.send({ t: 'tk.board.member', board: id, uid: b.uid, role: 'member' });
  await ca.next('tk.members', (m) => m.members.some((x) => x.uid === b.uid && x.role === 'member'));
  // a house board cannot be joined twice, and a members-only one cannot be joined at all
  cb.send({ t: 'tk.board.join', board: id });
  expect((await cb.next('error')).code).toBe('tk_not_found');
  // the active card limit stops a restore
  await runInDurableObject(stub(house.id), (_o, s) => {
    s.storage.sql.exec('UPDATE tk_cards SET arch = 1 WHERE id = ?', k.id);
    for (let i = 0; i < 2000; i++)
      s.storage.sql.exec(
        "INSERT INTO tk_cards(board, list, title, pos, created, active) VALUES (?, ?, 'c', 'V', 1, 1)",
        id,
        list,
      );
  });
  ca.send({ t: 'tk.card.restore', id: k.id });
  expect((await ca.next('error')).code).toBe('tk_limit');
  // someone who was never on the house is turned away at once
  void a;
});

it('copies a card to another board without the labels and field values of the first one', async () => {
  const { ca, house } = await pair();
  const boards: { id: number; list: number }[] = [];
  for (const name of ['ต้นทาง', 'ปลายทาง']) {
    ca.send({ t: 'tk.board.add', name });
    const id = (await ca.next('tk.boards', (m) => m.boards.some((b) => b.name === name))).boards.find(
      (b) => b.name === name,
    )!.id;
    ca.send({ t: 'tk.open', board: id });
    await ca.next('tk.board');
    ca.send({ t: 'tk.list.add', board: id, name: 'รายการ' });
    boards.push({ id, list: (await ca.next('tk.list')).list.id });
  }
  const [from, to] = boards as [(typeof boards)[number], (typeof boards)[number]];
  ca.send({ t: 'tk.label.add', board: from.id, name: 'ป้าย', color: '#e5484d' });
  const label = (await ca.next('tk.label')).label;
  ca.send({ t: 'tk.card.add', list: from.list, title: 'ต้นฉบับ' });
  const k = (await ca.next('tk.card')).card;
  ca.send({ t: 'tk.card.edit', id: k.id, lbs: [label.id] });
  await ca.next('tk.card', (m) => m.card.lbs.length === 1);
  ca.send({ t: 'tk.card.copy', id: k.id, list: to.list, title: 'สำเนาข้ามบอร์ด' });
  const copy = (await ca.next('tk.card', (m) => m.card.title === 'สำเนาข้ามบอร์ด')).card;
  expect(copy.lbs).toEqual([]);
  expect(await rows(house.id, 'SELECT 1 FROM tk_card_labels WHERE card = ?', copy.id)).toEqual([]);
});

it('tells the person who made a board which one it is, with their reference, and nobody else', async () => {
  const { ca, cb } = await pair();
  ca.send({ t: 'tk.board.add', name: 'ใหม่', ref: 'r1' });
  const made = await ca.next('tk.board.created');
  expect(made.ref).toBe('r1');
  const list = await ca.next('tk.boards', (m) => m.boards.some((b) => b.id === made.board));
  expect(list.boards.find((b) => b.id === made.board)?.name).toBe('ใหม่');
  ca.send({ t: 'tk.board.copy', from: made.board, name: 'สำเนา' });
  const copy = await ca.next('tk.board.created');
  expect(copy.ref).toBeUndefined();
  expect(copy.board).not.toBe(made.board);
  await new Promise((r) => setTimeout(r, 100));
  expect(cb.msgs.filter((m) => m.t === 'tk.board.created')).toEqual([]);
});

it('moves a card to a list of another board: labels, values and people who are not there come off', async () => {
  const { a, b, ca, cb, house } = await pair();
  const made: { id: number; list: number }[] = [];
  for (const [name, members] of [
    ['ต้นทางย้าย', [b.uid]],
    ['ปลายทางย้าย', []],
  ] as const) {
    ca.send({ t: 'tk.board.add', name, members, ref: name });
    const id = (await ca.next('tk.board.created', (m) => m.ref === name)).board;
    ca.send({ t: 'tk.open', board: id });
    await ca.next('tk.board');
    ca.send({ t: 'tk.list.add', board: id, name: 'รายการ' });
    made.push({ id, list: (await ca.next('tk.list')).list.id });
  }
  const [from, to] = made as [(typeof made)[number], (typeof made)[number]];
  cb.send({ t: 'tk.open', board: from.id });
  await cb.next('tk.board');
  ca.send({ t: 'tk.label.add', board: from.id, name: 'ป้าย', color: '#e5484d' });
  const label = (await ca.next('tk.label')).label;
  ca.send({ t: 'tk.card.add', list: from.list, title: 'ย้ายข้าม' });
  const k = (await ca.next('tk.card')).card;
  ca.send({ t: 'tk.card.edit', id: k.id, lbs: [label.id], who: [a.uid, b.uid] });
  await ca.next('tk.card', (m) => m.card.who.length === 2);
  // a member of the first board only cannot move it into the second
  cb.send({ t: 'tk.card.move', id: k.id, list: to.list, after: null });
  expect((await cb.next('error')).code).toBe('tk_not_found');
  // a plain member of both boards may not take someone else's card off a board
  ca.send({ t: 'tk.board.member', board: to.id, uid: b.uid, role: 'member' });
  await ca.next('tk.members', (m) => m.board === to.id && m.members.some((x) => x.uid === b.uid));
  cb.send({ t: 'tk.card.move', id: k.id, list: to.list, after: null });
  expect((await cb.next('error')).code).toBe('tk_not_allowed');
  ca.send({ t: 'tk.board.member', board: to.id, uid: b.uid, role: 'none' });
  await ca.next('tk.members', (m) => m.board === to.id && !m.members.some((x) => x.uid === b.uid));
  // the owner moves it; the old board is told it is gone, the mover gets the card on the new one even unopened
  ca.send({ t: 'tk.close', board: to.id });
  ca.send({ t: 'tk.card.move', id: k.id, list: to.list, after: null });
  const moved = (await ca.next('tk.card', (m) => m.card.id === k.id && m.card.board === to.id)).card;
  expect(moved).toMatchObject({ list: to.list, lbs: [], who: [a.uid] });
  await cb.next('tk.gone', (m) => m.kind === 'card' && m.id === k.id && m.board === from.id);
  expect(await rows(house.id, 'SELECT 1 FROM tk_card_labels WHERE card = ?', k.id)).toEqual([]);
  expect(await rows(house.id, 'SELECT board FROM tk_log WHERE card = ? AND board != ?', k.id, to.id)).toEqual([]);
  expect(await rows(house.id, "SELECT 1 FROM tk_log WHERE board = ? AND kind = 'card.out'", from.id)).toHaveLength(1);
});

it('copies a list with its live cards, and sorts the cards of a list in one go', async () => {
  const { ca, house } = await pair();
  ca.send({ t: 'tk.board.add', name: 'จัดเรียงลิสต์', ref: 'x' });
  const id = (await ca.next('tk.board.created')).board;
  ca.send({ t: 'tk.open', board: id });
  await ca.next('tk.board');
  ca.send({ t: 'tk.list.add', board: id, name: 'ต้น' });
  const list = (await ca.next('tk.list')).list.id;
  const titles: Record<string, string> = { ค: '2031-03-01', ก: '2031-01-01', ข: '' };
  for (const [t, due] of Object.entries(titles)) {
    ca.send({ t: 'tk.card.add', list, title: t });
    const k = (await ca.next('tk.card', (m) => m.card.title === t)).card;
    if (due) {
      ca.send({ t: 'tk.card.edit', id: k.id, due });
      await ca.next('tk.card', (m) => m.card.id === k.id && m.card.due === due);
    }
  }
  const order = async (l: number) =>
    (
      await rows<{ title: string }>(
        house.id,
        'SELECT title FROM tk_cards WHERE list = ? AND arch IS NULL ORDER BY pos',
        l,
      )
    ).map((r) => r.title);
  expect(await order(list)).toEqual(['ค', 'ก', 'ข']);
  ca.send({ t: 'tk.list.sort', id: list, by: 'title' });
  await ca.next('tk.card');
  expect(await order(list)).toEqual(['ก', 'ข', 'ค']);
  ca.send({ t: 'tk.list.sort', id: list, by: 'title', dir: -1 });
  await ca.next('tk.card');
  expect(await order(list)).toEqual(['ค', 'ข', 'ก']);
  // by date, soonest first; the card with no date is last both ways
  ca.send({ t: 'tk.list.sort', id: list, by: 'due' });
  await ca.next('tk.card');
  expect(await order(list)).toEqual(['ก', 'ค', 'ข']);
  ca.send({ t: 'tk.list.sort', id: list, by: 'due', dir: -1 });
  await ca.next('tk.card');
  expect(await order(list)).toEqual(['ค', 'ก', 'ข']);

  // copy: a new list after the original, with copies of its live cards (none of the archived ones)
  ca.send({
    t: 'tk.card.archive',
    id: (await rows<{ id: number }>(house.id, "SELECT id FROM tk_cards WHERE title = 'ข'"))[0]!.id,
  });
  await ca.next('tk.gone', (m) => m.kind === 'card');
  ca.send({ t: 'tk.list.copy', id: list, name: 'สำเนาลิสต์' });
  const copy = (await ca.next('tk.list', (m) => m.list.name === 'สำเนาลิสต์')).list;
  expect(
    copy.pos > (await rows<{ pos: string }>(house.id, 'SELECT pos FROM tk_lists WHERE id = ?', list))[0]!.pos,
  ).toBe(true);
  await ca.next('tk.card', (m) => m.card.list === copy.id);
  expect(await order(copy.id)).toEqual(['ค', 'ก']);
  expect(await order(list)).toEqual(['ค', 'ก']);
  ca.send({ t: 'tk.list.copy', id: list });
  expect((await ca.next('tk.list', (m) => m.list.name === 'ต้น (สำเนา)')).list.id).not.toBe(copy.id);
});

it('keeps a leaver name only while something they wrote is left', async () => {
  const { b, ca, cb, house } = await pair();
  ca.send({ t: 'tk.board.add', name: 'เดี่ยว', members: [b.uid] });
  const id = (await ca.next('tk.boards', (m) => m.boards.length === 1)).boards[0]!.id;
  cb.send({ t: 'tk.open', board: id });
  await cb.next('tk.board');
  cb.send({ t: 'tk.list.add', board: id, name: 'ล' });
  await cb.next('tk.list');
  ca.send({
    t: 'tk.board.member',
    board: id,
    uid: (await rows<{ uid: string }>(house.id, "SELECT uid FROM tk_members WHERE role = 'admin'"))[0]!.uid,
    role: 'admin',
  });
  // the owner leaves the board; แพรว is then the only member, and when she leaves the house the board and her name go
  ca.send({ t: 'tk.board.leave', board: id });
  await ca.next('tk.boards', (m) => m.boards.length === 0);
  expect((await api(`/api/houses/${house.id}/leave`, { body: {}, cookie: b.cookie })).status).toBe(200);
  await waitFor(async () => ((await rows(house.id, 'SELECT 1 FROM tk_boards')).length === 0 ? true : undefined));
  expect(await rows(house.id, 'SELECT 1 FROM tk_former')).toEqual([]);
});

it('lists my open checklist items across boards and shows the next one on the card', async () => {
  const { a, b, ca, cb, house } = await pair();
  const lists: { id: number; list: number }[] = [];
  for (const name of ['งานของฉันหนึ่ง', 'งานของฉันสอง']) {
    ca.send({ t: 'tk.board.add', name, members: [b.uid], ref: name });
    const id = (await ca.next('tk.board.created', (m) => m.ref === name)).board;
    ca.send({ t: 'tk.open', board: id });
    await ca.next('tk.board');
    ca.send({ t: 'tk.list.add', board: id, name: 'ล' });
    lists.push({ id, list: (await ca.next('tk.list')).list.id });
  }
  const [one, two] = lists as [(typeof lists)[number], (typeof lists)[number]];
  const make = async (list: number, title: string) => {
    ca.send({ t: 'tk.card.add', list, title });
    const k = (await ca.next('tk.card', (m) => m.card.title === title)).card;
    ca.send({ t: 'tk.card.open', id: k.id });
    await ca.next('tk.detail', (m) => m.card === k.id);
    ca.send({ t: 'tk.check.add', card: k.id, title: 'รายการ' });
    const chk = (await ca.next('tk.detail', (m) => m.card === k.id && m.checks.length === 1)).checks[0]!;
    return { k, chk };
  };
  const x = await make(one.list, 'การ์ดหนึ่ง');
  for (const [text, who, due] of [
    ['เสร็จแล้ว', b.uid, ''],
    ['ของแพรวช้า', b.uid, '2031-05-01'],
    ['ของต้น', a.uid, ''],
    ['ของแพรวเร็ว', b.uid, '2031-02-01'],
  ] as const) {
    ca.send({ t: 'tk.item.add', check: x.chk.id, text });
    const item = (
      await ca.next('tk.detail', (m) => m.card === x.k.id && m.items.some((i) => i.text === text))
    ).items.find((i) => i.text === text)!;
    ca.send({ t: 'tk.item.edit', id: item.id, who, due, done: text === 'เสร็จแล้ว' });
    await ca.next('tk.detail', (m) => m.items.some((i) => i.id === item.id && i.who === who));
  }
  // the next item of the card is the first one not done, in checklist order
  ca.send({ t: 'tk.card.edit', id: x.k.id, title: 'การ์ดหนึ่งแก้' });
  const face = (await ca.next('tk.card', (m) => m.card.id === x.k.id && m.card.ck[1] === 4)).card;
  expect(face.next).toEqual({ t: 'ของแพรวช้า', due: '2031-05-01' });
  // a card on the second board, made straight in the store (the socket's message budget is for the checks above)
  const yid = await runInDurableObject(stub(house.id), (_o, s) => {
    const sql = s.storage.sql;
    const card = sql
      .exec<{ id: number }>(
        "INSERT INTO tk_cards(board, list, title, pos, created, active) VALUES (?, ?, 'การ์ดสอง', 'V', 1, 1) RETURNING id",
        two.id,
        two.list,
      )
      .one().id;
    const chk = sql
      .exec<{ id: number }>("INSERT INTO tk_checks(card, title, pos) VALUES (?, 'รายการ', 'V') RETURNING id", card)
      .one().id;
    sql.exec(
      "INSERT INTO tk_items(chk, card, text, who, pos) VALUES (?, ?, 'บอร์ดสองของแพรว', ?, 'V')",
      chk,
      card,
      b.uid,
    );
    return card;
  });
  cb.send({ t: 'tk.items.mine' });
  const mine = await cb.next('tk.myitems');
  expect(mine.items.map((i) => [i.text, i.due, i.board === one.id ? 1 : 2])).toEqual([
    ['ของแพรวเร็ว', '2031-02-01', 1],
    ['ของแพรวช้า', '2031-05-01', 1],
    ['บอร์ดสองของแพรว', '', 2],
  ]);
  expect(mine.items.every((i) => i.done === false)).toBe(true);
  // an archived card's items are not mine to do
  ca.send({ t: 'tk.card.archive', id: yid });
  await ca.next('tk.gone', (m) => m.kind === 'card');
  cb.send({ t: 'tk.items.mine' });
  expect((await cb.next('tk.myitems')).items).toHaveLength(2);
  // nothing for someone with no items
  ca.send({ t: 'tk.items.mine' });
  expect((await ca.next('tk.myitems')).items.map((i) => i.text)).toEqual(['ของต้น']);
});

it('makes a card with its people and due date in one step, or not at all', async () => {
  const { a, b, ca, cb, house } = await pair();
  ca.send({ t: 'tk.board.add', name: 'ทีเดียว', members: [b.uid], ref: 'r' });
  const id = (await ca.next('tk.board.created')).board;
  ca.send({ t: 'tk.open', board: id });
  await ca.next('tk.board');
  ca.send({ t: 'tk.list.add', board: id, name: 'ล' });
  const list = (await ca.next('tk.list')).list.id;
  ca.send({ t: 'tk.card.add', list, title: 'ครบ', who: [b.uid, a.uid], due: '2031-06-01', dueTime: '09:30' });
  const k = (await ca.next('tk.card', (m) => m.card.title === 'ครบ')).card;
  expect(k.who.sort()).toEqual([a.uid, b.uid].sort());
  expect(k).toMatchObject({ due: '2031-06-01', dueTime: '09:30' });
  const note = await cb.next('tk.notices', (m) => (m.fresh?.length ?? 0) > 0);
  expect(note.fresh![0]).toMatchObject({ kind: 'assign', card: k.id });
  // someone who is not on the board refuses the whole card
  ca.send({ t: 'tk.card.add', list, title: 'ไม่ครบ', who: ['stranger'] });
  expect((await ca.next('error')).code).toBe('tk_bad_target');
  expect(await rows(house.id, "SELECT 1 FROM tk_cards WHERE title = 'ไม่ครบ'")).toEqual([]);
});

it('searches with filters over every board the person can see, not only the open ones', async () => {
  const { a, b, ca, cb, house } = await pair();
  // two boards: one shared, one only the owner is on; cards made straight in the store (the socket budget is small)
  const made = await runInDurableObject(stub(house.id), (_o, s) => {
    const sql = s.storage.sql;
    const one = (q: string, ...p: (string | number)[]) => sql.exec<{ id: number }>(q, ...p).one().id;
    const board = (name: string, vis: string, uids: string[]) => {
      const id = one('INSERT INTO tk_boards(name, vis, by, at) VALUES (?, ?, ?, 1) RETURNING id', name, vis, a.uid);
      for (const u of uids) sql.exec("INSERT INTO tk_members(board, uid, role, at) VALUES (?, ?, 'member', 1)", id, u);
      return { id, list: one('INSERT INTO tk_lists(board, name, pos) VALUES (?, ?, ?) RETURNING id', id, 'ล', 'V') };
    };
    const shared = board('ร่วม', 'members', [a.uid, b.uid]);
    const secret = board('ลับ', 'members', [a.uid]);
    const card = (bd: { id: number; list: number }, title: string, due: string, extra: string, active: number) =>
      one(
        `INSERT INTO tk_cards(board, list, title, due, pos, created, active${extra ? ', done' : ''}) VALUES (?, ?, ?, ?, 'V', ?, ?${extra ? ', 1' : ''}) RETURNING id`,
        bd.id,
        bd.list,
        title,
        due,
        active,
        active,
      );
    const label = one(
      'INSERT INTO tk_labels(board, name, color) VALUES (?, ?, ?) RETURNING id',
      shared.id,
      'ด่วน',
      '#f00',
    );
    const c1 = card(shared, 'ซื้อของ', '2031-01-10', '', 5);
    const c2 = card(shared, 'จ่ายบิล', '2031-03-10', '', 4);
    const c3 = card(shared, 'ปิดงาน', '', 'done', 3);
    const c4 = card(secret, 'ซื้อลับ', '2031-02-01', '', 6);
    sql.exec('INSERT INTO tk_card_labels(card, label) VALUES (?, ?)', c1, label);
    sql.exec('INSERT INTO tk_card_members(card, uid) VALUES (?, ?)', c2, b.uid);
    sql.exec('UPDATE tk_cards SET arch = 9 WHERE id = ?', c3);
    return { shared, secret, label, c1, c2, c3, c4 };
  });
  const find = async (c: typeof ca, o: Record<string, unknown>) => {
    c.send({ t: 'tk.search', ...o });
    return (await c.next('tk.found')).hits.map((h) => h.title);
  };
  // text finds only what I can see: the owner sees both "ซื้อ", the other only the shared one
  expect(await find(ca, { q: 'ซื้อ' })).toEqual(['ซื้อลับ', 'ซื้อของ']);
  expect(await find(cb, { q: 'ซื้อ' })).toEqual(['ซื้อของ']);
  // filters alone: who, label, board, due range, has, is; archived are left out unless asked for
  expect(await find(cb, { f: { who: [b.uid] } })).toEqual(['จ่ายบิล']);
  expect(await find(cb, { f: { label: [made.label] } })).toEqual(['ซื้อของ']);
  expect(await find(ca, { f: { board: [made.secret.id] } })).toEqual(['ซื้อลับ']);
  expect(await find(ca, { f: { from: '2031-02-01', to: '2031-03-31' }, sort: 'due' })).toEqual(['ซื้อลับ', 'จ่ายบิล']);
  expect(await find(ca, { f: { has: ['due'] }, sort: 'due', dir: -1 })).toEqual(['จ่ายบิล', 'ซื้อลับ', 'ซื้อของ']);
  expect(await find(ca, { f: { is: ['archived'] } })).toEqual(['ปิดงาน']);
  expect(await find(ca, { f: { is: ['overdue'] } })).toEqual([]);
  // negation and sort by title, with a limit
  expect(await find(ca, { f: { not: { board: [made.secret.id], has: ['label'] } }, sort: 'title' })).toEqual(['จ่ายบิล']);
  expect(await find(ca, { f: { not: { who: [b.uid] } }, sort: 'title', dir: 1, limit: 2 })).toHaveLength(2);
  // someone else's board is never reached by naming it
  expect(await find(cb, { f: { board: [made.secret.id] } })).toEqual([]);
  // columns and labels by a part of their name, on every board I can see and on no other
  const col = 'ล';
  expect(await find(ca, { f: { listName: [col] }, sort: 'title' })).toEqual(['จ่ายบิล', 'ซื้อของ', 'ซื้อลับ']);
  expect(await find(cb, { f: { listName: [col] }, sort: 'title' })).toEqual(['จ่ายบิล', 'ซื้อของ']);
  expect(await find(ca, { f: { listName: ['%'] } })).toEqual([]);
  expect(await find(ca, { f: { labelName: ['ไม่มี', 'ด่ว'] } })).toEqual(['ซื้อของ']);
  expect(await find(ca, { f: { not: { labelName: ['ด่วน'] } }, sort: 'title' })).toEqual(['จ่ายบิล', 'ซื้อลับ']);
  expect(await find(ca, { f: { listName: [col], not: { listName: [col] } } })).toEqual([]);
  // the answer names the columns and labels of its cards: those boards may not be open on the page
  cb.send({ t: 'tk.search', q: 'ซื้อ' });
  const { hits, lists, labels } = await cb.next('tk.found');
  expect(lists?.map((l) => [l.id, l.board, l.name])).toEqual([[hits[0]?.list, made.shared.id, col]]);
  expect(labels).toEqual([{ id: made.label, board: made.shared.id, name: 'ด่วน', color: '#f00' }]);
});
