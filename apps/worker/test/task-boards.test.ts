import { env, runInDurableObject } from 'cloudflare:test';
import type { SpaceServerMsg, TkBoardSummary } from '@tangwong/protocol';
import { expect, it, vi } from 'vitest';
import type { SpaceDO } from '../src/space-do';
import { migrateHouse } from '../src/space-schema';
import { between, spread } from '../src/tasks';
import { api, connect, inviteAndJoin, newHouse, setSchemaBefore, signup, waitFor } from './helpers';

type M = SpaceServerMsg;
type Card = Extract<M, { t: 'tk.card' }>['card'];

const stub = (id: string) => env.SPACE.get(env.SPACE.idFromName(id));
const sql = <T>(id: string, q: string, ...a: (string | number)[]) =>
  runInDurableObject(stub(id), (_o, s) => s.storage.sql.exec(q, ...a).toArray() as T[]);

let people4: Awaited<ReturnType<typeof signup>>[] | undefined;

async function crew(n = 3) {
  // the same four people in every house, so the file stays under the sign-up rate limit
  people4 ??= [await signup('ต้น'), await signup('แพรว'), await signup('บอย'), await signup('มด')];
  const people = people4.slice(0, n);
  const house = await newHouse(people[0]!.cookie, 'บ้านงาน');
  for (const p of people.slice(1)) await inviteAndJoin(people[0]!.cookie, p.cookie, house.id);
  const path = `/api/houses/${house.id}/ws`;
  const cs = [];
  for (const p of people) {
    const c = await connect<M>(path, p.cookie);
    await c.next('welcome');
    cs.push(c);
  }
  return { people, cs, house, path };
}
type Client = Awaited<ReturnType<typeof crew>>['cs'][number];

/** A board with one list, opened by its maker: the ids a test needs. */
async function board(c: Client, name = 'งานทีม', over: Record<string, unknown> = {}) {
  c.send({ t: 'tk.board.add', name, ...over });
  const list = await c.next('tk.boards', (m) => m.boards.some((b) => b.name === name));
  const id = list.boards.find((b) => b.name === name)!.id;
  c.send({ t: 'tk.open', board: id });
  await c.next('tk.board');
  c.send({ t: 'tk.list.add', board: id, name: 'รอทำ' });
  const l1 = (await c.next('tk.list')).list;
  c.send({ t: 'tk.list.add', board: id, name: 'เสร็จ', after: l1.id });
  const l2 = (await c.next('tk.list')).list;
  return { id, l1: l1.id, l2: l2.id };
}

async function card(c: Client, list: number, title: string, extra: Record<string, unknown> = {}): Promise<Card> {
  c.send({ t: 'tk.card.add', list, title, ...extra });
  return (await c.next('tk.card', (m) => m.card.title === title)).card;
}

it('creates every starting list in order before a member opens the new board and keeps legacy boards empty', async () => {
  const { people, cs } = await crew(2);
  const [a, b] = cs as [Client, Client];
  const initialLists = ['รอทำ', 'กำลังทำ', 'รอตรวจ', 'เสร็จแล้ว'];
  a.send({ t: 'tk.board.add', name: 'งาน', ref: 'a', members: [people[1]!.uid], initialLists });
  const { board: id } = await a.next('tk.board.created', (m) => m.ref === 'a' && !!m.listsCreated);
  b.send({ t: 'tk.open', board: id });
  const state = await b.next('tk.board', (m) => m.board.id === id);
  expect(state.lists.map((l) => l.name)).toEqual(initialLists);
  a.send({ t: 'tk.board.add', name: 'ว่าง', ref: 'b' });
  const empty = await a.next('tk.board.created', (m) => m.ref === 'b');
  expect(empty.listsCreated).toBeUndefined();
  a.send({ t: 'tk.open', board: empty.board });
  expect((await a.next('tk.board', (m) => m.board.id === empty.board)).lists).toEqual([]);
});

it('orders keys between neighbours and spreads a crowded set (pure)', () => {
  let a = between('', null);
  const b = between(a, null);
  expect(a < b).toBe(true);
  const mid = between(a, b);
  expect(a < mid && mid < b).toBe(true);
  // always inserting right after the first one makes keys longer, never equal or out of order
  let hi = b;
  for (let i = 0; i < 60; i++) {
    const k = between(a, hi);
    expect(a < k && k < hi).toBe(true);
    hi = k;
  }
  expect(hi.length).toBeGreaterThan(5);
  expect(hi.endsWith('0')).toBe(false);
  const keys = spread(500);
  expect([...keys].sort()).toEqual(keys);
  expect(new Set(keys).size).toBe(500);
  expect(keys.every((k) => k.length === 3 && !k.endsWith('0'))).toBe(true);
  a = keys[0]!;
  expect(between('', keys[0]!) < keys[0]!).toBe(true);
});

