import { describe, expect, it } from 'vitest';
import { waitFor } from './helpers';
import { type Client, card, code, crew, kit, scan, settle, sleep, sql, wake } from './task-helpers';

/* How much of the house's one thread the boards of one member may take (WorkBudget in space-rate.ts, timedRules in
 * task-rules.ts), and that everything within reason still works. */

/** `n` cards at the end of a column, straight into the store: this many messages would take a minute. */
const fill = (house: string, board: number, list: number, n: number, more = '', value = '') =>
  sql(
    house,
    `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ${n})
     INSERT INTO tk_cards(board, list, title, pos, created, active${more && `, ${more}`})
     SELECT ?, ?, 'c' || i, printf('a%05d', i) || 'V', 1, 1${more && `, ${value}`} FROM n`,
    board,
    list,
  );
const count = async (house: string, q: string, ...a: (string | number)[]) =>
  (await sql<{ n: number }>(house, `SELECT COUNT(*) AS n FROM ${q}`, ...a))[0]!.n;
const codes = (c: Client) => c.msgs.flatMap((m) => (m.t === 'error' ? [m.code] : []));

describe('the work of one member', () => {
  it('has an end when they move thousands of cards without a pause; the others go on, and so do they after it', async () => {
    const { cs, house } = await crew(2);
    const [owner, member] = cs;
    const { id, lists } = await kit(member, 'เต็ม', { kit: undefined, initialLists: ['ก', 'ข'] });
    const [a, b] = lists as [number, number];
    await fill(house, id, a, 1900);
    for (let i = 0; i < 12; i++) member.send({ t: 'tk.list.clear', id: i % 2 ? b : a, to: i % 2 ? a : b });
    // some of them are done, and far from all
    await waitFor(() => codes(member).length >= 3);
    expect(new Set(codes(member))).toEqual(new Set(['rate_limited']));
    // the house listens to everybody else, and to what only makes less work
    await settle(owner);
    member.msgs.length = 0;
    member.send({ t: 'tk.close', board: id });
    member.send({ t: 'tk.list.add', board: id, name: 'ยังไม่ได้' });
    expect(await code(member)).toBe('rate_limited');
    expect(codes(member)).toEqual([]);
    // some seconds later all is as before
    await waitFor(async () => {
      member.msgs.length = 0;
      member.send({ t: 'tk.list.add', board: id, name: 'ได้แล้ว' });
      await sleep(500);
      return codes(member).length === 0;
    }, 12_000);
    expect(await count(house, "tk_lists WHERE name = 'ได้แล้ว'")).toBeGreaterThan(0);
  });

  it('does not run out for a team that works fast', async () => {
    const { cs, house } = await crew(1);
    const [a] = cs;
    const { id, lists } = await kit(a, 'ทีมไว', { kit: undefined, initialLists: ['ก', 'ข'] });
    await fill(house, id, lists[0]!, 1000, 'due', "'2090-01-01'");
    const [{ first }] = (await sql<{ first: number }>(house, 'SELECT MIN(id) AS first FROM tk_cards')) as [
      { first: number },
    ];
    for (let i = 0; i < 40; i++) a.send({ t: 'tk.card.move', id: first + i, list: lists[1]! });
    a.send({ t: 'tk.open', board: id });
    a.send({ t: 'tk.list.clear', id: lists[0]!, to: lists[1]! });
    await waitFor(async () => (await count(house, 'tk_cards WHERE list = ?', lists[1]!)) === 1000, 10_000);
    await card(a, lists[0]!, 'ใบสุดท้าย');
    expect(codes(a)).toEqual([]);
  });

  it('includes what a copy brings along: a column or a board with very many checklist lines is not copied', async () => {
    const { cs, house } = await crew(1);
    const [a] = cs;
    const { id, lists } = await kit(a, 'รายการยาว', { kit: undefined, initialLists: ['ก'] });
    const k = await card(a, lists[0]!, 'ใบเดียว');
    a.send({ t: 'tk.check.add', card: k.id, title: 'เช็กลิสต์' });
    await a.next('tk.card', (m) => m.card.id === k.id);
    await sql(
      house,
      `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 50001)
       INSERT INTO tk_items(chk, card, text, pos) SELECT (SELECT MAX(id) FROM tk_checks), ?, 'x', 'a' || i FROM n`,
      k.id,
    );
    a.send({ t: 'tk.list.copy', id: lists[0]!, name: 'สำเนา' });
    expect(await code(a)).toBe('tk_limit');
    a.send({ t: 'tk.board.copy', from: id, name: 'ทั้งบอร์ด', cards: true });
    expect(await code(a)).toBe('tk_limit');
    // the board alone still is
    a.send({ t: 'tk.board.copy', from: id, name: 'โครงบอร์ด', ref: 'c' });
    await a.next('tk.board.created', (m) => m.ref === 'c');
  });
});

