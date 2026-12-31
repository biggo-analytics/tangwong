import { SELF } from 'cloudflare:test';
import { TK_MAX_BOARDS_PER_PERSON, type TkBoardSummary } from '@tangwong/protocol';
import { dayOf, plusDays } from '@tangwong/protocol/task-logic';
import { expect, it } from 'vitest';
import { csvCell, IMPORT_BYTES } from '../src/task-io';
import { api, json, ORIGIN, signup } from './helpers';
import { type Client, card, crew, kit, scan, settle, sql } from './task-helpers';

/* A board as a file, and a file as a new board (ADR 0050). */

const today = dayOf(Date.now());
type Body = Record<string, unknown>;

const file = (house: string, board: number, format: string, cookie: string) =>
  api(`/api/houses/${house}/tasks/boards/${board}/export?format=${format}`, { cookie });
const put = (house: string, cookie: string, body: BodyInit) =>
  SELF.fetch(`${ORIGIN}/api/houses/${house}/task-files?import`, {
    method: 'POST',
    headers: { Cookie: cookie, Origin: ORIGIN, 'Content-Type': 'application/octet-stream' },
    body,
  });
const bring = (house: string, cookie: string, board: Body) => put(house, cookie, JSON.stringify(board));
const refused = async (res: Promise<Response>) => {
  const r = await res;
  return [r.status, (await json<{ error: string }>(r)).error];
};
const opened = async (c: Client, board: number) => {
  c.send({ t: 'tk.open', board });
  return c.next('tk.board', (m) => m.board.id === board);
};
/** The least a board can be. */
const small = (over: Body = {}): Body => ({ name: 'เล็ก', from: 'csv', lists: [{ name: 'รอทำ' }], cards: [], ...over });

it('writes a CSV that a spreadsheet opens in Thai and runs nothing from', async () => {
  const { cs, people, house } = await crew(1);
  const [a] = cs;
  const { id, lists, snap } = await kit(a, 'งบ "ลับ"');
  const label = snap.labels[0]!;
  const k = await card(a, lists[0]!, '=HYPERLINK("http://example.com","กด")', {
    due: '2026-12-31',
    dueTime: '18:00',
    lbs: [label.id],
    who: [people[0].uid],
  });
  a.send({ t: 'tk.card.edit', id: k.id, desc: 'บรรทัดแรก\n@บรรทัดสอง' });
  a.send({ t: 'tk.field.add', board: id, name: '+ยอด', type: 'number' });
  const f = (await a.next('tk.field')).field;
  a.send({ t: 'tk.val.set', card: k.id, field: f.id, value: -5 });
  await settle(a);

  const res = await file(house, id, 'csv', people[0].cookie);
  expect(res.status).toBe(200);
  expect(res.headers.get('Content-Type')).toBe('text/csv; charset=utf-8');
  // characters that no file name may have are gone from it
  expect(decodeURIComponent(res.headers.get('Content-Disposition')!)).toBe(
    `attachment; filename*=UTF-8''งบ  ลับ ${today}.csv`,
  );
  const bytes = new Uint8Array(await res.arrayBuffer());
  expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
  const [head, ...rows] = new TextDecoder().decode(bytes).trimEnd().split('\r\n');
  expect(head!.split(',').slice(0, 3)).toEqual(['คอลัมน์', 'การ์ด', 'รายละเอียด']);
  expect(head!.endsWith(",'+ยอด")).toBe(true);
  // the formula and the name of the field are text; the number is still a number
  expect(rows).toEqual([
    `รอทำ,"'=HYPERLINK(""http://example.com"",""กด"")","บรรทัดแรก\n@บรรทัดสอง",${label.name},ต้น,,2026-12-31,18:00,,,,,,,0,${today},,-5`,
  ]);
});

it('keeps every kind of formula from running, and nothing else from being itself', () => {
  for (const s of ['=1+1', '+1', '-1', '@SUM(A1)', '\tx', '\rx', '＝1', '＋1', '－1', '＠x'])
    expect(csvCell(s).replaceAll('"', '')[0]).toBe("'");
  expect(csvCell(-1.5)).toBe('-1.5');
  expect(csvCell('ก,ข "ค"')).toBe('"ก,ข ""ค"""');
  expect(csvCell('a=b')).toBe('a=b');
  expect(csvCell('ก'.repeat(40_000)).length).toBeLessThan(32_767);
});