it('shows a members-only board to its members alone, and a house board to everyone who can join it', async () => {
  const { people, cs } = await crew();
  const [a, b, c] = cs as [Client, Client, Client];
  const { id } = await board(a, 'ลับเฉพาะ', { members: [people[1]!.uid] });
  // the member sees it, the outsider (even the owner's own other tab would, but this is another person) does not
  b.send({ t: 'tk.boards' });
  expect((await b.next('tk.boards')).boards.map((x) => x.name)).toContain('ลับเฉพาะ');
  c.send({ t: 'tk.boards' });
  expect((await c.next('tk.boards')).boards).toEqual([]);
  c.send({ t: 'tk.open', board: id });
  expect((await c.next('error')).code).toBe('tk_not_found');
  c.send({ t: 'tk.board.join', board: id });
  expect((await c.next('error')).code).toBe('tk_not_found');

  // a house board: seen by all, read-only until they join
  const open = await board(a, 'ของบ้าน', { vis: 'house' });
  c.send({ t: 'tk.open', board: open.id });
  const snap = await c.next('tk.board');
  expect(snap.board.role).toBeNull();
  c.send({ t: 'tk.card.add', list: open.l1, title: 'ลองเพิ่ม' });
  expect((await c.next('error')).code).toBe('tk_not_member');
  c.send({ t: 'tk.board.join', board: open.id });
  await c.next('tk.members', (m) => m.members.some((x) => x.uid === people[2]!.uid));
  const added = await card(c, open.l1, 'หลังเข้าร่วม');
  expect(added.by).toBe(people[2]!.uid);
});

it('lets members work on cards, keeps board settings for admins, and keeps the last admin', async () => {
  const { people, cs } = await crew();
  const [a, b] = cs as [Client, Client];
  const { id, l1 } = await board(a, 'สิทธิ์', { members: [people[1]!.uid] });
  b.send({ t: 'tk.open', board: id });
  await b.next('tk.board');
  const k = await card(b, l1, 'ของแพรว');
  expect(k.by).toBe(people[1]!.uid);
  // a member may not define fields, rename the board or change who is on it
  b.send({ t: 'tk.field.add', board: id, name: 'ชั่วโมง', type: 'number' });
  expect((await b.next('error')).code).toBe('tk_not_allowed');
  b.send({ t: 'tk.board.edit', board: id, name: 'เปลี่ยน' });
  expect((await b.next('error')).code).toBe('tk_not_allowed');
  b.send({ t: 'tk.board.member', board: id, uid: people[2]!.uid, role: 'member' });
  expect((await b.next('error')).code).toBe('tk_not_allowed');
  // the admin does, and the only admin cannot make themselves a member
  a.send({ t: 'tk.field.add', board: id, name: 'ชั่วโมง', type: 'number' });
  const f = (await a.next('tk.field')).field;
  expect(f).toMatchObject({ name: 'ชั่วโมง', type: 'number' });
  a.send({ t: 'tk.board.member', board: id, uid: people[0]!.uid, role: 'member' });
  expect((await a.next('error')).code).toBe('tk_not_allowed');
  // someone who is not in the house cannot be added
  a.send({ t: 'tk.board.member', board: id, uid: 'nobody', role: 'member' });
  expect((await a.next('error')).code).toBe('tk_bad_target');
  // a member sets a value; the type is checked
  b.send({ t: 'tk.val.set', card: k.id, field: f.id, value: 'abc' });
  expect((await b.next('error')).code).toBe('tk_bad_field');
  b.send({ t: 'tk.val.set', card: k.id, field: f.id, value: 8 });
  expect((await b.next('tk.card', (m) => m.card.id === k.id)).card.vals).toEqual({ [f.id]: 8 });
});

it('keeps cards in order, moves them between lists, and tells only people with the board open', async () => {
  const { people, cs } = await crew();
  const [a, b, c] = cs as [Client, Client, Client];
  const { id, l1, l2 } = await board(a, 'ลำดับ', { members: [people[1]!.uid] });
  b.send({ t: 'tk.open', board: id });
  await b.next('tk.board');
  const k1 = await card(a, l1, 'หนึ่ง');
  const k3 = await card(a, l1, 'สาม');
  const k2 = await card(a, l1, 'สอง', { after: k1.id });
  const k0 = await card(a, l1, 'ศูนย์', { after: null });
  expect([k0, k1, k2, k3].map((k) => k.pos)).toEqual([k0.pos, k1.pos, k2.pos, k3.pos].sort());
  // the other member saw the same cards arrive
  await b.next('tk.card', (m) => m.card.title === 'ศูนย์');
  // move the last card to the other list, first
  a.send({ t: 'tk.card.move', id: k3.id, list: l2, after: null });
  const moved = (await a.next('tk.card', (m) => m.card.id === k3.id)).card;
  expect(moved.list).toBe(l2);
  await b.next('tk.card', (m) => m.card.id === k3.id && m.card.list === l2);
  // a list that is archived is not a place to move to
  a.send({ t: 'tk.list.archive', id: l2 });
  await a.next('tk.gone', (m) => m.kind === 'list');
  a.send({ t: 'tk.card.move', id: k1.id, list: l2 });
  expect((await a.next('error')).code).toBe('tk_bad_target');
  // the outsider, who never opened it, got nothing about the board
  c.send({ t: 'tk.boards' });
  await c.next('tk.boards');
  expect(c.msgs.filter((m) => m.t.startsWith('tk.') && m.t !== 'tk.boards')).toEqual([]);
});