describe('the reminder clock', () => {
  it('is left to the alarm while there are very many dates and rules, and is exact after it', async () => {
    const { cs, house } = await crew(1);
    const [a] = cs;
    const { id, lists } = await kit(a, 'วันที่เยอะ', { kit: undefined, initialLists: ['ก'] });
    await fill(house, id, lists[0]!, 1500, 'due', "'2090-01-01'");
    for (const name of ['r1', 'r2', 'r3']) {
      a.send({ t: 'tk.rule.add', board: id, name, trig: { on: 'due', mins: 0 }, acts: [{ do: 'done', on: true }] });
      await a.next('tk.rule', (m) => m.rule.name === name);
    }
    const before = Date.now();
    await card(a, lists[0]!, 'กำหนดก่อนใคร', { due: '2080-01-01' });
    expect(await wake(house)).toBeLessThanOrEqual(Date.now() + 30_000);
    expect(await wake(house)).toBeGreaterThan(before);
    await scan(house);
    // the day before the first of them, in Bangkok
    const first = new Date(await wake(house)).toISOString();
    expect(first.slice(0, 10) >= '2079-12-30' && first.slice(0, 10) <= '2080-01-01', first).toBe(true);
  });

  it('runs a limited part of the rules at a time, for every board its share, and the rest a little later', async () => {
    const { cs, house } = await crew(2);
    const [owner, member] = cs;
    const heavy = await kit(member, 'หนัก', { kit: undefined, initialLists: ['ก', 'ข'] });
    const light = await kit(owner, 'เบา', { kit: undefined, initialLists: ['ก'] });
    const sorts = Array.from({ length: 8 }, (_, i) => ({
      do: 'sort',
      list: heavy.lists[0]!,
      by: i % 2 ? 'due' : 'title',
    }));
    const rule = async (c: Client, board: number, acts: unknown) => {
      c.send({ t: 'tk.rule.add', board, name: 'ตามเวลา', trig: { on: 'due', mins: 0 }, acts });
      await c.next('tk.rule', (m) => m.rule.board === board);
    };
    await rule(member, heavy.id, sorts);
    await rule(owner, light.id, [{ do: 'done', on: true }]);
    await fill(house, heavy.id, heavy.lists[0]!, 400, 'due', "'2026-01-0' || (1 + i % 9)");
    await fill(house, light.id, light.lists[0]!, 1, 'due', "'2026-01-05'");
    // a rule makes up for nothing older than itself: as if these had been here all along
    await sql(house, 'UPDATE tk_rules SET at = 0');
    const ran = () => count(house, "tk_sent WHERE key LIKE 'sys:rule:%'");
    await scan(house);
    const first = await ran();
    expect(first).toBeGreaterThan(1);
    expect(first).toBeLessThan(200);
    expect(await count(house, 'tk_cards WHERE board = ? AND done = 1', light.id)).toBe(1);
    // the house has some time for everything else first, and then it goes on by itself
    await scan(house);
    expect(await ran()).toBe(first);
    const next = await wake(house);
    expect(next).toBeGreaterThan(Date.now() + 5_000);
    expect(next).toBeLessThanOrEqual(Date.now() + 30_000);
    await sql(house, "UPDATE kv SET v = '0' WHERE k = 'tk:rest'");
    await scan(house);
    expect(await ran()).toBeGreaterThan(first);
  });

  it('runs what one card sets off up to a limit, and says that some of it was left out', async () => {
    const { cs, house } = await crew(2);
    const [owner, member] = cs;
    const { id, lists } = await kit(member, 'กฎเยอะ', { kit: undefined, initialLists: ['ก', 'ข'] });
    await fill(house, id, lists[0]!, 1900, 'due', "'2090-01-0' || (1 + i % 9)");
    const acts = Array.from({ length: 8 }, (_, i) => ({ do: 'sort', list: lists[0]!, by: i % 2 ? 'due' : 'title' }));
    for (let i = 0; i < 12; i++) member.send({ t: 'tk.rule.add', board: id, name: `r${i}`, trig: { on: 'add' }, acts });
    await member.next('tk.rule', (m) => m.rule.name === 'r11');
    member.msgs.length = 0;
    member.send({ t: 'tk.card.add', list: lists[0]!, title: 'หนึ่ง', more: ['สอง', 'สาม', 'สี่'] });
    expect((await member.next('tk.rule.left')).cards).toBeGreaterThan(0);
    // the cards are there all the same, and the house is there for the others
    expect(await count(house, "tk_cards WHERE title IN ('หนึ่ง', 'สอง', 'สาม', 'สี่')")).toBe(4);
    await settle(owner);
  });
});