it('lets out a board only to who may open it', async () => {
  const { cs, people, house } = await crew(2);
  const [a, b] = cs;
  const { id } = await kit(a, 'เฉพาะเรา');
  const bee = people[1]!.cookie;
  expect(await refused(file(house, id, 'csv', bee))).toEqual([404, 'tk_not_found']);
  expect(await refused(file(house, 999_999, 'json', people[0].cookie))).toEqual([404, 'tk_not_found']);
  expect(await refused(file(house, id, 'xlsx', people[0].cookie))).toEqual([400, 'bad_format']);
  a.send({ t: 'tk.board.edit', board: id, vis: 'house' });
  await b.next('tk.boards', (m) => m.boards.some((x) => x.id === id));
  expect((await file(house, id, 'json', bee)).status).toBe(200);
  // someone of another house gets nothing, and makes nothing
  const other = (await signup('คนนอก')).cookie;
  expect((await file(house, id, 'csv', other)).status).toBe(403);
  expect((await bring(house, other, small())).status).toBe(403);
  expect((await api(`/api/houses/${house}/tasks/boards/${id}/export?format=csv`)).status).toBe(401);
});

it('has names for people in the words of a rule too, as nobody else needs their ids', async () => {
  const { cs, people, house } = await crew(2);
  const [a] = cs;
  const bee = people[1]!.uid;
  const { id } = await kit(a, 'กฎ', { members: [bee] });
  const acts = [{ do: 'comment', text: `<@${bee}> ช่วยดูด้วย` }];
  a.send({ t: 'tk.rule.add', board: id, name: 'ทัก', trig: { on: 'done' }, acts });
  await a.next('tk.rule', (m) => m.rule.name === 'ทัก');
  const text = await (await file(house, id, 'json', people[0].cookie)).text();
  expect(text).not.toContain(bee);
  expect(text).toContain('@แพรว ช่วยดูด้วย');
});

it('stops a download when its reader leaves the board, and leaves out a card that went to another one', async () => {
  const { cs, people, house } = await crew(2);
  const [a] = cs;
  const bee = people[1]!;
  const open = { members: [bee.uid], kit: undefined, initialLists: ['ก'] };
  const { id, lists } = await kit(a, 'ลับ', open);
  const elsewhere = await kit(a, 'ที่อื่น', open);
  // parts too big to be ready before anybody reads them
  await sql(
    house,
    `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 1000)
     INSERT INTO tk_cards(board, list, title, pos, created, active, descr)
     SELECT ?, ?, 'c' || i, printf('a%05d', i) || 'V', 1, 1, printf('%.*c', 4000, 'd') FROM n`,
    id,
    lists[0]!,
  );
  const reading = async (cookie: string) => {
    const res = await file(house, id, 'json', cookie);
    expect(res.status).toBe(200);
    const reader = res.body!.getReader();
    await reader.read();
    const text = new TextDecoder();
    return async () => {
      let rest = '';
      for (;;) {
        const { done, value } = await reader.read();
        if (done) return rest;
        rest += text.decode(value, { stream: true });
      }
    };
  };
  const [theirs, mine] = [await reading(bee.cookie), await reading(people[0].cookie)];
  a.send({ t: 'tk.board.member', board: id, uid: bee.uid, role: 'none' });
  const last = (
    await sql<{ id: number }>(house, "SELECT id FROM tk_cards WHERE title IN ('c999', 'c1000') ORDER BY id")
  ).map((r) => r.id) as [number, number];
  a.send({ t: 'tk.card.edit', id: last[0], desc: 'เขียนหลังจากนั้น' });
  a.send({ t: 'tk.card.move', id: last[1], list: elsewhere.lists[0]! });
  await settle(a);
  await expect(theirs()).rejects.toThrow();
  const rest = await mine();
  expect(rest).toContain('เขียนหลังจากนั้น');
  expect(rest).toContain('"c998"');
  expect(rest).not.toContain('"c1000"');
});

