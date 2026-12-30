import { env, runInDurableObject } from 'cloudflare:test';
import { TK_MAX_MIRRORS, type TkCard } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import type { SpaceDO } from '../src/space-do';
import { migrateHouse } from '../src/space-schema';
import { taskMirrorSchema } from '../src/task-schema';
import { api, setSchemaBefore } from './helpers';
import { type Client, card, code, crew, kit, settle, sql } from './task-helpers';

/* A card shown in more than one place (ADR 0052). */

const DAY = 86_400_000;
const shownAs = (c: Client, pred: (k: TkCard) => boolean) => c.next('tk.card', (m) => pred(m.card)).then((m) => m.card);
/** Make a mirror of this card in this column: it, as this person is told of it. */
const mirror = async (c: Client, of: number, list: number, after?: number | null) => {
  await settle(c);
  c.msgs.length = 0;
  c.send({ t: 'tk.card.mirror', id: of, list, ...(after === undefined ? {} : { after }) });
  return shownAs(c, (k) => !!k.mirror && k.list === list);
};
const opened = async (c: Client, board: number) => {
  c.send({ t: 'tk.open', board });
  return c.next('tk.board', (m) => m.board.id === board);
};
const goneCard = (c: Client, id: number) => c.next('tk.gone', (m) => m.kind === 'card' && m.id === id);
/** The cards this person was told of and the test has not taken yet. */
const cardsSeen = (c: Client) => c.msgs.flatMap((m) => (m.t === 'tk.card' ? [m.card] : []));

it('shows a card on another board as it is there, and a change through either of them is one change', async () => {
  const { cs, people } = await crew(1);
  const [a] = cs;
  const from = await kit(a, 'สปรินต์', { kit: 'agile' });
  const to = await kit(a, 'ภาพรวม');
  const label = from.snap.labels[0]!;
  a.send({ t: 'tk.field.add', board: from.id, name: 'ลูกค้า', type: 'text', front: true });
  const field = (await a.next('tk.field')).field;
  const k = await card(a, from.lists[1]!, 'หน้าชำระเงิน', {
    who: [people[0].uid],
    due: '2090-05-01',
    dueTime: '09:30',
    lbs: [label.id],
    pts: 5,
  });
  expect(k.sprint).toBeDefined();
  a.send({ t: 'tk.val.set', card: k.id, field: field.id, value: 'ร้านกาแฟ' });
  a.send({ t: 'tk.check.add', card: k.id, title: 'ขั้นตอน' });
  await settle(a);
  a.msgs.length = 0;

  const m = await mirror(a, k.id, to.lists[1]!, null);
  expect(m).toEqual({
    ...m,
    board: to.id,
    list: to.lists[1],
    title: 'หน้าชำระเงิน',
    who: [people[0].uid],
    due: '2090-05-01',
    dueTime: '09:30',
    lbs: [label.id],
    vals: { [field.id]: 'ร้านกาแฟ' },
    tpl: false,
    mirror: {
      card: k.id,
      board: from.id,
      list: k.list,
      on: 'สปรินต์',
      in: 'Sprint นี้',
      labels: [label],
      fields: [field],
    },
  });
  // what counts on its own board counts nowhere else
  expect(m.pts).toBeUndefined();
  expect(m.sprint).toBeUndefined();
  a.send({ t: 'tk.boards' });
  const counts = (await a.next('tk.boards')).boards;
  expect(counts.find((b) => b.id === to.id)).toMatchObject({ cards: 0 });

  // changed on its own board, and with the id of the mirror (as a page from before there were any does it)
  a.send({ t: 'tk.card.edit', id: k.id, title: 'หน้าจ่ายเงิน' });
  expect(await shownAs(a, (c) => c.id === m.id && c.title === 'หน้าจ่ายเงิน')).toMatchObject({ list: to.lists[1] });
  a.send({ t: 'tk.card.edit', id: m.id, done: true });
  expect((await shownAs(a, (c) => c.id === k.id && c.done)).mirror).toBeUndefined();
  expect(await shownAs(a, (c) => c.id === m.id && c.done)).toBeTruthy();
  a.send({ t: 'tk.com.add', card: m.id, text: 'คุยกันแล้ว' });
  expect(await shownAs(a, (c) => c.id === m.id && c.com === 1)).toBeTruthy();
  a.send({ t: 'tk.card.open', id: m.id });
  const detail = await a.next('tk.detail', (d) => d.card === m.id);
  expect(detail.comments.map((c) => c.text)).toEqual(['คุยกันแล้ว']);
  a.send({ t: 'tk.card.edit', id: m.id, desc: 'ใหม่' });
  expect((await a.next('tk.detail', (d) => d.card === k.id && d.desc === 'ใหม่')).checks).toHaveLength(1);

  // where the card is (a finished one goes to the last column), and what its board calls things, is as it is now
  a.send({ t: 'tk.board.edit', board: from.id, name: 'รอบนี้' });
  await shownAs(a, (c) => c.id === m.id && c.mirror?.on === 'รอบนี้');
  a.send({ t: 'tk.list.edit', id: from.lists[4], name: 'ส่งแล้ว' });
  await shownAs(a, (c) => c.id === m.id && c.mirror?.in === 'ส่งแล้ว');
  a.send({ t: 'tk.label.edit', id: label.id, name: 'ด่วนจริง' });
  await shownAs(a, (c) => c.id === m.id && c.mirror?.labels?.[0]?.name === 'ด่วนจริง');
  a.send({ t: 'tk.field.edit', id: field.id, front: false });
  await shownAs(a, (c) => c.id === m.id && c.mirror?.fields?.length === 0);
  a.send({ t: 'tk.card.move', id: k.id, list: from.lists[3] });
  await shownAs(a, (c) => c.id === m.id && c.mirror?.in === 'รอตรวจ');
  a.send({ t: 'tk.card.move', id: k.id, list: to.lists[0] });
  const here = await shownAs(a, (c) => c.id === m.id && c.mirror?.board === to.id);
  expect(here.mirror).toEqual({ card: k.id, board: to.id, list: to.lists[0], on: 'ภาพรวม', in: 'รอทำ' });
  a.send({ t: 'tk.label.del', id: label.id });
  a.send({ t: 'tk.field.del', id: field.id });
  await settle(a);
  expect(a.msgs.filter((x) => x.t === 'error')).toEqual([]);
});

