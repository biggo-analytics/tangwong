import { env, runInDurableObject, SELF } from 'cloudflare:test';
import { TK_ACTIVITY_PAGE, TK_MAX_LINKS, TK_MAX_PROJECTS, TK_MAX_PROJECTS_PER_PERSON } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import type { SpaceDO } from '../src/space-do';
import { migrateHouse } from '../src/space-schema';
import { taskMoreSchema } from '../src/task-schema';
import { api, ORIGIN, setSchemaBefore } from './helpers';
import { type Client, card, code, crew, kit, scan, settle, sql, wake } from './task-helpers';

it('shows a project to those who see one of its boards, with progress from the boards each of them sees', async () => {
  const { cs, people, house } = await crew(3);
  const [a, b, c] = cs;
  a.send({ t: 'tk.project.add', name: 'เปิดตัวลับ', desc: 'ไตรมาสหน้า', start: '2030-01-01', due: '2030-03-31', ref: 'p' });
  const { id } = await a.next('tk.project.created', (m) => m.ref === 'p');
  expect((await a.next('tk.boards', (m) => !!m.projects)).projects).toEqual([
    { id, name: 'เปิดตัวลับ', desc: 'ไตรมาสหน้า', color: '', start: '2030-01-01', due: '2030-03-31', mine: true },
  ]);
  const open = await kit(a, 'หน้าเว็บ', { project: id, members: [people[1]!.uid] });
  const hidden = await kit(a, 'งบ', { project: id });
  await card(a, hidden.lists[3]!, 'จ่ายแล้ว');
  b.send({ t: 'tk.boards' });
  const seen = await b.next('tk.boards', (m) => !!m.projects && m.boards.length === 1);
  expect(seen.projects).toEqual([expect.objectContaining({ id, mine: false })]);
  expect(seen.boards.map((x) => x.project)).toEqual([id]);
  c.send({ t: 'tk.boards' });
  expect((await c.next('tk.boards', (m) => !m.projects)).boards).toEqual([]);
  // the numbers of a finished card are on the board that has it
  a.send({ t: 'tk.boards' });
  const mine = await a.next('tk.boards', (m) => m.boards.some((x) => x.done === 1));
  expect(mine.boards.find((x) => x.id === hidden.id)).toMatchObject({ cards: 1, done: 1 });

  // a member of a board in it may put a board of their own there, not change it; a stranger may do neither
  await kit(b, 'ของแพรว', { project: id });
  b.send({ t: 'tk.project.edit', id, name: 'ชื่อใหม่' });
  expect(await code(b)).toBe('tk_not_allowed');
  c.send({ t: 'tk.project.edit', id, name: 'แอบแก้' });
  expect(await code(c)).toBe('tk_not_found');
  c.send({ t: 'tk.board.add', name: 'แอบเข้า', project: id });
  expect(await code(c)).toBe('tk_bad_target');
  const own = await kit(c, 'ของบอย');
  c.send({ t: 'tk.board.edit', board: own.id, project: id });
  expect(await code(c)).toBe('tk_bad_target');
  c.send({ t: 'tk.board.copy', from: own.id, name: 'x', project: id });
  expect(await code(c)).toBe('tk_bad_target');

  // dates the right way round, closed and opened, and gone without its boards
  a.send({ t: 'tk.project.edit', id, due: '2029-01-01' });
  expect(await code(a)).toBe('tk_bad_target');
  a.send({ t: 'tk.project.add', name: 'x', start: '2030-02-01', due: '2030-01-01' });
  expect(await code(a)).toBe('tk_bad_target');
  a.send({ t: 'tk.project.edit', id, closed: true, color: '#2c9d6a', start: '' });
  const shut = await a.next('tk.boards', (m) => !!m.projects?.[0]?.closed);
  expect(shut.projects![0]).toMatchObject({ color: '#2c9d6a', start: '', due: '2030-03-31' });
  a.send({ t: 'tk.project.edit', id, closed: false });
  await a.next('tk.boards', (m) => !!m.projects && !m.projects[0]!.closed);
  a.send({ t: 'tk.board.edit', board: hidden.id, project: null });
  await a.next('tk.boards', (m) => m.boards.some((x) => x.id === hidden.id && !x.project));
  a.send({ t: 'tk.project.del', id });
  await a.next('tk.boards', (m) => !m.projects && m.boards.length === 2);
  expect(await sql(house, 'SELECT id FROM tk_boards WHERE project IS NOT NULL')).toEqual([]);
  expect(open.id).toBeGreaterThan(0);
  a.send({ t: 'tk.project.del', id });
  expect(await code(a)).toBe('tk_not_found');
  await sql(
    house,
    `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 30)
     INSERT INTO tk_projects(name, by, at) SELECT 'x', ?, 1 FROM n`,
    people[1]!.uid,
  );
  a.send({ t: 'tk.project.add', name: 'เกิน' });
  expect(await code(a)).toBe('tk_limit');
});