it('spreads a list again when its keys have grown too long', async () => {
  const { cs, house } = await crew(1);
  const [a] = cs as [Client];
  const { l1 } = await board(a);
  const k1 = await card(a, l1, 'หนึ่ง');
  const k2 = await card(a, l1, 'สอง');
  await runInDurableObject(stub(house.id), (_o, s) => {
    s.storage.sql.exec('UPDATE tk_cards SET pos = ? WHERE id = ?', 'V', k1.id);
    s.storage.sql.exec('UPDATE tk_cards SET pos = ? WHERE id = ?', 'z'.repeat(50), k2.id);
  });
  // a card added after a key made only of the top digit needs a key longer than allowed
  a.send({ t: 'tk.card.add', list: l1, title: 'ท้าย' });
  await a.next('tk.card', (m) => m.card.title === 'ท้าย');
  const rows = await sql<{ pos: string }>(house.id, 'SELECT pos FROM tk_cards WHERE list = ? ORDER BY pos', l1);
  expect(rows).toHaveLength(3);
  expect(rows.every((r) => r.pos.length === 3)).toBe(true);
  const titles = await sql<{ title: string }>(house.id, 'SELECT title FROM tk_cards WHERE list = ? ORDER BY pos', l1);
  expect(titles.map((t) => t.title)).toEqual(['หนึ่ง', 'สอง', 'ท้าย']);
});

it('works with checklists, items with a person and a due date, comments, reactions, and the history', async () => {
  const { people, cs } = await crew();
  const [a, b] = cs as [Client, Client];
  const { id, l1 } = await board(a, 'รายละเอียด', { members: [people[1]!.uid] });
  const k = await card(a, l1, 'การ์ด');
  a.send({ t: 'tk.card.open', id: k.id });
  await a.next('tk.detail');
  a.send({ t: 'tk.check.add', card: k.id, title: 'ต้องทำ' });
  const d1 = await a.next('tk.detail', (m) => m.checks.length === 1);
  const chk = d1.checks[0]!;
  a.send({ t: 'tk.item.add', check: chk.id, text: 'ข้อหนึ่ง' });
  const d2 = await a.next('tk.detail', (m) => m.items.length === 1);
  const item = d2.items[0]!;
  a.send({ t: 'tk.item.edit', id: item.id, who: people[1]!.uid, due: '2030-01-01', done: true });
  const d3 = await a.next('tk.detail', (m) => m.items[0]?.done === true);
  expect(d3.items[0]).toMatchObject({ who: people[1]!.uid, due: '2030-01-01', done: true });
  // an item's person must be on the board
  a.send({ t: 'tk.item.edit', id: item.id, who: people[2]!.uid });
  expect((await a.next('error')).code).toBe('tk_bad_target');
  const face = (await a.next('tk.card', (m) => m.card.id === k.id && m.card.ck[0] === 1)).card;
  expect(face.ck).toEqual([1, 1]);

  // comments: add, react (twice takes it back), edit is the author's, an admin may delete another's
  b.send({ t: 'tk.open', board: id });
  await b.next('tk.board');
  b.send({ t: 'tk.card.open', id: k.id });
  await b.next('tk.detail');
  b.send({ t: 'tk.com.add', card: k.id, text: 'ความเห็นของแพรว' });
  const withComment = await a.next('tk.detail', (m) => m.comments.length === 1);
  const cm = withComment.comments[0]!;
  expect(cm.uid).toBe(people[1]!.uid);
  a.send({ t: 'tk.com.react', id: cm.id, emoji: '👍' });
  expect((await a.next('tk.detail', (m) => Object.keys(m.comments[0]!.rx).length === 1)).comments[0]!.rx['👍']).toEqual(
    [people[0]!.uid],
  );
  a.send({ t: 'tk.com.react', id: cm.id, emoji: '👍' });
  await a.next('tk.detail', (m) => Object.keys(m.comments[0]!.rx).length === 0);
  a.send({ t: 'tk.com.edit', id: cm.id, text: 'แก้' });
  expect((await a.next('error')).code).toBe('tk_not_allowed');
  b.send({ t: 'tk.com.edit', id: cm.id, text: 'แก้แล้ว' });
  const edited = await b.next('tk.detail', (m) => m.comments[0]?.text === 'แก้แล้ว');
  expect(edited.comments[0]!.edited).toBe(true);
  a.send({ t: 'tk.com.del', id: cm.id });
  await a.next('tk.detail', (m) => m.comments.length === 0);
  // the history names who and what by ids, never names
  a.send({ t: 'tk.card.open', id: k.id });
  const last = await a.next('tk.detail', (m) => m.log.some((l) => l.kind === 'comment.del'));
  expect(last.log.map((l) => l.kind)).toEqual(
    expect.arrayContaining(['card.add', 'check.add', 'item.done', 'comment.add', 'comment.del']),
  );
  expect(JSON.stringify(last.log)).not.toMatch(/ต้น|แพรว/);
});

it('reads 30 boards for 50 house members in two queries, including members without a board role', async () => {
  const { house } = await crew(1);
  await runInDurableObject(stub(house.id), (o: SpaceDO, state) => {
    const db = state.storage.sql;
    const users = Array.from({ length: 50 }, (_, i) => `p${i}`);
    for (const uid of users)
      db.exec("INSERT INTO members(uid,name,look,role,joined) VALUES (?, 'fixture', '{}', 'member', 1)", uid);
    for (let id = 1; id <= 30; id++) {
      const uid = users[id]!;
      db.exec(
        "INSERT INTO tk_boards(id,name,vis,by,at) VALUES (?, 'board', ?, ?, 1)",
        id,
        id % 2 ? 'members' : 'house',
        uid,
      );
      db.exec("INSERT INTO tk_members(board, uid, role, watch) VALUES (?, ?, 'admin', 1)", id, uid);
    }
    type Lists = { boardLists(ids: string[]): Map<string, TkBoardSummary[]> };
    const tasks = (o as unknown as { tasks(): Lists }).tasks();
    const exec = vi.spyOn(db, 'exec');
    try {
      const lists = tasks.boardLists(users);
      expect(exec.mock.calls).toHaveLength(2);
      expect(lists.size).toBe(50);
      expect(lists.get('p0')).toHaveLength(15);
      expect(lists.get('p1')).toHaveLength(16);
      expect(lists.get('p1')![0]).toMatchObject({ id: 1, role: 'admin', watch: true });
      expect(lists.get('p1')![1]).toMatchObject({ id: 2, role: null, watch: false });
    } finally {
      exec.mockRestore();
    }
  });
});