it('keeps a card from people who may not see its board, and lets them do with the place what they may', async () => {
  const { cs, people, house } = await crew(3);
  const [a, b, c] = cs;
  const bee = people[1]!.uid;
  const secret = await kit(a, 'เงินเดือน');
  const team = await kit(a, 'ทีม', { members: [bee], vis: 'house' });
  await opened(b, team.id);
  await opened(c, team.id);
  const k = await card(a, secret.lists[0]!, 'ขึ้นเงินเดือนแพรว', {
    who: [people[0].uid],
    due: '2090-01-01',
    lbs: [secret.snap.labels[0]!.id],
  });
  const m = await mirror(a, k.id, team.lists[0]!);
  const nothing = {
    id: m.id,
    board: team.id,
    list: team.lists[0],
    title: '',
    pos: m.pos,
    who: [],
    lbs: [],
    start: '',
    due: '',
    done: false,
    hasDesc: false,
    ck: [0, 0],
    com: 0,
    att: [],
    cover: null,
    tpl: false,
    created: 0,
    active: 0,
    vals: {},
    mirror: {},
  };
  // told at once and read from the start: never a word of it, and not even that it changed
  expect(await shownAs(b, (x) => x.id === m.id)).toEqual(nothing);
  a.send({ t: 'tk.card.edit', id: k.id, desc: 'ลับมาก', title: 'ขึ้นเงินเดือนแพรว 10%' });
  await shownAs(a, (x) => x.id === m.id && x.title.endsWith('10%'));
  a.send({ t: 'tk.list.edit', id: secret.lists[0], name: 'รออนุมัติ' });
  await shownAs(a, (x) => x.id === m.id && x.mirror?.in === 'รออนุมัติ');
  await settle(b);
  expect(cardsSeen(b)).toEqual([]);
  expect((await opened(b, team.id)).cards).toEqual([nothing]);
  b.send({ t: 'tk.activity', board: team.id });
  const log = await b.next('tk.activity', (x) => x.board === team.id);
  expect(log.log.find((l) => l.kind === 'mirror.add')).toMatchObject({ data: { list: team.lists[0] } });
  expect(JSON.stringify([log, b.msgs])).not.toContain('เงินเดือน');
  expect(cardsSeen(c)).toEqual([nothing]);

  // nothing of the card can be read or changed through it
  for (const msg of [
    { t: 'tk.card.open', id: m.id },
    { t: 'tk.card.edit', id: m.id, title: 'แอบแก้' },
    { t: 'tk.card.copy', id: m.id, list: team.lists[1], title: 'แอบคัดลอก' },
    { t: 'tk.com.add', card: m.id, text: 'เห็นไหม' },
    { t: 'tk.card.mirror', id: k.id, list: team.lists[1] },
    { t: 'tk.card.mirror', id: m.id, list: team.lists[1] },
  ]) {
    b.send(msg);
    expect(await code(b)).toBe('tk_not_found');
  }
  // nor guessed from where it lands among cards with names of one's own
  const sorted = async (who: Client, by: 'title' | 'due') => {
    who.send({ t: 'tk.list.sort', id: team.lists[0], by });
    await settle(who);
    const { cards } = await opened(who, team.id);
    return cards.sort((x, y) => (x.pos < y.pos ? -1 : 1)).map((x) => x.id);
  };
  const low = await card(b, team.lists[0]!, 'กก', { due: '2089-01-01' });
  const high = await card(b, team.lists[0]!, 'ฮฮ', { due: '2091-01-01' });
  for (const by of ['title', 'due'] as const) expect(await sorted(b, by)).toEqual([low.id, high.id, m.id]);
  for (const by of ['title', 'due'] as const) expect(await sorted(a, by)).toEqual([low.id, m.id, high.id]);
  for (const x of [low, high]) b.send({ t: 'tk.card.archive', id: x.id });
  await settle(b);
  for (const x of cs) x.msgs.length = 0;
  // its place is the board's: a member moves it and takes it off, somebody who only looks on may not
  b.send({ t: 'tk.card.move', id: m.id, list: team.lists[3] });
  expect(await shownAs(b, (x) => x.list === team.lists[3])).toEqual({ ...nothing, list: team.lists[3] });
  expect((await shownAs(a, (x) => x.id === m.id && x.list === team.lists[3])).done).toBe(false);
  for (const t of ['tk.card.move', 'tk.card.archive']) {
    c.send({ t, id: m.id, list: team.lists[0] });
    expect(await code(c)).toBe('tk_not_member');
  }

  // seen from the moment the board lets them in, and gone again when it does not
  a.send({ t: 'tk.board.member', board: secret.id, uid: bee, role: 'member' });
  expect((await shownAs(b, (x) => x.id === m.id && !!x.title)).mirror?.on).toBe('เงินเดือน');
  a.send({ t: 'tk.board.member', board: secret.id, uid: bee, role: 'none' });
  expect(await shownAs(b, (x) => x.id === m.id && !x.title)).toEqual({ ...nothing, list: team.lists[3] });
  a.send({ t: 'tk.board.edit', board: secret.id, vis: 'house' });
  await shownAs(c, (x) => x.id === m.id && !!x.title);
  a.send({ t: 'tk.board.edit', board: secret.id, vis: 'members' });
  await shownAs(c, (x) => x.id === m.id && !x.title);

  // the row holds a place and nothing about anybody
  const [row] = await sql(
    house,
    'SELECT title, descr, by, due, done, pts, sprint, mirror FROM tk_cards WHERE id = ?',
    m.id,
  );
  expect(row).toEqual({ title: '', descr: '', by: '', due: '', done: 0, pts: null, sprint: null, mirror: k.id });
});