it('is changed by who made it, whom they made an admin, and who runs the house, not by who puts a board in it', async () => {
  const { cs, people, house } = await crew(3);
  const [owner, maker, other] = cs;
  const third = people[2]!.uid;
  maker.send({ t: 'tk.project.add', name: 'โครงการของแพรว', ref: 'p' });
  const { id } = await maker.next('tk.project.created', (m) => m.ref === 'p');
  const { id: board } = await kit(maker, 'บอร์ดของแพรว', { vis: 'house', project: id });
  await kit(other, 'บอร์ดของบอย', { project: id });
  const mine = async (c: Client) => {
    c.msgs.length = 0;
    c.send({ t: 'tk.boards' });
    return (await c.next('tk.boards')).projects?.[0]?.mine;
  };
  const rename = async (c: Client, name: string) => {
    c.send({ t: 'tk.project.edit', id, name });
    await c.next('tk.boards', (m) => m.projects?.[0]?.name === name);
  };
  expect(await mine(other)).toBe(false);
  for (const m of [
    { t: 'tk.project.edit', id, name: 'ของบอย' },
    { t: 'tk.project.edit', id, closed: true },
    { t: 'tk.project.del', id },
  ]) {
    other.send(m);
    expect(await code(other)).toBe('tk_not_allowed');
  }
  expect(await mine(owner)).toBe(true);
  await rename(owner, 'เจ้าบ้านแก้');
  maker.send({ t: 'tk.board.member', board, uid: third, role: 'admin' });
  await other.next('tk.boards', (m) => m.projects?.[0]?.mine === true);
  await rename(other, 'คนที่แพรวตั้งแก้');
  maker.send({ t: 'tk.board.member', board, uid: third, role: 'member' });
  await other.next('tk.boards', (m) => m.projects?.[0]?.mine === false);
  // with its maker gone, whoever runs a board in it looks after it
  await api(`/api/houses/${house}/members/${people[1]!.uid}/kick`, { body: {}, cookie: people[0].cookie });
  expect(await mine(other)).toBe(true);
  await rename(other, 'บอยดูแลต่อ');
});

it('leaves room for the projects of the others', async () => {
  const { cs, people, house } = await crew(2);
  const [owner, member] = cs;
  await sql(
    house,
    `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ${TK_MAX_PROJECTS_PER_PERSON})
     INSERT INTO tk_projects(name, by, at) SELECT 'x', ?, 1 FROM n`,
    people[1]!.uid,
  );
  member.send({ t: 'tk.project.add', name: 'เกิน' });
  expect(await code(member)).toBe('tk_limit');
  owner.send({ t: 'tk.project.add', name: 'ของบ้าน', ref: 'o' });
  await owner.next('tk.project.created', (m) => m.ref === 'o');
});