it('publishes board counts on changes only and keeps roles and watch flags private across tabs', async () => {
  const { people, cs, house, path } = await crew();
  const [a, b, c] = cs as [Client, Client, Client];
  const uid = people[1]!.uid;
  const shared = await board(a, 'ร่วมกัน', { vis: 'house' });
  const privateBoard = await board(a, 'เฉพาะสมาชิก', { members: [uid] });
  const otherTab = await connect<M>(path, people[1]!.cookie);
  await otherTab.next('welcome');
  await b.next('tk.boards', (m) => m.boards[1]?.id === privateBoard.id);
  b.send({ t: 'tk.board.watch', board: privateBoard.id, on: true });
  const watched = await b.next('tk.boards', (m) => m.boards.some((x) => x.watch));
  expect(await otherTab.next('tk.boards')).toEqual(watched);
  otherTab.send({ t: 'tk.board.watch', board: privateBoard.id, on: false });
  const unwatched = await otherTab.next('tk.boards');
  expect(unwatched.boards[1]?.watch).toBe(false);
  expect(await b.next('tk.boards', (m) => m.boards[1]?.watch === false && m.boards.length === 2)).toEqual(unwatched);
  b.send({ t: 'tk.board.watch', board: privateBoard.id, on: true });
  await b.next('tk.boards', (m) => m.boards.some((x) => x.watch));
  expect(await otherTab.next('tk.boards')).toEqual(watched);
  const k = await card(a, privateBoard.l1, 'ย้ายได้');
  const updated = (client: Client) => client.next('tk.boards', (m) => m.boards[1]?.cards === 1);
  const owner = await updated(a);
  expect(owner.boards[1]).toMatchObject({ role: 'admin', members: 2, watch: false });
  const member = await updated(b);
  expect(member.boards[1]).toMatchObject({ role: 'member', members: 2, watch: true });
  expect(await updated(otherTab)).toEqual(member);
  b.msgs.length = 0; // discard board creation messages from before the watch change
  expect(member.boards[0]).toMatchObject({ id: shared.id, role: null, members: 1, watch: false });

  // A following reply is a barrier for earlier messages on the same connection.
  a.send({ t: 'tk.card.move', id: k.id, list: privateBoard.l2 });
  await a.next('tk.card', (m) => m.card.list === privateBoard.l2);
  a.send({ t: 'tk.card.edit', id: k.id, title: 'เปลี่ยนชื่อ' });
  await a.next('tk.card', (m) => m.card.title === 'เปลี่ยนชื่อ');
  a.send({ t: 'tk.notices' });
  await a.next('tk.notices');
  expect(a.msgs.filter((m) => m.t === 'tk.boards')).toEqual([]);

  // Simulate stale open sockets after a ban. Neither the old role nor a house-visible board may survive.
  await sql(house.id, 'UPDATE members SET banned = 1 WHERE uid = ?', uid);
  a.send({ t: 'tk.card.edit', id: k.id, tpl: true });
  await a.next('tk.boards', (m) => m.boards[1]?.cards === 0);
  expect((await b.next('tk.boards')).boards).toEqual([]);
  expect((await otherTab.next('tk.boards')).boards).toEqual([]);
  c.send({ t: 'tk.notices' });
  await c.next('tk.notices');
  for (const msg of c.msgs) if (msg.t === 'tk.boards') expect(msg.boards.map((x) => x.id)).toEqual([shared.id]);
});

it('requests an immediate wake for a newly overdue card and never re-arms it on a scan', async () => {
  const { people, cs, house } = await crew(2);
  const [a, b] = cs as [Client, Client];
  const uid = people[1]!.uid;
  const { l1 } = await board(a, 'ครบกำหนด', { members: [uid] });
  const k = await card(a, l1, 'ติดตาม', { due: '2020-01-01', who: [uid] });
  await runInDurableObject(stub(house.id), (o: SpaceDO, s) => {
    const db = s.storage.sql;
    const tasks = (o as unknown as { tasks(): { refreshWake(): void; scanDue(): void } }).tasks();
    // Exercise the edit path synchronously in case the actual alarm already ran.
    tasks.refreshWake();
    expect(Number(db.exec<{ v: string }>("SELECT v FROM kv WHERE k = 'tk:wake'").one().v)).toBeLessThanOrEqual(
      Date.now(),
    );
    tasks.scanDue();
    tasks.scanDue();
    expect(db.exec("SELECT v FROM kv WHERE k = 'tk:wake'").toArray()).toEqual([]);
  });
  const msg = await b.next('tk.notices', (m) => m.fresh?.some((n) => n.kind === 'due') === true);
  expect(msg.fresh).toEqual([expect.objectContaining({ card: k.id, kind: 'due' })]);
  expect(await sql(house.id, "SELECT id FROM tk_notice WHERE kind = 'due'")).toHaveLength(1);
});