it('takes a mirror off its board and puts it back, and loses it only with the card', async () => {
  const { cs, house } = await crew(1);
  const [a] = cs;
  const from = await kit(a, 'ต้นทาง');
  const to = await kit(a, 'ปลายทาง');
  const k = await card(a, from.lists[0]!, 'ต้นฉบับ');
  const m = await mirror(a, k.id, to.lists[0]!);
  // off the board, by either of the messages for a card: the card stays, and there is nothing in the archive
  for (const t of ['tk.card.archive', 'tk.card.del']) {
    a.send({ t, id: m.id });
    expect(await goneCard(a, m.id)).toMatchObject({ board: to.id });
    a.send({ t: 'tk.archive', board: to.id });
    expect((await a.next('tk.archived')).cards).toEqual([]);
    a.send({ t: 'tk.card.restore', id: m.id });
    expect(await shownAs(a, (x) => x.id === m.id)).toEqual(m);
  }
  a.send({ t: 'tk.card.restore', id: m.id });
  expect(await code(a)).toBe('tk_bad_target');

  // the card goes to the archive and comes back: the mirror stays and says so
  a.msgs.length = 0;
  a.send({ t: 'tk.card.archive', id: k.id });
  expect((await shownAs(a, (x) => x.id === m.id)).mirror?.arch).toBe(true);
  a.send({ t: 'tk.card.mirror', id: k.id, list: to.lists[1] });
  expect(await code(a)).toBe('tk_bad_target');
  a.send({ t: 'tk.card.restore', id: k.id });
  expect((await shownAs(a, (x) => x.id === m.id)).mirror?.arch).toBeUndefined();
  a.send({ t: 'tk.list.archive', id: from.lists[0] });
  expect((await shownAs(a, (x) => x.id === m.id)).mirror?.arch).toBe(true);
  a.send({ t: 'tk.list.restore', id: from.lists[0] });
  expect((await shownAs(a, (x) => x.id === m.id)).mirror?.arch).toBeUndefined();

  // one that was taken off more than a day ago is cleared away with the next
  const old = await mirror(a, k.id, to.lists[1]!);
  const late = await mirror(a, k.id, to.lists[2]!);
  a.send({ t: 'tk.card.archive', id: old.id });
  await goneCard(a, old.id);
  await sql(house, 'UPDATE tk_cards SET arch = arch - ? WHERE id = ?', DAY + 1, old.id);
  a.send({ t: 'tk.card.archive', id: late.id });
  await goneCard(a, late.id);
  expect(await sql(house, 'SELECT id FROM tk_cards WHERE mirror = ? ORDER BY id', k.id)).toEqual([
    { id: m.id },
    { id: late.id },
  ]);

  // deleted for good, alone, with its column and with its board
  a.send({ t: 'tk.card.archive', id: k.id });
  a.send({ t: 'tk.card.del', id: k.id });
  await goneCard(a, m.id);
  const inList = await card(a, from.lists[1]!, 'ไปกับคอลัมน์');
  const one = await mirror(a, inList.id, to.lists[0]!);
  a.send({ t: 'tk.list.archive', id: from.lists[1] });
  a.send({ t: 'tk.list.del', id: from.lists[1] });
  await goneCard(a, one.id);
  const inBoard = await card(a, from.lists[2]!, 'ไปกับบอร์ด');
  const two = await mirror(a, inBoard.id, to.lists[0]!);
  a.send({ t: 'tk.board.del', board: from.id });
  await goneCard(a, two.id);
  expect(await sql(house, 'SELECT id FROM tk_cards')).toEqual([]);
});