it('closes a board for everyone: off other lists, nothing changes on it, nothing is due, and it opens again', async () => {
  const { cs, people, house } = await crew(3);
  const [a, b, c] = cs;
  const bee = people[1]!.uid;
  const { id, lists } = await kit(a, 'ปิดได้', { vis: 'house', members: [bee] });
  const k = await card(a, lists[0]!, 'ครบกำหนดปี 2090', { due: '2090-01-01', who: [bee] });
  a.send({ t: 'tk.check.add', card: k.id, title: 'x' });
  await a.next('tk.card', (m) => m.card.id === k.id);
  b.send({ t: 'tk.open', board: id });
  await b.next('tk.board');
  b.send({ t: 'tk.board.close', board: id, on: true });
  expect(await code(b)).toBe('tk_not_allowed');
  expect(await wake(house)).toBeGreaterThan(0);
  a.send({ t: 'tk.board.close', board: id, on: true });
  expect((await b.next('tk.board', (m) => !!m.board.closed)).cards).toHaveLength(1);
  expect(await wake(house)).toBe(0);
  c.send({ t: 'tk.boards' });
  expect((await c.next('tk.boards', (m) => !m.boards.length)).boards).toEqual([]);
  for (const m of [
    { t: 'tk.card.add', list: lists[0], title: 'x' },
    { t: 'tk.card.edit', id: k.id, title: 'x' },
    { t: 'tk.com.add', card: k.id, text: 'x' },
    { t: 'tk.board.edit', board: id, name: 'x' },
    { t: 'tk.list.add', board: id, name: 'x' },
    { t: 'tk.list.watch', id: lists[0], on: true },
  ]) {
    a.send(m);
    expect(await code(a)).toBe('tk_closed');
  }
  const upload = await SELF.fetch(`${ORIGIN}/api/houses/${house}/task-files?board=${id}&name=a.txt&type=text%2Fplain`, {
    method: 'POST',
    headers: { Cookie: people[0].cookie, Origin: ORIGIN, 'Content-Type': 'application/octet-stream' },
    body: 'x',
  });
  expect(upload.status).toBe(403);
  a.send({ t: 'tk.search', q: 'ครบกำหนด' });
  expect((await a.next('tk.found')).hits).toEqual([]);
  a.send({ t: 'tk.board.close', board: id, on: false });
  await b.next('tk.board', (m) => !m.board.closed);
  await card(b, lists[0]!, 'กลับมาแล้ว');
  // gone boards and strangers
  c.send({ t: 'tk.board.close', board: 999_999, on: true });
  expect(await code(c)).toBe('tk_not_found');
});

it('keeps stars and watches to the person who set them, and tells a watcher of what is new', async () => {
  const { cs, people, house } = await crew(2);
  const [a, b] = cs;
  const { id, lists } = await kit(a, 'ติดตาม', { members: [people[1]!.uid] });
  const [todo, doing] = lists as [number, number];
  b.send({ t: 'tk.open', board: id });
  await b.next('tk.board');
  b.send({ t: 'tk.board.star', board: id, on: true });
  await b.next('tk.boards', (m) => m.boards.some((x) => x.star));
  a.send({ t: 'tk.boards' });
  await settle(a);
  expect(a.msgs.some((m) => m.t === 'tk.boards' && m.boards.some((x) => x.star))).toBe(false);
  b.send({ t: 'tk.board.star', board: id, on: false });
  await b.next('tk.boards', (m) => !m.boards.some((x) => x.star));
  b.send({ t: 'tk.board.star', board: 999_999, on: true });
  expect(await code(b)).toBe('tk_not_found');

  b.send({ t: 'tk.list.watch', id: doing, on: true });
  expect((await b.next('tk.list.watching')).ids).toEqual([doing]);
  const k = await card(a, todo, 'ยังไม่เกี่ยว');
  a.send({ t: 'tk.card.move', id: k.id, list: doing });
  const n = await b.next('tk.notices', (m) => (m.fresh?.length ?? 0) > 0);
  expect(n.fresh).toEqual([expect.objectContaining({ kind: 'update', ev: 'move', card: k.id })]);
  const fresh = await card(a, doing, 'ใบใหม่');
  const n2 = await b.next('tk.notices', (m) => m.fresh?.[0]?.card === fresh.id);
  expect(n2.fresh![0]).toMatchObject({ ev: 'new' });
  expect(n2.items[0]).toMatchObject({ ev: 'new' });
  b.send({ t: 'tk.open', board: id });
  expect((await b.next('tk.board')).listWatch).toEqual([doing]);
  b.send({ t: 'tk.list.watch', id: doing, on: false });
  expect((await b.next('tk.list.watching')).ids).toEqual([]);
  // the whole board: a new card is news too (it was promised and never came)
  b.send({ t: 'tk.board.watch', board: id, on: true });
  await b.next('tk.boards', (m) => m.boards.some((x) => x.watch));
  const wide = await card(a, todo, 'ทั้งบอร์ด');
  await b.next('tk.notices', (m) => m.fresh?.[0]?.card === wide.id);
  expect(await sql(house, 'SELECT uid FROM tk_list_watch')).toEqual([]);
});