it('makes so many files a minute for one person', async () => {
  const { cs, people, house } = await crew(1);
  const { id } = await kit(cs[0], 'หลายไฟล์');
  const statuses: number[] = [];
  // (a new minute may begin on the way, and then thirty more are fine)
  for (let i = 0; i < 70 && statuses.at(-1) !== 429; i++)
    statuses.push((await file(house, id, 'csv', people[0].cookie)).status);
  expect(statuses.at(-1)).toBe(429);
  expect(statuses.length).toBeGreaterThan(10);
});

it('makes a whole board of a file, and the same file of the board', async () => {
  const { cs, people, house } = await crew(2);
  const [a, b] = cs;
  const [ann, bee] = [people[0], people[1]!];
  const due = plusDays(today, 9);
  const at = Date.UTC(2026, 9, 5, 3);
  const cards = [
    {
      list: 1,
      title: 'มีครบ',
      desc: 'บรรทัดแรก\nบรรทัดสอง',
      labels: [1, 2],
      who: [bee.uid, 'uStranger'],
      start: today,
      due,
      time: '17:00',
      rem: 'ก่อน 2 วัน',
      rep: 'ทุกสัปดาห์',
      pts: 2.5,
      sprint: 2,
      cover: { val: '#e9a23b', size: 'full' },
      vals: [
        [1, 1500],
        [2, 'ตรวจ'],
        [2, 'ไม่มีตัวเลือกนี้'],
      ],
      checks: [
        {
          title: 'ขั้นตอน',
          items: [
            { text: 'หนึ่ง', done: true },
            { text: 'สอง', who: bee.uid, due },
          ],
        },
      ],
      links: [{ url: 'https://example.com/a', name: 'อ้างอิง' }],
      comments: ['**คนเดิม** · 1 ต.ค. 2569\nเห็นด้วย'],
      at,
      last: at + 5000,
    },
    { list: 1, title: 'ใบที่สอง', at },
    { list: 3, title: 'เสร็จไปแล้ว', at },
    { list: 1, title: 'แบบการ์ด', tpl: true, at },
    { list: 2, title: 'เก็บแล้ว', arch: true, at },
    { list: 4, title: 'ในคอลัมน์เก่า', at },
  ];
  const board = {
    name: 'จากที่อื่น',
    from: 'trello',
    desc: 'งานทั้งหมด',
    color: '#3f6fb5',
    members: [bee.uid, 'uStranger'],
    lists: [
      { name: 'รอทำ', color: '#3a8fd8' },
      { name: 'กำลังทำ', lim: 3, stage: 'doing' },
      { name: 'เสร็จแล้ว', stage: 'done' },
      { name: 'เก่าเก็บ', arch: true },
    ],
    labels: [
      { name: 'ด่วน', color: '#e5484d' },
      { name: '', color: '#2c9d6a' },
    ],
    fields: [
      { name: 'งบ', type: 'number' },
      { name: 'ขั้น', type: 'drop', opts: ['ร่าง', 'ตรวจ'], front: true },
    ],
    sprints: [
      { name: 'Sprint 1', goal: 'เริ่ม', start: '2026-12-01', end: '2026-12-14', state: 'done', ended: at },
      { name: 'Sprint 2', state: 'on', start: today, end: due },
      { name: 'Sprint 3', state: 'on' },
    ],
    rules: [
      { name: 'ปิดงาน', trig: { on: 'done' }, acts: [{ do: 'move', list: 3, top: true }] },
      {
        name: 'ส่งต่อ',
        trig: { on: 'move', list: 2 },
        acts: [
          { do: 'who', uid: bee.uid, on: true },
          { do: 'who', uid: 'uStranger', on: true },
          { do: 'label', label: 1, on: true },
        ],
        off: true,
      },
      { name: 'คอลัมน์ในคลัง', trig: { on: 'add', list: 4 }, acts: [{ do: 'done', on: true }] },
      { name: 'ไม่รู้จัก', trig: { on: 'dance' }, acts: [{ do: 'sing' }] },
    ],
    cards,
  };
  const res = await bring(house, ann.cookie, board);
  expect(res.status).toBe(201);
  const { board: id } = await json<{ board: number }>(res);

  // the other person is told of the board they are on now
  const told = (m: { boards: TkBoardSummary[] }) => m.boards.find((x) => x.id === id);
  expect(told(await b.next('tk.boards', (m) => !!told(m)))).toMatchObject({ name: 'จากที่อื่น', role: 'member' });
  const got = await opened(a, id);
  expect(got.board).toMatchObject({ role: 'admin', desc: 'งานทั้งหมด', color: '#3f6fb5', vis: 'members' });
  expect(got.members.map((m) => [m.uid, m.role]).sort()).toEqual(
    [
      [ann.uid, 'admin'],
      [bee.uid, 'member'],
    ].sort(),
  );
  expect(got.lists.map((l) => [l.name, l.stage ?? '', l.lim ?? 0])).toEqual([
    ['รอทำ', '', 0],
    ['กำลังทำ', 'doing', 3],
    ['เสร็จแล้ว', 'done', 0],
  ]);
  const [full, second, finished] = ['มีครบ', 'ใบที่สอง', 'เสร็จไปแล้ว'].map((t) => got.cards.find((c) => c.title === t)!);
  // the card in the old column is there, out of sight like the column
  expect(got.cards.filter((c) => got.lists.some((l) => l.id === c.list))).toHaveLength(3);
  expect(full).toMatchObject({
    list: got.lists[0]!.id,
    who: [bee.uid],
    due,
    dueTime: '17:00',
    pts: 2.5,
    ck: [1, 2],
    com: 1,
    links: 1,
    created: at,
    active: at + 5000,
    by: ann.uid,
    done: false,
  });
  expect(full!.lbs).toHaveLength(2);
  expect(full!.pos < second!.pos).toBe(true);
  // what lies in the column for finished work is finished
  expect(finished!.done).toBe(true);
  expect(got.templates.map((c) => c.title)).toEqual(['แบบการ์ด']);
  // one sprint runs at a time; rules about what is not there stay behind, whole or in part. One about a column in the
  // archive waits for it
  expect(got.sprints!.map((s) => s.state)).toEqual(['done', 'on', 'plan']);
  expect(got.rules!.map((r) => [r.name, r.acts.length, !!r.off])).toEqual([
    ['ปิดงาน', 1, false],
    ['ส่งต่อ', 2, true],
    ['คอลัมน์ในคลัง', 1, false],
  ]);
  a.send({ t: 'tk.activity', board: id });
  expect((await a.next('tk.activity')).log.at(-1)).toMatchObject({
    uid: ann.uid,
    kind: 'board.add',
    data: { from: 'trello', cards: 6 },
  });

  // out again: the same board with names in place of ids
  const text = await (await file(house, id, 'json', bee.cookie)).text();
  for (const p of people) expect(text).not.toContain(p.uid);
  const out = JSON.parse(text) as Body & { cards: Body[]; rules: Body[] };
  expect(out).toMatchObject({
    format: 'tangwong.board',
    v: 1,
    name: board.name,
    desc: board.desc,
    lists: board.lists,
    labels: board.labels,
    fields: [
      { name: 'งบ', type: 'number', opts: [], front: false },
      { name: 'ขั้น', type: 'drop', opts: ['ร่าง', 'ตรวจ'], front: true },
    ],
  });
  expect(out.rules[1]).toMatchObject({
    trig: { on: 'move', list: 2 },
    acts: [
      { do: 'who', uid: '@แพรว', on: true },
      { do: 'label', label: 1, on: true },
    ],
    off: true,
  });
  expect(out.rules[2]).toMatchObject({ name: 'คอลัมน์ในคลัง', trig: { on: 'add', list: 4 } });
  const { vals, comments, ...given } = cards[0]!;
  const mine = out.cards.find((c) => c.title === 'มีครบ')!;
  expect(mine).toMatchObject({
    ...given,
    who: ['แพรว'],
    vals: vals!.slice(0, 2),
    checks: [
      {
        title: 'ขั้นตอน',
        items: [
          { text: 'หนึ่ง', done: true },
          { text: 'สอง', who: 'แพรว', due },
        ],
      },
    ],
    comments: [{ by: 'ต้น', text: comments![0] }],
  });
  expect(out.cards.map((c) => c.title)).toEqual(['มีครบ', 'ใบที่สอง', 'แบบการ์ด', 'เก็บแล้ว', 'เสร็จไปแล้ว', 'ในคอลัมน์เก่า']);
});