it('counts a mirror in no number, starts no rule with it and leaves it out of files, search and sprints', async () => {
  const { cs, people, house } = await crew(1);
  const [a] = cs;
  const from = await kit(a, 'ต้นทาง');
  const to = await kit(a, 'รอบงาน', { kit: 'agile' });
  const [backlog, todo, doing, review, done] = to.lists as [number, number, number, number, number];
  for (const trig of [{ on: 'add' }, { on: 'move', to: done }])
    a.send({ t: 'tk.rule.add', board: to.id, name: 'บอก', trig, acts: [{ do: 'comment', text: 'กฎทำงาน' }] });
  a.send({ t: 'tk.rule.add', board: to.id, name: 'ปุ่ม', trig: { on: 'button' }, acts: [{ do: 'done', on: true }] });
  const button = (await a.next('tk.rule', (m) => m.rule.name === 'ปุ่ม')).rule;
  const k = await card(a, from.lists[0]!, 'ข.ไข่');
  const m = await mirror(a, k.id, todo);
  a.send({ t: 'tk.card.move', id: m.id, list: done });
  expect((await shownAs(a, (x) => x.id === m.id && x.list === done)).done).toBe(false);
  a.send({ t: 'tk.rule.run', id: button.id, card: m.id });
  expect(await code(a)).toBe('tk_bad_target');
  // a column that is now for finished work finishes its own cards alone
  const own = await card(a, review, 'ก.ไก่');
  await mirror(a, k.id, review);
  a.send({ t: 'tk.list.edit', id: review, stage: 'done' });
  await shownAs(a, (x) => x.id === own.id && x.done);
  a.send({ t: 'tk.sprint.start', id: to.snap.sprints![0]!.id, cards: [m.id] });
  await a.next('tk.sprint', (x) => x.sprint.state === 'on');
  await settle(a);
  expect(cardsSeen(a).filter((x) => x.mirror && (x.done || x.com || x.sprint !== undefined))).toEqual([]);
  expect(await sql(house, 'SELECT 1 FROM tk_comments WHERE card IN (?, ?)', k.id, m.id)).toEqual([]);

  // put in order with the rest of the column by what they show
  a.send({ t: 'tk.list.sort', id: review, by: 'title', dir: -1 });
  await settle(a);
  const order = await opened(a, to.id);
  const titles = (list: number, cards = order.cards) =>
    cards
      .filter((x) => x.list === list)
      .sort((x, y) => (x.pos < y.pos ? -1 : 1))
      .map((x) => `${x.title}${x.mirror ? '*' : ''}`);
  expect(titles(review)).toEqual(['ข.ไข่*', 'ก.ไก่']);

  a.send({ t: 'tk.search', q: 'ไข่' });
  expect((await a.next('tk.found')).hits.map((x) => x.id)).toEqual([k.id]);
  for (const format of ['csv', 'json']) {
    const res = await api(`/api/houses/${house}/tasks/boards/${to.id}/export?format=${format}`, {
      cookie: people[0].cookie,
    });
    const text = await res.text();
    expect(text).toContain('ก.ไก่');
    expect(text).not.toContain('ข.ไข่');
  }

  // a whole column: moved, copied and put in the archive, with no line in the history of the card it shows
  const lines = await sql(house, 'SELECT id FROM tk_log WHERE card = ?', k.id);
  a.send({ t: 'tk.list.clear', id: review, to: backlog });
  await shownAs(a, (x) => !!x.mirror && x.list === backlog);
  a.send({ t: 'tk.list.copy', id: backlog, name: 'สำเนา' });
  const { list } = await a.next('tk.list', (x) => x.list.name === 'สำเนา');
  expect((await shownAs(a, (x) => !!x.mirror && x.list === list.id)).mirror?.card).toBe(k.id);
  a.send({ t: 'tk.list.clear', id: list.id });
  await settle(a);
  a.send({ t: 'tk.archive', board: to.id });
  // (the board came with a card of its own in the backlog)
  expect((await a.next('tk.archived')).cards.map((x) => x.title)).toEqual(['ก.ไก่', expect.stringContaining('Sprint')]);
  expect(await sql(house, 'SELECT id FROM tk_log WHERE card = ?', k.id)).toEqual(lines);
  expect(await sql(house, 'SELECT id FROM tk_log WHERE card = ?', m.id)).toEqual([]);

  // a column sent to another board takes its mirrors along
  a.send({ t: 'tk.list.send', id: done, board: from.id });
  expect((await shownAs(a, (x) => x.id === m.id && x.board === from.id)).mirror).toEqual({
    card: k.id,
    board: from.id,
    list: from.lists[0],
    on: 'ต้นทาง',
    in: 'รอทำ',
  });
  expect(doing).toBeGreaterThan(0);
});