it('votes, adds links, and orders checklists', async () => {
  const { cs, people, house } = await crew(2);
  const [a, b] = cs;
  const { id, lists } = await kit(a, 'โหวต', { members: [people[1]!.uid] });
  const k = await card(a, lists[0]!, 'ไปเที่ยวไหนดี');
  b.send({ t: 'tk.card.open', id: k.id });
  await b.next('tk.detail');
  a.send({ t: 'tk.card.vote', id: k.id, on: true });
  a.send({ t: 'tk.card.vote', id: k.id, on: true });
  b.send({ t: 'tk.card.vote', id: k.id, on: true });
  await a.next('tk.card', (m) => m.card.votes === 2);
  const voted = await b.next('tk.detail', (m) => m.votes?.length === 2);
  expect([...voted.votes!].sort()).toEqual(people.map((p) => p.uid).sort());
  b.send({ t: 'tk.card.vote', id: k.id, on: false });
  await a.next('tk.card', (m) => m.card.votes === 1);

  a.send({ t: 'tk.link.add', card: k.id, url: 'https://example.com/map', name: 'แผนที่' });
  const link = (await b.next('tk.detail', (m) => !!m.links)).links![0]!;
  expect(link).toMatchObject({ url: 'https://example.com/map', name: 'แผนที่', uid: people[0].uid });
  expect((await a.next('tk.card', (m) => m.card.links === 1)).card.active).toBeGreaterThan(0);
  b.send({ t: 'tk.link.edit', id: link.id, name: 'แผนที่ใหม่' });
  await b.next('tk.detail', (m) => m.links?.[0]?.name === 'แผนที่ใหม่');
  // a copy of the card brings its links
  a.send({ t: 'tk.card.copy', id: k.id, title: 'สำเนา', with: { files: true } });
  expect((await a.next('tk.card', (m) => m.card.title === 'สำเนา')).card.links).toBe(1);
  b.send({ t: 'tk.link.del', id: link.id });
  await b.next('tk.detail', (m) => !m.links);
  b.send({ t: 'tk.link.del', id: link.id });
  expect(await code(b)).toBe('tk_not_found');

  for (const title of ['หนึ่ง', 'สอง', 'สาม']) a.send({ t: 'tk.check.add', card: k.id, title });
  const checks = (await b.next('tk.detail', (m) => m.checks.length === 3)).checks;
  a.send({ t: 'tk.check.move', id: checks[2]!.id, after: null });
  expect((await b.next('tk.detail', (m) => m.checks[0]?.title === 'สาม')).checks.map((x) => x.title)).toEqual([
    'สาม',
    'หนึ่ง',
    'สอง',
  ]);
  a.send({ t: 'tk.check.move', id: 999_999, after: null });
  expect(await code(a)).toBe('tk_not_found');
  await sql(
    house,
    `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ${TK_MAX_LINKS})
     INSERT INTO tk_links(card, url, name, uid, at) SELECT ?, 'https://example.com', '', '', 1 FROM n`,
    k.id,
  );
  a.send({ t: 'tk.link.add', card: k.id, url: 'https://example.com/x' });
  expect(await code(a)).toBe('tk_limit');
  expect(id).toBeGreaterThan(0);
});