describe('room for everybody', () => {
  it('leaves boards of the house to the others, however many one member makes and closes', async () => {
    const { cs, people, house } = await crew(2);
    const [owner, member] = cs;
    const add = async (c: Client, ref: string) => {
      c.msgs.length = 0;
      c.send({ t: 'tk.board.add', name: ref, ref });
      const m = await waitFor(() => c.msgs.find((x) => x.t === 'tk.board.created' || x.t === 'error'));
      return m.t === 'error' ? m.code : m.t === 'tk.board.created' ? m.board : 0;
    };
    const first = await add(member, 'x0');
    // eighteen more of theirs that are closed, straight into the store
    await sql(
      house,
      `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 18)
       INSERT INTO tk_boards(name, by, at, closed) SELECT 'ปิด' || i, ?, 1, 1 FROM n`,
      people[1]!.uid,
    );
    expect(await add(member, 'x19')).toBeTypeOf('number');
    member.send({ t: 'tk.board.close', board: first as number, on: true });
    await settle(member);
    expect(await add(member, 'x20')).toBe('tk_limit');
    expect(await add(owner, 'ของบ้าน')).toBeTypeOf('number');
  });

  it('does not open more than ten boards of one person again', async () => {
    const { cs, people, house } = await crew(1);
    const [a] = cs;
    await sql(
      house,
      `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 11)
       INSERT INTO tk_boards(name, by, at, closed) SELECT 'บ' || i, ?, 1, CASE WHEN i > 10 THEN 1 END FROM n`,
      people[0].uid,
    );
    await sql(house, "INSERT INTO tk_members(board, uid, role, at) SELECT id, by, 'admin', 1 FROM tk_boards");
    const [{ id }] = (await sql<{ id: number }>(house, 'SELECT id FROM tk_boards WHERE closed IS NOT NULL')) as [
      { id: number },
    ];
    a.send({ t: 'tk.board.close', board: id, on: false });
    expect(await code(a)).toBe('tk_limit');
    const [{ other }] = (await sql<{ other: number }>(
      house,
      "SELECT id AS other FROM tk_boards WHERE name = 'บ1'",
    )) as [{ other: number }];
    a.send({ t: 'tk.board.close', board: other, on: true });
    a.send({ t: 'tk.board.close', board: id, on: false });
    await settle(a);
    expect(await sql(house, 'SELECT closed FROM tk_boards WHERE id = ?', id)).toEqual([{ closed: null }]);
  });

  it('counts a template that becomes a card like a new card', async () => {
    const { cs, house } = await crew(1);
    const [a] = cs;
    const { id, lists } = await kit(a, 'เต็ม', { kit: undefined, initialLists: ['ก'] });
    const template = await card(a, lists[0]!, 'แม่แบบ');
    a.send({ t: 'tk.card.edit', id: template.id, tpl: true });
    await settle(a);
    await fill(house, id, lists[0]!, 2000);
    a.send({ t: 'tk.card.edit', id: template.id, tpl: false });
    expect(await code(a)).toBe('tk_limit');
    await sql(house, "DELETE FROM tk_cards WHERE title = 'c7'");
    a.send({ t: 'tk.card.edit', id: template.id, tpl: false });
    await settle(a);
    expect(await sql(house, 'SELECT tpl FROM tk_cards WHERE id = ?', template.id)).toEqual([{ tpl: 0 }]);
  });
});