it('copies a board so that its mirrors show its own cards, and has an end to the places of a card', async () => {
  const { cs, people, house } = await crew(2);
  const [a, b] = cs;
  const far = await kit(a, 'อีกบอร์ด');
  const from = await kit(a, 'ต้นแบบ', { members: [people[1]!.uid] });
  const own = await card(a, from.lists[2]!, 'ของบอร์ดนี้');
  const other = await card(a, far.lists[0]!, 'ของอีกบอร์ด');
  await mirror(a, own.id, from.lists[0]!);
  // a mirror of a mirror shows the same card
  const again = await mirror(a, (await mirror(a, other.id, from.lists[1]!)).id, from.lists[3]!);
  expect(again.mirror).toMatchObject({ card: other.id, on: 'อีกบอร์ด' });

  a.send({ t: 'tk.board.copy', from: from.id, name: 'สำเนา', cards: true, ref: 'x' });
  const { board } = await a.next('tk.board.created', (m) => m.ref === 'x');
  const cards = (await opened(a, board)).cards;
  const copy = cards.find((c) => !c.mirror)!;
  expect(copy).toMatchObject({ title: 'ของบอร์ดนี้' });
  expect(copy.id).not.toBe(own.id);
  expect(cards.flatMap((c) => c.mirror?.card ?? []).sort((x, y) => x - y)).toEqual([other.id, other.id, copy.id]);
  // somebody who may not see a card does not take a place for it to a board of theirs
  await opened(b, from.id);
  b.send({ t: 'tk.board.copy', from: from.id, name: 'ของแพรว', cards: true, ref: 'y' });
  const theirs = (await opened(b, (await b.next('tk.board.created', (m) => m.ref === 'y')).board)).cards;
  expect(theirs.map((c) => c.title)).toEqual(['ของบอร์ดนี้', 'ของบอร์ดนี้']);

  await sql(
    house,
    `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ?)
     INSERT INTO tk_cards(board, list, title, pos, mirror, created, active) SELECT ?, ?, '', 'a' || i, ?, 1, 1 FROM n`,
    TK_MAX_MIRRORS,
    far.id,
    far.lists[1]!,
    own.id,
  );
  a.send({ t: 'tk.card.mirror', id: own.id, list: far.lists[1] });
  expect(await code(a)).toBe('tk_limit');
  for (const [msg, err] of [
    [{ id: 999_999, list: far.lists[0] }, 'tk_not_found'],
    [{ id: other.id, list: 999_999 }, 'tk_bad_target'],
  ] as const) {
    a.send({ t: 'tk.card.mirror', ...msg });
    expect(await code(a)).toBe(err);
  }
  // it stays on its board: the card is what moves to another one
  a.send({ t: 'tk.card.move', id: again.id, list: far.lists[0] });
  expect(await code(a)).toBe('tk_bad_target');
});