it('pages through the history of a board, with the titles of its cards and the names of those who left', async () => {
  const { cs, people, house } = await crew(3);
  const [a, b, c] = cs;
  const { id, lists } = await kit(a, 'ประวัติ', { members: [people[1]!.uid], kit: 'blank' });
  a.send({ t: 'tk.list.add', board: id, name: 'รอทำ' });
  const list = (await a.next('tk.list')).list.id;
  b.send({ t: 'tk.open', board: id });
  await b.next('tk.board');
  const k = await card(b, list, 'ของแพรว');
  await sql(
    house,
    `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ${TK_ACTIVITY_PAGE})
     INSERT INTO tk_log(board, card, uid, kind, at) SELECT ?, ?, 'x', 'card.desc', i FROM n`,
    id,
    k.id,
  );
  a.send({ t: 'tk.activity', board: id });
  const first = await a.next('tk.activity');
  expect(first.log).toHaveLength(TK_ACTIVITY_PAGE);
  expect(first).toMatchObject({ more: true, cards: { [k.id]: 'ของแพรว' } });
  expect(first.older).toBeUndefined();
  const removed = await api(`/api/houses/${house}/members/${people[1]!.uid}/kick`, {
    body: {},
    cookie: people[0].cookie,
  });
  expect(removed.status).toBe(200);
  a.send({ t: 'tk.activity', board: id, before: first.log.at(-1)!.id });
  const rest = await a.next('tk.activity');
  expect(rest).toMatchObject({ more: false, older: true });
  expect(rest.log.map((l) => l.kind)).toEqual(['card.add', 'list.add', 'board.add']);
  expect(rest.log[2]!.card).toBeUndefined();
  expect(rest.former).toEqual({ [people[1]!.uid]: 'แพรว' });
  c.send({ t: 'tk.activity', board: id });
  expect(await code(c)).toBe('tk_not_found');
  expect(lists).toEqual([]);
});

it('moves a column with its cards, labels and matching fields to another board', async () => {
  const { cs, people, house } = await crew(2);
  const [a, b] = cs;
  const from = await kit(a, 'ต้นทาง', { kit: 'agile', members: [people[1]!.uid] });
  const to = await kit(a, 'ปลายทาง', { kit: 'agile' });
  const [, todo] = from.lists as [number, number];
  const field = from.snap.fields[0]!.id;
  const spike = from.snap.labels.find((l) => l.name === 'Spike')!.id;
  a.send({ t: 'tk.label.add', board: from.id, name: 'เฉพาะที่นี่', color: '#14a3a3' });
  const only = (await a.next('tk.label')).label.id;
  const k = await card(a, todo, 'ย้ายไปด้วย', { who: [people[1]!.uid], lbs: [spike, only], pts: 3 });
  a.send({ t: 'tk.val.set', card: k.id, field, value: 'สูง' });
  await a.next('tk.card', (m) => m.card.vals[String(field)] === 'สูง');
  const old = await card(a, todo, 'เก็บไว้ก่อน');
  a.send({ t: 'tk.card.archive', id: old.id });
  await a.next('tk.gone', (m) => m.kind === 'card' && m.id === old.id);
  // a member of the first board who is not its admin, and a board they are not on
  b.send({ t: 'tk.list.send', id: todo, board: to.id });
  expect(await code(b)).toBe('tk_not_found');
  a.send({ t: 'tk.list.send', id: todo, board: from.id });
  expect(await code(a)).toBe('tk_bad_target');
  a.send({ t: 'tk.list.send', id: todo, board: to.id });
  await a.next('tk.gone', (m) => m.kind === 'list' && m.id === todo);
  await a.next('tk.gone', (m) => m.kind === 'card' && m.id === k.id && m.board === from.id);
  expect((await a.next('tk.list', (m) => m.list.id === todo)).list).toMatchObject({ board: to.id, stage: 'todo' });
  // the label made for it there comes first, so that the card can show it
  const label = (await a.next('tk.label', (m) => m.label.board === to.id)).label;
  const moved = (await a.next('tk.card', (m) => m.card.id === k.id && m.card.board === to.id)).card;
  expect(moved).toMatchObject({ who: [], pts: 3 });
  expect(moved.lbs).toContain(label.id);
  // work in hand there too: it joins the sprint of that board
  expect(moved.sprint).toBe(to.snap.sprints![0]!.id);
  const names = await sql<{ name: string; board: number }>(
    house,
    'SELECT l.name, l.board FROM tk_card_labels x JOIN tk_labels l ON l.id = x.label WHERE x.card = ? ORDER BY l.id',
    k.id,
  );
  expect(names).toEqual([
    { name: 'Spike', board: to.id },
    { name: 'เฉพาะที่นี่', board: to.id },
  ]);
  expect(Object.values(moved.vals)).toEqual(['สูง']);
  // what was archived stays where its people can find it, and comes back there
  a.send({ t: 'tk.card.restore', id: old.id });
  expect((await a.next('tk.card', (m) => m.card.id === old.id)).card).toMatchObject({
    board: from.id,
    list: from.lists[0],
  });
});