it('scans card and checklist deadlines once, keeps the earliest future wake and deduplicates late notices', async () => {
  const { people, cs, house } = await crew(2);
  const [a, b] = cs as [Client, Client];
  const uid = people[1]!.uid;
  const { l1 } = await board(a, 'วันครบกำหนด', { members: [uid] });
  const k = await card(a, l1, 'ติดตาม', { due: '2090-02-06', dueTime: '10:30', who: [uid] });
  const wake = () => sql<{ v: string }>(house.id, "SELECT v FROM kv WHERE k = 'tk:wake'");
  expect(await wake()).toEqual([{ v: String(Date.parse('2090-02-05T10:30:00+07:00')) }]);
  await runInDurableObject(stub(house.id), (o: SpaceDO, s) => {
    const db = s.storage.sql;
    const check = db
      .exec<{ id: number }>("INSERT INTO tk_checks(card,title,pos) VALUES (?, 'x', 'V') RETURNING id", k.id)
      .one();
    for (const [i, day] of ['2020-03-01', '2090-02-04', '2090-02-02'].entries())
      db.exec(
        "INSERT INTO tk_items(chk,card,text,who,due,pos,done) VALUES (?,?,'x',?,?,?,?)",
        check.id,
        k.id,
        uid,
        day,
        String(i + 1),
        +(i === 2),
      );
    const tasks = (o as unknown as { tasks(): { scanDue(): void } }).tasks();
    tasks.scanDue();
    tasks.scanDue();
  });
  expect(await wake()).toEqual([{ v: String(Date.parse('2090-02-03T23:59:00+07:00')) }]);
  const notice = await b.next('tk.notices', (m) => m.fresh?.some((n) => n.kind === 'due') === true);
  expect(notice.fresh).toEqual([expect.objectContaining({ card: k.id, kind: 'due', item: expect.any(Number) })]);
  expect(await sql(house.id, "SELECT id FROM tk_notice WHERE kind = 'due'")).toHaveLength(1);
});

it('notifies on assignment, mention and due date, once, never for your own doing, and honours the switch', async () => {
  const { people, cs, house } = await crew();
  const [a, b, c] = cs as [Client, Client, Client];
  const { id, l1 } = await board(a, 'แจ้งเตือน', { members: [people[1]!.uid, people[2]!.uid] });
  const k = await card(a, l1, 'งานสำคัญ');
  a.send({ t: 'tk.card.edit', id: k.id, who: [people[0]!.uid, people[1]!.uid] });
  const n = await b.next('tk.notices', (m) => (m.fresh?.length ?? 0) > 0);
  expect(n.fresh![0]).toMatchObject({ kind: 'assign', card: k.id, board: id, actor: people[0]!.uid });
  // nothing for the one who did it
  a.send({ t: 'tk.notices' });
  expect((await a.next('tk.notices')).items).toEqual([]);
  // a mention in a comment
  a.send({ t: 'tk.com.add', card: k.id, text: `ดูหน่อย <@${people[2]!.uid}>` });
  const m1 = await c.next('tk.notices', (m) => m.fresh?.[0]?.kind === 'mention');
  expect(m1.unread).toBe(1);
  // switched off: no more of that kind, and the switch is remembered
  c.send({ t: 'tk.notify', kind: 'mention', on: false });
  expect((await c.next('tk.notices')).off).toEqual(['mention']);
  a.send({ t: 'tk.com.add', card: k.id, text: `อีกที <@${people[2]!.uid}>` });
  await sleepBrief();
  c.send({ t: 'tk.notices' });
  expect((await c.next('tk.notices')).items).toHaveLength(1);
  // read marks
  c.send({ t: 'tk.notice.read' });
  expect((await c.next('tk.notices')).unread).toBe(0);

  // due soon: the card is due yesterday; the alarm tells the people on it once
  a.send({ t: 'tk.card.edit', id: k.id, due: '2020-01-01' });
  await a.next('tk.card', (m) => m.card.due === '2020-01-01');
  await runInDurableObject(stub(house.id), (o: SpaceDO) => {
    (o as unknown as { tasks(): { scanDue(): void } }).tasks().scanDue();
    (o as unknown as { tasks(): { scanDue(): void } }).tasks().scanDue();
  });
  const due = await b.next('tk.notices', (m) => m.fresh?.some((x) => x.kind === 'due') === true);
  expect(due.fresh).toHaveLength(1);
  b.send({ t: 'tk.notices' });
  expect((await b.next('tk.notices')).items.filter((x) => x.kind === 'due')).toHaveLength(1);
  const wake = await sql<{ v: string }>(house.id, "SELECT v FROM kv WHERE k = 'tk:wake'");
  expect(wake).toEqual([]);
});

const sleepBrief = () => new Promise((r) => setTimeout(r, 150));