it('finds what people really look for: long Thai words, signs, either case, and with every filter full', async () => {
  const { cs } = await crew(1);
  const [a] = cs;
  const { id, lists } = await kit(a, 'ค้นหา', { kit: undefined, initialLists: ['ก'] });
  const long = 'รายงานการประชุมเชิงปฏิบัติการประจำปีงบประมาณ';
  await card(a, lists[0]!, `${long} 2570`);
  await card(a, lists[0]!, 'ลด 100% ทุก_ชิ้น');
  await card(a, lists[0]!, 'Release Plan');
  await card(a, lists[0]!, 'ลด 1000 บาท');
  const find = async (q: string, f?: Record<string, unknown>) => {
    a.send({ t: 'tk.search', q, ...(f ? { f } : {}) });
    return (await a.next('tk.found', (m) => m.q === q)).hits.map((c) => c.title);
  };
  expect(await find(long)).toEqual([`${long} 2570`]);
  expect(await find('100%')).toEqual(['ลด 100% ทุก_ชิ้น']);
  expect(await find('ก_ช')).toEqual(['ลด 100% ทุก_ชิ้น']);
  expect(await find('release plan')).toEqual(['Release Plan']);
  expect(await find('RELEASE')).toEqual(['Release Plan']);
  // twenty of everything, twice over: more values than one query of the store takes
  const ids = (first: number) => [first, ...Array.from({ length: 19 }, (_, i) => 900_000 + i)];
  const nobody = Array.from({ length: 20 }, (_, i) => `u_${i}`);
  const not = { who: nobody, label: ids(800_000), board: ids(800_000), list: ids(800_000) };
  expect(await find('plan', { board: ids(id), list: ids(lists[0]!), not })).toEqual(['Release Plan']);
  expect(await find('plan', { who: nobody, label: ids(1), board: ids(id), list: ids(lists[0]!), not })).toEqual([]);
});

it('marks a whole page of notices as read at once', async () => {
  const { cs, people, house } = await crew(2);
  const [, member] = cs;
  const uid = people[1]!.uid;
  await sql(
    house,
    `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 100)
     INSERT INTO tk_notice(uid, kind, board, card, actor, at) SELECT ?, 'update', 1, 1, '', i FROM n`,
    uid,
  );
  const ids = (await sql<{ id: number }>(house, 'SELECT id FROM tk_notice WHERE uid = ?', uid)).map((r) => r.id);
  expect(ids).toHaveLength(100);
  member.send({ t: 'tk.notice.read', ids });
  await waitFor(async () => (await count(house, 'tk_notice WHERE uid = ? AND read = 0', uid)) === 0 || undefined);
  expect(codes(member)).toEqual([]);
});