it('keeps the archived cards of a board whose columns all went to another one', async () => {
  const { cs, people, house } = await crew(2);
  const [a, b] = cs;
  const from = await kit(a, 'เก่า', { kit: 'retro' });
  const to = await kit(a, 'รวม', { kit: 'kanban', members: [people[1]!.uid] });
  const old = await card(a, from.lists[0]!, 'เก็บไว้ดู');
  a.send({ t: 'tk.com.add', card: old.id, text: 'ประวัติ' });
  await a.next('tk.card', (m) => m.card.com === 1);
  a.send({ t: 'tk.card.archive', id: old.id });
  await a.next('tk.gone', (m) => m.kind === 'card');
  for (const id of from.lists) {
    a.send({ t: 'tk.list.send', id, board: to.id });
    await a.next('tk.gone', (m) => m.kind === 'list' && m.id === id);
  }
  a.send({ t: 'tk.board.member', board: to.id, uid: people[1]!.uid, role: 'admin' });
  await b.next('tk.boards', (m) => m.boards.some((x) => x.id === to.id && x.role === 'admin'));
  // an admin of the other board, who does not see the first one, deletes what came to theirs
  b.send({ t: 'tk.open', board: to.id });
  await b.next('tk.board');
  for (const id of from.lists) {
    b.send({ t: 'tk.list.archive', id });
    await b.next('tk.gone', (m) => m.kind === 'list' && m.id === id);
    b.send({ t: 'tk.list.del', id });
    await b.next('tk.gone', (m) => m.kind === 'list' && m.id === id);
  }
  await settle(b);
  expect(await sql(house, 'SELECT card FROM tk_comments')).toEqual([{ card: old.id }]);
  a.send({ t: 'tk.list.add', board: from.id, name: 'เริ่มใหม่' });
  const list = (await a.next('tk.list', (m) => m.list.name === 'เริ่มใหม่')).list.id;
  a.send({ t: 'tk.card.restore', id: old.id });
  expect((await a.next('tk.card', (m) => m.card.id === old.id)).card).toMatchObject({ board: from.id, list });
});

it('drops the projects nobody can see any more, so that they do not fill the house', async () => {
  const { cs, people, house } = await crew(2);
  const [a, b] = cs;
  for (const name of ['ว่าง', 'มีบอร์ด']) {
    b.send({ t: 'tk.project.add', name, ref: name });
    await b.next('tk.project.created', (m) => m.ref === name);
  }
  const [, full] = await sql<{ id: number }>(house, 'SELECT id FROM tk_projects ORDER BY id');
  await kit(b, 'ของทุกคน', { vis: 'house', project: full!.id, members: [people[0].uid] });
  const left = await api(`/api/houses/${house}/leave`, { body: {}, cookie: people[1]!.cookie });
  expect(left.status).toBe(200);
  expect(await sql(house, 'SELECT name FROM tk_projects')).toEqual([{ name: 'มีบอร์ด' }]);
  // the ones left behind before this was done make room when the house is full
  await sql(
    house,
    `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ?)
     INSERT INTO tk_projects(name, by, at) SELECT 'ค้าง', '', 1 FROM n`,
    TK_MAX_PROJECTS,
  );
  a.send({ t: 'tk.project.add', name: 'ของต้น', ref: 'x' });
  await a.next('tk.project.created', (m) => m.ref === 'x');
  expect(await sql(house, 'SELECT name FROM tk_projects ORDER BY id')).toEqual([{ name: 'มีบอร์ด' }, { name: 'ของต้น' }]);
});