it('adds the column to a house stored before it, twice without harm', async () => {
  const { cs, house } = await crew(1);
  const [a] = cs;
  const { lists } = await kit(a);
  const k = await card(a, lists[0]!, 'มีมาก่อน');
  await runInDurableObject(env.SPACE.get(env.SPACE.idFromName(house)), (_o: SpaceDO, s) => {
    const db = s.storage.sql;
    db.exec('DROP INDEX tk_cards_mirror');
    db.exec('ALTER TABLE tk_cards DROP COLUMN mirror');
    setSchemaBefore(db, 'taskMirrors');
    migrateHouse(s.storage);
    migrateHouse(s.storage);
    taskMirrorSchema(db);
    expect(db.exec('SELECT title, mirror FROM tk_cards').one()).toEqual({ title: 'มีมาก่อน', mirror: null });
    // both ways of asking for the mirrors of a card use the index
    for (const q of [
      'SELECT id, board FROM tk_cards WHERE mirror IN (?, ?) AND arch IS NULL',
      'DELETE FROM tk_cards WHERE id = ?1 OR mirror = ?2',
    ])
      expect(JSON.stringify(db.exec(`EXPLAIN QUERY PLAN ${q}`, 1, 2).toArray())).toContain('tk_cards_mirror');
  });
  expect((await mirror(a, k.id, lists[1]!)).title).toBe('มีมาก่อน');
});