it('archives and restores cards and lists, and deletes for good only from the archive', async () => {
  const { people, cs, house } = await crew();
  const [a, b] = cs as [Client, Client];
  const { id, l1 } = await board(a, 'คลัง', { members: [people[1]!.uid] });
  const k = await card(a, l1, 'เก็บ');
  a.send({ t: 'tk.card.del', id: k.id });
  expect((await a.next('error')).code).toBe('tk_bad_target');
  a.send({ t: 'tk.card.archive', id: k.id });
  await a.next('tk.gone', (m) => m.kind === 'card' && m.id === k.id);
  a.send({ t: 'tk.archive', board: id });
  const arch = await a.next('tk.archived');
  expect(arch.cards.map((x) => x.id)).toEqual([k.id]);
  a.send({ t: 'tk.card.restore', id: k.id });
  expect((await a.next('tk.card', (m) => m.card.id === k.id)).card.arch).toBeUndefined();
  a.send({ t: 'tk.card.archive', id: k.id });
  await a.next('tk.gone', (m) => m.kind === 'card');
  // a member who did not make the card cannot delete it for good; an admin can
  b.send({ t: 'tk.open', board: id });
  await b.next('tk.board');
  b.send({ t: 'tk.card.del', id: k.id });
  expect((await b.next('error')).code).toBe('tk_not_allowed');
  a.send({ t: 'tk.card.del', id: k.id });
  await a.next('tk.gone', (m) => m.kind === 'card');
  expect(await sql(house.id, 'SELECT 1 FROM tk_cards WHERE id = ?', k.id)).toEqual([]);
});

it('makes a card from a template and a board from a board', async () => {
  const { cs, house } = await crew(1);
  const [a] = cs as [Client];
  const { id, l1 } = await board(a, 'แม่แบบ');
  const t = await card(a, l1, 'แม่แบบการ์ด');
  a.send({ t: 'tk.check.add', card: t.id, title: 'รายการ' });
  a.send({ t: 'tk.card.open', id: t.id });
  const chk = (await a.next('tk.detail', (m) => m.checks.length === 1)).checks[0]!;
  a.send({ t: 'tk.item.add', check: chk.id, text: 'ข้อ' });
  await a.next('tk.detail', (m) => m.items.length === 1);
  a.send({ t: 'tk.card.edit', id: t.id, tpl: true, due: '2031-01-01' });
  await a.next('tk.card', (m) => m.card.id === t.id && m.card.tpl);
  a.send({ t: 'tk.card.add', list: l1, title: 'จากแม่แบบ', from: t.id });
  const made = (await a.next('tk.card', (m) => m.card.title === 'จากแม่แบบ')).card;
  expect(made).toMatchObject({ tpl: false, due: '', ck: [0, 1] });
  // a card that is not a template cannot be copied this way
  a.send({ t: 'tk.card.add', list: l1, title: 'ผิด', from: made.id });
  expect((await a.next('error')).code).toBe('tk_bad_target');
  // the whole board, without and with its cards
  a.send({ t: 'tk.board.copy', from: id, name: 'สำเนาเปล่า' });
  await a.next('tk.boards', (m) => m.boards.some((b) => b.name === 'สำเนาเปล่า'));
  a.send({ t: 'tk.board.copy', from: id, name: 'สำเนาเต็ม', cards: true });
  await a.next('tk.boards', (m) => m.boards.some((b) => b.name === 'สำเนาเต็ม'));
  const counts = await sql<{ name: string; n: number }>(
    house.id,
    `SELECT b.name, (SELECT COUNT(*) FROM tk_cards c WHERE c.board = b.id) AS n FROM tk_boards b ORDER BY b.id`,
  );
  expect(counts).toEqual([
    { name: 'แม่แบบ', n: 2 },
    { name: 'สำเนาเปล่า', n: 1 },
    { name: 'สำเนาเต็ม', n: 2 },
  ]);
});

it('holds to its limits', async () => {
  const { people, cs, house } = await crew(1);
  const [a] = cs as [Client];
  const { id, l1 } = await board(a, 'จำกัด');
  // too long a comment is refused by the schema; the 10 boards one person may make by the limit
  const k = await card(a, l1, 'การ์ด');
  a.send({ t: 'tk.com.add', card: k.id, text: 'ก'.repeat(4001) });
  expect((await a.next('error')).code).toBe('bad_message');
  await runInDurableObject(stub(house.id), (_o, s) => {
    for (let i = 0; i < 9; i++)
      s.storage.sql.exec("INSERT INTO tk_boards(name, vis, by, at) VALUES ('x', 'members', ?, 1)", people[0]!.uid);
    for (let i = 0; i < 20; i++)
      s.storage.sql.exec('INSERT INTO tk_labels(board, name, color) VALUES (?, ?, ?)', id, `l${i}`, '#000');
  });
  a.send({ t: 'tk.board.add', name: 'เกิน' });
  expect((await a.next('error')).code).toBe('tk_limit');
  // 50 labels on a board
  await runInDurableObject(stub(house.id), (_o, s) => {
    for (let i = 0; i < 30; i++)
      s.storage.sql.exec('INSERT INTO tk_labels(board, name, color) VALUES (?, ?, ?)', id, `m${i}`, '#000');
  });
  a.send({ t: 'tk.label.add', board: id, name: 'หนึ่งเกิน', color: '#fff' });
  expect((await a.next('error')).code).toBe('tk_limit');
  // active cards per board
  await runInDurableObject(stub(house.id), (_o, s) => {
    for (let i = 0; i < 2000; i++)
      s.storage.sql.exec(
        "INSERT INTO tk_cards(board, list, title, pos, created, active) VALUES (?, ?, 'c', 'V', 1, 1)",
        id,
        l1,
      );
  });
  a.send({ t: 'tk.card.add', list: l1, title: 'เกินพัน' });
  expect((await a.next('error')).code).toBe('tk_limit');
});