it('adds the tables and columns to a house stored before them, twice without harm, and dates finished cards', async () => {
  const { cs, house } = await crew(1);
  const [a] = cs;
  const { lists } = await kit(a);
  const k = await card(a, lists[3]!, 'เสร็จมานาน');
  await runInDurableObject(env.SPACE.get(env.SPACE.idFromName(house)), (_o: SpaceDO, s) => {
    const db = s.storage.sql;
    for (const t of ['projects', 'sprints', 'rules', 'stars', 'links', 'votes', 'list_watch'])
      db.exec(`DROP TABLE tk_${t}`);
    db.exec('DROP INDEX tk_cards_sprint');
    db.exec('ALTER TABLE tk_cards DROP COLUMN sprint');
    db.exec('UPDATE tk_cards SET done_at = NULL, active = 77');
    setSchemaBefore(db, 'taskMore');
    migrateHouse(s.storage);
    migrateHouse(s.storage);
    taskMoreSchema(db);
    expect(db.exec('SELECT done_at, sprint FROM tk_cards WHERE id = ?', k.id).one()).toEqual({
      done_at: 77,
      sprint: null,
    });
  });
  const tables = await sql<{ name: string }>(
    house,
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE 'tk_%'",
  );
  expect(tables).toHaveLength(29);
  await scan(house);
});

it('forgets a person everywhere it wrote them down, and keeps the links they added without their name', async () => {
  const { cs, people, house } = await crew(2);
  const [a, b] = cs;
  const bee = people[1]!;
  const { id, lists } = await kit(a, 'ลืมฉัน', { members: [bee.uid] });
  b.send({ t: 'tk.open', board: id });
  await b.next('tk.board');
  const k = await card(a, lists[0]!, 'มีลิงก์');
  b.send({ t: 'tk.link.add', card: k.id, url: 'https://example.com/a' });
  await b.next('tk.card', (m) => m.card.links === 1);
  b.send({ t: 'tk.card.vote', id: k.id, on: true });
  await b.next('tk.card', (m) => m.card.votes === 1);
  b.send({ t: 'tk.board.star', board: id, on: true });
  await b.next('tk.boards', (m) => m.boards.some((x) => x.star));
  b.send({ t: 'tk.list.watch', id: lists[0], on: true });
  await b.next('tk.list.watching');
  b.send({ t: 'tk.project.add', name: 'ของแพรว' });
  await b.next('tk.project.created');
  a.send({
    t: 'tk.rule.add',
    board: id,
    name: 'ให้แพรว',
    trig: { on: 'button' },
    acts: [
      { do: 'who', uid: bee.uid, on: true },
      { do: 'done', on: true },
    ],
  });
  await a.next('tk.rule');
  await runInDurableObject(env.SPACE.get(env.SPACE.idFromName(house)), (o: SpaceDO) => {
    const tasks = (o as unknown as { tasks(): { leave(u: string, n: string): void; erase(u: string): void } }).tasks();
    tasks.leave(bee.uid, 'แพรว');
    tasks.erase(bee.uid);
  });
  expect(await sql(house, 'SELECT uid FROM tk_links')).toEqual([{ uid: '' }]);
  expect(await sql(house, 'SELECT by FROM tk_projects')).toEqual([{ by: '' }]);
  const found = await sql<{ name: string }>(
    house,
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE 'tk_%'",
  );
  for (const { name } of found) {
    const rows = await sql(house, `SELECT * FROM ${name}`);
    expect([name, JSON.stringify(rows).includes(bee.uid)]).toEqual([name, false]);
  }
});