it('does not ring the bell for the old dates of an imported board', async () => {
  const { cs, people, house } = await crew(2);
  const bee = people[1]!;
  const who = [bee.uid];
  const late = plusDays(today, -3);
  const res = await bring(
    house,
    people[0].cookie,
    small({
      members: who,
      cards: [
        { list: 1, title: 'เลยมาแล้ว', due: late, who },
        { list: 1, title: 'มีรายการค้าง', checks: [{ title: 'ก', items: [{ text: 'ข', due: late, who: bee.uid }] }] },
        { list: 1, title: 'ยังไม่ถึง', due: plusDays(today, 5), who },
      ],
    }),
  );
  expect(res.status).toBe(201);
  await settle(cs[0]);
  await scan(house);
  expect(await sql(house, "SELECT card FROM tk_notice WHERE kind = 'due'")).toEqual([]);
  // a date given here still rings
  const { board } = await json<{ board: number }>(res);
  const list = (await opened(cs[0], board)).lists[0]!.id;
  await card(cs[0], list, 'เพิ่งตั้ง', { due: today, who });
  await scan(house);
  expect(await sql(house, "SELECT uid FROM tk_notice WHERE kind = 'due'")).toEqual([{ uid: bee.uid }]);
});

it('takes a board whole or not at all, within the limits of a board', async () => {
  const { cs, people, house } = await crew(2);
  const me = people[0].cookie;
  const one = { list: 1, title: 'งาน' };
  const many = (n: number, over: Body = {}) => Array.from({ length: n }, () => ({ ...one, ...over }));
  for (const bad of [
    'ไม่ใช่ JSON',
    '[]',
    JSON.stringify(small({ name: ' ' })),
    JSON.stringify(small({ from: 'elsewhere' })),
    JSON.stringify(small({ lists: [] })),
    JSON.stringify(small({ lists: Array.from({ length: 51 }, () => ({ name: 'ก' })) })),
    JSON.stringify(small({ cards: [{ ...one, due: '2026-02-31' }] })),
    JSON.stringify(small({ cards: [{ ...one, title: 'สอง\nบรรทัด' }] })),
    JSON.stringify(small({ cards: [{ ...one, links: [{ url: 'javascript:alert(1)' }] }] })),
    JSON.stringify(small({ cards: [{ ...one, cover: { val: 'url(//example.com)', size: 'half' } }] })),
  ])
    expect(await refused(put(house, me, bad)), bad.slice(0, 80)).toEqual([400, 'bad_board']);
  expect(await refused(put(house, me, 'x'.repeat(IMPORT_BYTES + 1)))).toEqual([413, 'board_too_large']);
  expect(await refused(bring(house, me, small({ cards: [{ ...one, list: 2 }] })))).toEqual([403, 'tk_bad_target']);
  expect(await refused(bring(house, me, small({ project: 77 })))).toEqual([403, 'tk_bad_target']);
  // more open cards than a board holds, and more rows than one request may write
  expect(await refused(bring(house, me, small({ cards: many(2001) })))).toEqual([413, 'board_too_large']);
  const said = Array.from({ length: 450 }, () => 'ก');
  expect(await refused(bring(house, me, small({ cards: many(90, { comments: said }) })))).toEqual([
    413,
    'board_too_large',
  ]);
  expect(await sql(house, 'SELECT id FROM tk_boards')).toEqual([]);
  expect(await sql(house, 'SELECT id FROM tk_cards')).toEqual([]);

  // a project I can see takes it in
  cs[0].send({ t: 'tk.project.add', name: 'ย้ายมา', ref: 'p' });
  const project = (await cs[0].next('tk.project.created')).id;
  const res = await bring(house, me, small({ project, vis: 'house', cards: many(120) }));
  const { board } = await json<{ board: number }>(res);
  const got = await opened(cs[1], board);
  expect(got.board).toMatchObject({ project, vis: 'house', role: null });
  expect(got.cards).toHaveLength(120);
  expect(new Set(got.cards.map((c) => c.pos)).size).toBe(120);

  // as many boards as anybody can have open, and not one more
  for (let i = 1; i < TK_MAX_BOARDS_PER_PERSON; i++) expect((await bring(house, me, small())).status).toBe(201);
  expect(await refused(bring(house, me, small()))).toEqual([409, 'tk_boards_full']);
});