it('takes a person out of every board, assignment and watch list, and deletes their comments, when they forget themselves', async () => {
  const { people, cs, house } = await crew();
  const [a, b, c] = cs as [Client, Client, Client];
  const own = await board(a, 'ร่วมกัน', { members: [people[1]!.uid, people[2]!.uid] });
  // a board only แพรว is on: it goes with them
  b.send({ t: 'tk.board.add', name: 'ของแพรวคนเดียว' });
  await b.next('tk.boards', (m) => m.boards.some((x) => x.name === 'ของแพรวคนเดียว'));
  const k = await card(a, own.l1, 'การ์ด');
  a.send({ t: 'tk.card.edit', id: k.id, who: [people[1]!.uid, people[2]!.uid] });
  await a.next('tk.card', (m) => m.card.who.length === 2);
  b.send({ t: 'tk.open', board: own.id });
  await b.next('tk.board');
  b.send({ t: 'tk.com.add', card: k.id, text: 'ความเห็นแพรว' });
  await b.next('tk.card', (m) => m.card.com === 1);
  b.send({ t: 'tk.watch', card: k.id, on: true });
  c.send({ t: 'tk.open', board: own.id });
  await c.next('tk.board');
  c.send({ t: 'tk.card.open', id: k.id });
  await c.next('tk.detail');
  c.send({ t: 'tk.com.add', card: k.id, text: 'ความเห็นบอย' });
  await c.next('tk.detail', (m) => m.comments.length === 2);
  const before = await sql<{ n: number }>(house.id, 'SELECT COUNT(*) AS n FROM tk_comments');
  expect(before[0]!.n).toBe(2);

  expect((await api(`/api/houses/${house.id}/forget-me`, { body: {}, cookie: people[1]!.cookie })).status).toBe(200);
  // the others see them go and the card lose its comment, and nobody is told the person's name anywhere in the rows
  const after = await c.next('tk.detail', (m) => m.comments.length === 1);
  expect(after.comments[0]!.uid).toBe(people[2]!.uid);
  const rest = await c.next('tk.members', (m) => m.members.length === 2);
  expect(rest.members.map((m) => m.uid)).not.toContain(people[1]!.uid);
  const gone = people[1]!.uid;
  for (const t of ['tk_members', 'tk_card_members', 'tk_watch', 'tk_comments', 'tk_reacts', 'tk_notice'])
    expect(await sql(house.id, `SELECT 1 FROM ${t} WHERE uid = ?`, gone)).toEqual([]);
  expect(await sql(house.id, 'SELECT 1 FROM tk_log WHERE uid = ? OR instr(data, ?) > 0', gone, gone)).toEqual([]);
  expect(await sql(house.id, 'SELECT 1 FROM kv WHERE k = ?', `tkn:${gone}`)).toEqual([]);
  expect(await sql(house.id, 'SELECT 1 FROM tk_sent WHERE key LIKE ?', `${gone}:%`)).toEqual([]);
  expect(await sql(house.id, "SELECT 1 FROM tk_boards WHERE name = 'ของแพรวคนเดียว'")).toEqual([]);
  expect(await sql(house.id, 'SELECT 1 FROM tk_boards WHERE by = ?', gone)).toEqual([]);
});

it('keeps what a person wrote, with their name, when they leave or are removed; forgetting erases it', async () => {
  const { people, cs, house } = await crew();
  const [a, b, c] = cs as [Client, Client, Client];
  const { id, l1 } = await board(a, 'ออกจากบ้าน', { members: [people[1]!.uid, people[2]!.uid] });
  b.send({ t: 'tk.open', board: id });
  await b.next('tk.board');
  const k = await card(b, l1, 'การ์ดของแพรว');
  b.send({ t: 'tk.card.edit', id: k.id, who: [people[1]!.uid, people[2]!.uid] });
  b.send({ t: 'tk.com.add', card: k.id, text: 'ก่อนออก' });
  b.send({ t: 'tk.watch', card: k.id, on: true });
  b.send({ t: 'tk.notify', kind: 'due', on: false });
  await b.next('tk.notices', (m) => m.off.includes('due'));
  c.send({ t: 'tk.open', board: id });
  await c.next('tk.board');
  c.send({ t: 'tk.card.open', id: k.id });
  const before = await c.next('tk.detail', (m) => m.comments.length === 1);
  c.send({ t: 'tk.com.react', id: before.comments[0]!.id, emoji: '👍' });
  await c.next('tk.detail', (m) => Object.keys(m.comments[0]!.rx).length === 1);

  // แพรว leaves: membership, assignment, watch, notices and switches go; the comment, card and history stay
  expect((await api(`/api/houses/${house.id}/leave`, { body: {}, cookie: people[1]!.cookie })).status).toBe(200);
  const detail = await c.next('tk.detail', (m) => m.former?.[people[1]!.uid] !== undefined);
  expect(detail.former).toEqual({ [people[1]!.uid]: 'แพรว' });
  expect(detail.comments.map((x) => [x.uid, x.text])).toEqual([[people[1]!.uid, 'ก่อนออก']]);
  const gone = people[1]!.uid;
  for (const t of ['tk_members', 'tk_card_members', 'tk_watch', 'tk_notice'])
    expect(await sql(house.id, `SELECT 1 FROM ${t} WHERE uid = ?`, gone)).toEqual([]);
  expect(await sql(house.id, 'SELECT 1 FROM kv WHERE k = ?', `tkn:${gone}`)).toEqual([]);
  expect(await sql(house.id, 'SELECT 1 FROM tk_cards WHERE by = ?', gone)).toHaveLength(1);
  expect(await sql(house.id, 'SELECT 1 FROM tk_log WHERE uid = ?', gone)).not.toEqual([]);
  expect(await sql(house.id, 'SELECT 1 FROM tk_reacts WHERE comment = ?', before.comments[0]!.id)).toHaveLength(1);

  // the operator's erasure (PDPA) of the person who already left takes all of it, and the name with it
  await runInDurableObject(stub(house.id), (o: SpaceDO) => o.adminForget(gone));
  for (const t of ['tk_comments', 'tk_former'])
    expect(await sql(house.id, `SELECT 1 FROM ${t} WHERE uid = ?`, gone)).toEqual([]);
  expect(await sql(house.id, 'SELECT 1 FROM tk_cards WHERE by = ?', gone)).toEqual([]);
  expect(await sql(house.id, 'SELECT 1 FROM tk_log WHERE uid = ? OR instr(data, ?) > 0', gone, gone)).toEqual([]);
  expect(await sql(house.id, 'SELECT 1 FROM tk_reacts WHERE comment = ?', before.comments[0]!.id)).toEqual([]);
});

it('does the same when someone is removed by an admin of the house', async () => {
  const { people, cs, house } = await crew();
  const [a, b] = cs as [Client, Client];
  const { id, l1 } = await board(a, 'เตะ', { members: [people[1]!.uid] });
  const k = await card(a, l1, 'การ์ด');
  b.send({ t: 'tk.open', board: id });
  await b.next('tk.board');
  b.send({ t: 'tk.com.add', card: k.id, text: 'ก่อนถูกเชิญออก' });
  await b.next('tk.card', (m) => m.card.com === 1);
  expect(
    (await api(`/api/houses/${house.id}/members/${people[1]!.uid}/kick`, { body: {}, cookie: people[0]!.cookie }))
      .status,
  ).toBe(200);
  await waitFor(async () =>
    (await sql(house.id, 'SELECT 1 FROM tk_members WHERE uid = ?', people[1]!.uid)).length === 0 ? true : undefined,
  );
  // the comment stays, and the name is kept beside it
  expect(await sql(house.id, 'SELECT 1 FROM tk_comments')).toHaveLength(1);
  expect(await sql(house.id, 'SELECT name FROM tk_former WHERE uid = ?', people[1]!.uid)).toEqual([{ name: 'แพรว' }]);
});

it('lets the house owner delete a house board but not look into a members-only one, and promotes an admin when the last leaves', async () => {
  const { people, cs } = await crew();
  const [a, b, c] = cs as [Client, Client, Client];
  // b makes a house board, and a members-only board the owner is not on
  b.send({ t: 'tk.board.add', name: 'บ้านของแพรว', vis: 'house' });
  const hb = (await b.next('tk.boards', (m) => m.boards.length === 1)).boards[0]!;
  b.send({ t: 'tk.board.add', name: 'ส่วนตัวแพรว', members: [people[2]!.uid] });
  await b.next('tk.boards', (m) => m.boards.length === 2);
  a.send({ t: 'tk.boards' });
  expect((await a.next('tk.boards')).boards.map((x) => x.name)).toEqual(['บ้านของแพรว']);
  a.send({ t: 'tk.board.del', board: hb.id });
  await a.next('tk.boards', (m) => m.boards.length === 0);
  // the second board: its admin leaves, the other member is promoted, and when they leave it is gone
  c.send({ t: 'tk.boards' });
  const pb = (await c.next('tk.boards', (m) => m.boards.some((x) => x.name === 'ส่วนตัวแพรว'))).boards.find(
    (x) => x.name === 'ส่วนตัวแพรว',
  )!;
  expect(pb.role).toBe('member');
  b.send({ t: 'tk.board.leave', board: pb.id });
  await b.next('tk.boards', (m) => m.boards.length === 0);
  c.send({ t: 'tk.open', board: pb.id });
  expect((await c.next('tk.board')).board.role).toBe('admin');
  c.send({ t: 'tk.board.leave', board: pb.id });
  await c.next('tk.gone', (m) => m.kind === 'board');
  c.send({ t: 'tk.boards' });
  expect((await c.next('tk.boards', (m) => m.boards.length === 0)).boards).toEqual([]);
});

it('creates the task tables on a house that was stored before them, twice without harm', async () => {
  const { house } = await crew(1);
  await runInDurableObject(stub(house.id), (_o, s) => {
    for (const t of [
      'boards',
      'members',
      'lists',
      'cards',
      'labels',
      'card_members',
      'card_labels',
      'checks',
      'items',
      'comments',
      'reacts',
      'log',
      'fields',
      'values',
      'watch',
      'notice',
      'sent',
      'former',
      'meet_names',
      'projects',
      'sprints',
      'rules',
      'stars',
      'links',
      'votes',
      'list_watch',
    ])
      s.storage.sql.exec(`DROP TABLE tk_${t}`);
    setSchemaBefore(s.storage.sql, 'taskBoards');
    migrateHouse(s.storage);
    migrateHouse(s.storage);
  });
  const tables = await sql<{ name: string }>(
    house.id,
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE 'tk_%'",
  );
  expect(tables).toHaveLength(29);
});
