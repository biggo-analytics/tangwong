import type { TkAct, TkLogEntry, TkRule, TkTrigger } from '@tangwong/protocol';
import { beforeEach, describe, expect, it } from 'vitest';
import { TaskStore } from '../src/lib/tasks';
import { type Board, bind, boards } from '../src/ui/tasks/data';
import {
  type Choice,
  csvRows,
  dayFrom,
  matchPeople,
  type Plan,
  readBoard,
  rulesFor,
  textOf,
  toImport,
} from '../src/ui/tasks/tools/read';
import {
  autoName,
  broken,
  type Draft,
  doText,
  foldLog,
  ideas,
  ownName,
  ruleText,
  whenText,
} from '../src/ui/tasks/tools/say';

/* Files of other programs read into a board, and the board's rules and history in words. All of it is invented. */

const read = (data: unknown, name = 'board.json') =>
  readBoard(typeof data === 'string' ? data : JSON.stringify(data), name) as Plan;
const choice = (over: Partial<Choice> = {}): Choice => ({
  name: '',
  vis: 'members',
  who: {},
  archived: false,
  comments: true,
  finish: true,
  ...over,
});

/** A small board as Trello writes it: things point at each other by id, and `pos` says the order. */
const TRELLO = {
  name: 'ร้านกาแฟ',
  desc: 'เปิดสาขาใหม่',
  prefs: { backgroundColor: '#0079BF' },
  lists: [
    { id: 'l2', name: 'Doing', pos: 2, closed: false },
    { id: 'l1', name: 'To Do', pos: 1, closed: false },
    { id: 'l3', name: 'Done', pos: 3, closed: false },
    { id: 'l9', name: 'ปีที่แล้ว', pos: 0.5, closed: true },
  ],
  labels: [
    { id: 'g', name: 'ด่วน', color: 'red_dark' },
    { id: 'h', name: '', color: null },
  ],
  members: [
    { id: 'm1', fullName: 'แพรว ใจดี', username: 'praew' },
    { id: 'm2', fullName: '', username: 'boy_x' },
  ],
  customFields: [
    { id: 'f1', name: 'งบ', type: 'number', pos: 1, display: { cardFront: true } },
    {
      id: 'f2',
      name: 'ขั้น',
      type: 'list',
      pos: 2,
      options: [
        { id: 'o2', value: { text: 'ตรวจ' }, pos: 2 },
        { id: 'o1', value: { text: 'ร่าง' }, pos: 1 },
      ],
    },
    { id: 'f3', name: 'อนุมัติ', type: 'checkbox', pos: 3 },
    { id: 'f4', name: 'นัด', type: 'date', pos: 4 },
  ],
  cards: [
    {
      id: '6901a0800000000000000001',
      name: 'หาทำเล',
      desc: 'ใกล้**รถไฟฟ้า**',
      idList: 'l1',
      pos: 5,
      idLabels: ['g', 'gone'],
      idMembers: ['m1', 'm2'],
      start: '2026-12-01T01:00:00.000Z',
      due: '2026-12-31T18:30:00.000Z',
      dueReminder: 60,
      dateLastActivity: '2026-12-05T02:00:00.000Z',
      dueComplete: false,
      cover: { color: 'orange', size: 'normal' },
      attachments: [
        { name: 'แผนที่.png', url: 'https://trello.com/1/cards/1/attachments/2/download/map.png', isUpload: true },
        { name: 'ประกาศ', url: 'https://example.com/ad', isUpload: false },
        { name: 'ในเครื่อง', url: 'file:///secret', isUpload: false },
      ],
      customFieldItems: [
        { idCustomField: 'f1', value: { number: '25000.5' } },
        { idCustomField: 'f2', idValue: 'o2', value: null },
        { idCustomField: 'f3', value: { checked: 'true' } },
        { idCustomField: 'f4', value: { date: '2026-12-09T17:30:00.000Z' } },
      ],
    },
    { id: '6901a0800000000000000002', name: 'ใบแรกตามลำดับ', idList: 'l1', pos: 1, dueComplete: true },
    { id: '6901a0800000000000000003', name: 'ลืมติ๊ก', idList: 'l3', pos: 1 },
    { id: '6901a0800000000000000004', name: 'เก็บแล้ว', idList: 'l2', pos: 1, closed: true },
    { id: '6901a0800000000000000005', name: 'ของเก่า', idList: 'l9', pos: 1 },
    { id: '6901a0800000000000000006', name: 'แบบ', idList: 'l2', pos: 2, isTemplate: true },
  ],
  checklists: [
    { idCard: '6901a0800000000000000001', name: 'หลัง', pos: 2, checkItems: [] },
    {
      idCard: '6901a0800000000000000001',
      name: 'ก่อน',
      pos: 1,
      checkItems: [
        { name: 'สอง', pos: 2, state: 'incomplete', idMember: 'm1', due: '2026-12-10T10:00:00.000Z' },
        { name: 'หนึ่ง', pos: 1, state: 'complete' },
      ],
    },
  ],
  actions: [
    {
      type: 'commentCard',
      date: '2026-12-02T03:00:00.000Z',
      memberCreator: { fullName: 'แพรว ใจดี' },
      data: { text: 'อันหลัง', card: { id: '6901a0800000000000000001' } },
    },
    { type: 'updateCard', date: '2026-12-02T02:00:00.000Z', data: { card: { id: '6901a0800000000000000001' } } },
    {
      type: 'commentCard',
      date: '2026-12-01T03:00:00.000Z',
      memberCreator: { username: 'boy_x' },
      data: { text: 'อันแรก', card: { id: '6901a0800000000000000001' } },
    },
  ],
};

describe('a Trello export', () => {
  it('becomes a board with all that a board here can hold', () => {
    const p = read(TRELLO);
    expect(p).toMatchObject({ from: 'trello', name: 'ร้านกาแฟ', desc: 'เปิดสาขาใหม่', color: '#0079BF', old: false });
    expect(p.lists.map((l) => [l.name, l.arch])).toEqual([
      ['ปีที่แล้ว', true],
      ['To Do', false],
      ['Doing', false],
      ['Done', false],
    ]);
    expect(p.labels).toEqual([
      { name: 'ด่วน', color: '#e5484d' },
      { name: '', color: '#5b6472' },
    ]);
    expect(p.fields).toEqual([
      { name: 'งบ', type: 'number', opts: [], front: true },
      { name: 'ขั้น', type: 'drop', opts: ['ร่าง', 'ตรวจ'], front: false },
      { name: 'อนุมัติ', type: 'check', opts: [], front: false },
      { name: 'นัด', type: 'date', opts: [], front: false },
    ]);
    expect(p.people).toEqual(['แพรว ใจดี', 'boy_x']);
    // the file itself stays there; a link says where it is, and one that opens nothing goes
    expect(p.files).toBe(1);
    const c = p.cards.find((x) => x.title === 'หาทำเล')!;
    expect(c).toMatchObject({
      list: 2,
      desc: 'ใกล้**รถไฟฟ้า**',
      labels: [1],
      who: ['แพรว ใจดี', 'boy_x'],
      start: '2026-12-01',
      // half past six in the evening of London is the next day here
      due: '2027-01-01',
      time: '01:30',
      rem: 'ก่อน 1 ชม.',
      cover: { val: '#e9a23b', size: 'half' },
      vals: [
        [1, 25000.5],
        [2, 'ตรวจ'],
        [3, true],
        [4, '2026-12-10'],
      ],
      checks: [
        {
          title: 'ก่อน',
          items: [
            { text: 'หนึ่ง', done: true },
            { text: 'สอง', who: 'แพรว ใจดี', due: '2026-12-10' },
          ],
        },
        { title: 'หลัง', items: [] },
      ],
      links: [
        { url: 'https://trello.com/1/cards/1/attachments/2/download/map.png', name: 'แผนที่.png' },
        { url: 'https://example.com/ad', name: 'ประกาศ' },
      ],
      // a card's id begins with the second it was made
      at: 0x6901a080 * 1000,
      last: Date.UTC(2026, 11, 5, 2),
    });
    expect(c.done).toBeUndefined();
    expect(c.comments).toHaveLength(2);
    expect(c.comments![0]).toMatch(/^\*\*boy_x\*\* · 1 ธ\.ค\. .*\nอันแรก$/);
    expect(c.comments![1]).toMatch(/^\*\*แพรว ใจดี\*\* · 2 ธ\.ค\. .*\nอันหลัง$/);
    // the order of a column is the order on the board
    expect(p.cards.filter((x) => x.list === 2).map((x) => x.title)).toEqual(['ใบแรกตามลำดับ', 'หาทำเล']);
    expect(read({ ...TRELLO, actions: Array.from({ length: 1000 }, () => ({ type: 'updateCard' })) }).old).toBe(true);
  });

  it('is sent as the person wants it', () => {
    const p = read(TRELLO);
    const some = toImport(p, choice({ who: { 'แพรว ใจดี': 'u2', boy_x: '' }, project: 4 }));
    // the old column stays behind, so the others count from one
    expect(some).toMatchObject({ from: 'trello', name: 'ร้านกาแฟ', vis: 'members', project: 4, members: ['u2'] });
    expect(some.lists).toEqual([{ name: 'To Do' }, { name: 'Doing' }, { name: 'Done', stage: 'done' }]);
    expect(some.cards.map((c) => [c.list, c.title])).toEqual([
      [1, 'ใบแรกตามลำดับ'],
      [3, 'ลืมติ๊ก'],
      [2, 'แบบ'],
      [1, 'หาทำเล'],
    ]);
    expect(some.cards[3]).toMatchObject({
      who: ['u2'],
      checks: [{ title: 'ก่อน', items: [{ text: 'หนึ่ง' }, { text: 'สอง', who: 'u2' }] }, { title: 'หลัง' }],
    });

    const all = toImport(
      p,
      choice({ name: ' สาขาสอง ', vis: 'house', archived: true, comments: false, finish: false }),
    );
    expect(all).toMatchObject({ name: 'สาขาสอง', vis: 'house' });
    expect('members' in all || 'project' in all).toBe(false);
    expect(all.lists).toHaveLength(4);
    expect(all.lists.some((l) => 'stage' in l)).toBe(false);
    expect(all.cards).toHaveLength(6);
    expect(all.cards.some((c) => 'comments' in c || 'who' in c)).toBe(false);
  });

  it('says what did not fit, and keeps long texts by moving them on', () => {
    const p = read({
      ...TRELLO,
      cards: [
        { id: 'x', name: 'ย'.repeat(250), desc: `${'บ'.repeat(3000)}\n${'ค'.repeat(3000)}`, idList: 'l1', pos: 1 },
        { id: 'y', name: '  ', idList: 'nowhere', pos: 2 },
      ],
      checklists: [
        {
          idCard: 'x',
          name: 'ยาว',
          pos: 1,
          checkItems: Array.from({ length: 130 }, (_, i) => ({ name: i ? `ข้อ ${i}` : 'ก'.repeat(300), pos: i })),
        },
      ],
      actions: [],
    });
    const [long, bare] = p.cards;
    expect(long!.title).toHaveLength(200);
    expect(long!.desc!.startsWith('ย'.repeat(250))).toBe(true);
    expect(long!.desc!.length).toBeLessThanOrEqual(4000);
    expect(long!.comments!.join('')).toContain('ค'.repeat(3000));
    expect(long!.checks!.map((k) => k.items.length)).toEqual([100, 30]);
    expect(p.cut).toBe(1);
    expect(bare).toMatchObject({ title: 'ไม่มีชื่อ', list: 1 });
    // an id that is not one of Trello's says nothing about the day
    expect(bare!.at).toBeUndefined();
  });

  it('makes a link of a card that is only an address', () => {
    const cards = [
      { id: 'a', name: ' https://example.com/spec ', idList: 'l1', pos: 1, attachments: [] },
      { id: 'b', name: 'ดู https://example.com/spec', idList: 'l1', pos: 2 },
    ];
    const [link, plain] = read({ ...TRELLO, cards }).cards;
    expect(link).toMatchObject({ title: 'https://example.com/spec', links: [{ url: 'https://example.com/spec' }] });
    expect(plain!.links).toEqual([]);
  });

  it('keeps the columns in use when there are more than fit, and says where the other cards went', () => {
    // an old board: sixty columns of every other release in the archive, and the ones in use at the end
    const old = Array.from({ length: 60 }, (_, i) => ({ id: `o${i}`, name: `รอบ ${i}`, pos: i, closed: true }));
    const now = ['รอทำ', 'กำลังทำ', 'เสร็จแล้ว'].map((name, i) => ({ id: `n${i}`, name, pos: 100 + i, closed: false }));
    const cards = [
      { id: 'c1', name: 'ใบใหม่', idList: 'n0', pos: 1 },
      { id: 'c2', name: 'ใบเก่า', idList: 'o59', pos: 2 },
      ...Array.from({ length: 59 }, (_, i) => ({ id: `d${i}`, name: `งาน ${i}`, idList: `o${i}`, pos: 3 + i })),
    ];
    const p = read({ ...TRELLO, lists: [...old, ...now], cards });
    expect(p.lists).toHaveLength(50);
    // the open ones all come, and the rest of the room goes to the archive in its order
    expect(p.lists.filter((l) => !l.arch).map((l) => l.name)).toEqual(['รอทำ', 'กำลังทำ', 'เสร็จแล้ว']);
    expect(p.lists[0]!.name).toBe('รอบ 0');
    const column = (title: string) => p.lists[p.cards.find((c) => c.title === title)!.list - 1]!.name;
    expect([column('ใบใหม่'), column('งาน 0'), column('งาน 46')]).toEqual(['รอทำ', 'รอบ 0', 'รอบ 46']);
    // the cards of the others are not lost: with the archive they lie in the last open column, still put away
    expect(column('งาน 47')).toBe('เสร็จแล้ว');
    expect(p.over).toMatchObject({ into: 'เสร็จแล้ว' });
    expect(p.over!.cards).toHaveLength(13);
    expect(p.over!.cards.every((c) => c.arch)).toBe(true);
    expect(toImport(p, choice()).cards.map((c) => c.title)).toEqual(['ใบใหม่']);
    expect(toImport(p, choice({ archived: true })).cards).toHaveLength(61);

    // too many open ones: what does not fit goes into the last one, in sight
    const many = Array.from({ length: 52 }, (_, i) => ({ id: `m${i}`, name: `คอลัมน์ ${i}`, pos: i }));
    const q = read({ ...TRELLO, lists: many, cards: [{ id: 'z', name: 'ท้ายสุด', idList: 'm51', pos: 1 }] });
    expect(q.lists).toHaveLength(50);
    expect(q.cards[0]).toMatchObject({ title: 'ท้ายสุด', list: 50 });
    expect(q.cards[0]!.arch).toBeUndefined();
    expect(q.over).toEqual({ into: 'คอลัมน์ 49', cards: [{ list: 52, arch: false }] });
    // an old column with nothing in it is no loss
    expect(read({ ...TRELLO, lists: [...now, ...old], cards: cards.slice(0, 1) }).over).toBeUndefined();
  });
});

it('reads our own file back, and drops only what it cannot know', () => {
  const p = read({
    format: 'tangwong.board',
    v: 1,
    name: 'ทีมงาน',
    agile: true,
    lists: [
      { name: 'รอทำ', stage: 'todo', lim: 4 },
      { name: 'ไปแล้ว', stage: 'gone' },
      { name: 'เก่า', arch: true },
    ],
    labels: [{ name: 'ด่วน', color: 'expression(1)' }],
    sprints: [
      { name: 'Sprint 1', goal: 'ก', start: '', end: '2026-02-31', state: 'on', stat: { cards: 'x' }, more: 1 },
    ],
    rules: [
      {
        name: 'ก',
        trig: { on: 'done' },
        acts: [
          { do: 'move', list: 1 },
          { do: 'move', list: 3 },
        ],
      },
      {
        name: 'ข',
        trig: { on: 'who' },
        acts: [
          { do: 'who', uid: '@บอย', on: true },
          { do: 'who', uid: 'me', on: true },
        ],
      },
      { name: 'ค', trig: { on: 'add', list: 3 }, acts: [{ do: 'archive' }] },
    ],
    cards: [
      { list: 1, title: 'งาน', rem: 'พรุ่งนี้', rep: 'ทุกวัน', sprint: 1, comments: [{ by: 'บอย', at: 0, text: 'ครับ' }] },
    ],
  });
  expect(p.lists.map((l) => l.stage)).toEqual(['todo', '', '']);
  expect(p.labels[0]!.color).toBe('#5b6472');
  expect(p.sprints).toEqual([{ name: 'Sprint 1', goal: 'ก', state: 'on' }]);
  expect(p.cards[0]).toMatchObject({ rep: 'ทุกวัน', sprint: 1 });
  expect(p.cards[0]!.rem).toBeUndefined();
  // people named only in a rule are asked about too
  expect(p.people).toEqual(['บอย']);
  const out = toImport(p, choice({ who: { บอย: 'u2' } })) as { rules?: { name: string; acts: unknown[] }[] };
  expect(out.rules).toEqual([
    { name: 'ก', trig: { on: 'done' }, acts: [{ do: 'move', list: 1 }] },
    {
      name: 'ข',
      trig: { on: 'who' },
      acts: [
        { do: 'who', uid: 'u2', on: true },
        { do: 'who', uid: 'me', on: true },
      ],
    },
  ]);
  // the third is about a column that stays behind, the first does one thing less without it
  expect(rulesFor(p, choice({ who: { บอย: 'u2' } }))).toMatchObject({ lost: 1, less: 1 });
  const alone = toImport(p, choice()) as { rules?: { acts: unknown[] }[] };
  expect(alone.rules![1]!.acts).toEqual([{ do: 'who', uid: 'me', on: true }]);
  expect(rulesFor(p, choice())).toMatchObject({ lost: 1, less: 2 });
  // with the archive everything has its place
  const whole = rulesFor(p, choice({ who: { บอย: 'u2' }, archived: true }));
  expect([whole.rules.length, whole.lost, whole.less]).toEqual([3, 0, 0]);
  expect(whole.rules[2]).toMatchObject({ name: 'ค', trig: { on: 'add', list: 3 } });
});

describe('a table', () => {
  it('is read by the names of its columns, in Thai or in English', () => {
    const text = [
      "\ufeffคอลัมน์,การ์ด,รายละเอียด,ป้าย,ผู้รับผิดชอบ,วันครบกำหนด,เวลา,เสร็จแล้ว,Sprint,เช็กลิสต์,ลิงก์,จำนวนความคิดเห็น,งบ,'+นัด,ตกลง",
      `รอทำ,"'=สูตร, ""ลับ""","หนึ่ง\nสอง","ด่วน, ลูกค้า","แพรว, บอย",2026-12-31,18:00,,Sprint 1,"ก่อน:\n[x] ก\n[ ] ข",https://example.com,3,"1,500",31/12/2569,`,
      'เสร็จแล้ว,ส่งของ,,ด่วน,,,,ใช่,,,,0,20,,ใช่',
    ].join('\r\n');
    const p = read(text, 'ร้าน 2026-12-30.csv');
    expect(p).toMatchObject({ from: 'csv', name: 'ร้าน', agile: true, people: ['แพรว', 'บอย'] });
    expect(p.lists.map((l) => l.name)).toEqual(['รอทำ', 'เสร็จแล้ว']);
    // a table says nothing of colours: what hurries is red, and nothing else is
    expect(p.labels.map((l) => [l.name, l.color === '#e5484d'])).toEqual([
      ['ด่วน', true],
      ['ลูกค้า', false],
    ]);
    expect(p.fields.map((f) => [f.name, f.type])).toEqual([
      ['งบ', 'number'],
      ['+นัด', 'date'],
      ['ตกลง', 'check'],
    ]);
    expect(p.cards[0]).toMatchObject({
      title: '=สูตร, "ลับ"',
      desc: 'หนึ่ง\nสอง',
      labels: [1, 2],
      due: '2026-12-31',
      time: '18:00',
      sprint: 1,
      checks: [{ title: 'ก่อน', items: [{ text: 'ก', done: true }, { text: 'ข' }] }],
      links: [{ url: 'https://example.com' }],
      vals: [
        [1, 1500],
        [2, '2026-12-31'],
      ],
    });
    expect(p.cards[1]).toMatchObject({
      list: 2,
      done: true,
      vals: [
        [1, 20],
        [3, true],
      ],
    });

    const en = read('Card Name;Labels;Due Date;Status\nFix login;Bug (red), Web;12/31/2026;Doing', 'x.csv');
    expect(en.labels[0]).toEqual({ name: 'Bug', color: '#e5484d' });
    expect(en.cards[0]).toMatchObject({ title: 'Fix login', due: '2026-12-31' });
    // without names on top the first column is the cards, and without a column for it a card waits
    const bare = read('ซื้อนม\nล้างรถ', 'x.csv');
    expect(bare.lists.map((l) => l.name)).toEqual(['รอทำ', 'กำลังทำ', 'เสร็จแล้ว']);
    expect(bare.cards.map((c) => [c.list, c.title])).toEqual([
      [1, 'ซื้อนม'],
      [1, 'ล้างรถ'],
    ]);
  });

  it('takes the dates and the bytes people have', () => {
    expect(csvRows('a\tb\n"x\ty"\t""\n\n')).toEqual([
      ['a', 'b'],
      ['x\ty', ''],
    ]);
    expect(dayFrom('5/1/2569 9:05')).toEqual({ day: '2026-01-05', time: '09:05' });
    expect(dayFrom('2026-02-31')).toEqual({});
    expect(dayFrom('พรุ่งนี้')).toEqual({});
    expect(textOf(new TextEncoder().encode('ไทย').buffer as ArrayBuffer)).toBe('ไทย');
    // Excel's "Unicode text" and the Thai of older Windows programs
    expect(textOf(new Uint8Array([0xff, 0xfe, 0x01, 0x0e, 0x02, 0x0e]).buffer)).toBe('กข');
    expect(textOf(new Uint8Array([0xa1, 0xa2, 0x2c, 0xa4]).buffer)).toBe('กข,ค');
  });
});

it('knows what is no board', () => {
  for (const s of ['', '{"a":1}', '[1,2]', '{"lists":[', '<!doctype html>', 'PK\u0003\u0004', '%PDF-1.7'])
    expect(readBoard(s, 'x'), s).toBeNull();
});

it('finds the people of the house behind the names, and guesses nobody', () => {
  const house = [
    { uid: 'u1', name: 'แพรว' },
    { uid: 'u2', name: 'Kit R.' },
    { uid: 'u3', name: 'บอย' },
    { uid: 'u4', name: 'บอย' },
  ];
  expect(matchPeople(['แพรว ใจดี', 'KIT  R', 'kit chan', 'บอย', 'ใครไม่รู้'], house)).toEqual({
    'แพรว ใจดี': 'u1',
    'KIT  R': 'u2',
    'kit chan': 'u2',
    บอย: '',
    ใครไม่รู้: '',
  });
});

// ── the board of the sentences ──────────────────────────────────────────────────────────────────────────────────────

let b: Board;
const board = (over: Record<string, unknown> = {}) => {
  const store = new TaskStore(() => {});
  bind(store, 'me', [
    { uid: 'me', name: 'ต้น' },
    { uid: 'u2', name: 'แพรว' },
  ]);
  const sum = {
    id: 1,
    name: 'B',
    color: '',
    vis: 'members',
    tpl: false,
    role: 'admin',
    members: 2,
    cards: 0,
    watch: false,
  };
  store.handle({ t: 'tk.boards', boards: [sum] } as never);
  store.handle({
    t: 'tk.board',
    board: sum,
    members: [{ uid: 'me', role: 'admin' }],
    lists: ['รอทำ', 'กำลังทำ', 'รอตรวจ', 'เสร็จแล้ว'].map((name, i) => ({ id: 10 + i, board: 1, name, pos: `a${i}` })),
    cards: [],
    labels: [
      { id: 5, board: 1, name: 'ด่วน', color: '#e5484d' },
      { id: 6, board: 1, name: '', color: '#000000' },
    ],
    fields: [],
    watching: [],
    templates: [],
    ...over,
  } as never);
  return boards.value[0]!;
};
beforeEach(() => {
  b = board();
});

describe('a rule in words', () => {
  it('says what sets it off', () => {
    const said: [TkTrigger, string][] = [
      [{ on: 'button' }, 'เมื่อกดปุ่มบนการ์ด'],
      [{ on: 'board' }, 'เมื่อกดปุ่มของบอร์ด'],
      [{ on: 'add' }, 'เมื่อมีการ์ดใหม่'],
      [{ on: 'add', list: 10 }, 'เมื่อมีการ์ดใหม่ใน รอทำ'],
      [{ on: 'move' }, 'เมื่อย้ายการ์ดไปคอลัมน์อื่น'],
      [{ on: 'move', list: 11 }, 'เมื่อย้ายการ์ดเข้า กำลังทำ'],
      [{ on: 'done' }, 'เมื่อติ๊กเสร็จ'],
      [{ on: 'undone' }, 'เมื่อเอาติ๊กเสร็จออก'],
      [{ on: 'label', label: 5 }, 'เมื่อติดป้าย ด่วน'],
      [{ on: 'label', label: 6 }, 'เมื่อติดป้าย ไม่มีชื่อ'],
      [{ on: 'who' }, 'เมื่อมีคนรับผิดชอบการ์ด'],
      [{ on: 'checks' }, 'เมื่อติ๊กเช็กลิสต์ครบทุกข้อ'],
      [{ on: 'due', mins: 0 }, 'เมื่อถึงกำหนด'],
      [{ on: 'due', mins: 1440 }, 'ก่อนครบกำหนด 1 วัน'],
      [{ on: 'due', mins: 90 }, 'ก่อนครบกำหนด 90 นาที'],
      [{ on: 'due', mins: -120 }, 'เลยกำหนดมาแล้ว 2 ชั่วโมง'],
      [{ on: 'due', mins: -10_080 }, 'เลยกำหนดมาแล้ว 1 สัปดาห์'],
      [{ on: 'time', time: '09:00' }, 'ทุกวัน 09:00 น.'],
      [{ on: 'time', time: '09:00', wd: [1] }, 'ทุกวันจันทร์ 09:00 น.'],
      [{ on: 'time', time: '09:00', wd: [0, 3, 1] }, 'ทุกวันจันทร์ พุธ อาทิตย์ 09:00 น.'],
      [{ on: 'time', time: '08:30', wd: [5, 4, 3, 2, 1] }, 'ทุกวันจันทร์ถึงศุกร์ 08:30 น.'],
      [{ on: 'time', time: '08:30', wd: [0, 1, 2, 3, 4, 5, 6] }, 'ทุกวัน 08:30 น.'],
      [{ on: 'time', time: '18:00', md: 1 }, 'ทุกวันที่ 1 ของเดือน 18:00 น.'],
      [{ on: 'time', time: '18:00', md: 31 }, 'ทุกสิ้นเดือน 18:00 น.'],
    ];
    for (const [t, s] of said) expect(whenText(b, t)).toBe(s);
  });

  it('says what it does', () => {
    const said: [TkAct, string, TkTrigger['on']?][] = [
      [{ do: 'move', list: 13, top: true }, 'ย้ายไปบนสุดของ เสร็จแล้ว'],
      [{ do: 'move', list: 13 }, 'ย้ายไปท้ายของ เสร็จแล้ว'],
      [{ do: 'done', on: true }, 'ติ๊กว่าเสร็จ'],
      [{ do: 'done', on: false }, 'เอาติ๊กเสร็จออก'],
      [{ do: 'label', label: 5, on: true }, 'ติดป้าย ด่วน'],
      [{ do: 'label', label: 5, on: false }, 'เอาป้าย ด่วน ออก'],
      [{ do: 'who', uid: 'me', on: true }, 'มอบหมายให้คนที่กด', 'button'],
      [{ do: 'who', uid: 'me', on: true }, 'มอบหมายให้คนที่ย้าย', 'move'],
      [{ do: 'who', uid: 'me', on: false }, 'เอาคนที่ทำออกจากการ์ด', 'label'],
      [{ do: 'who', uid: 'u2', on: true }, 'มอบหมายให้ แพรว'],
      [{ do: 'who', uid: 'u2', on: false }, 'เอา แพรว ออกจากการ์ด'],
      [{ do: 'due', days: 0 }, 'ให้ครบกำหนดวันนี้'],
      [{ do: 'due', days: 1 }, 'ให้ครบกำหนดพรุ่งนี้'],
      [{ do: 'due', days: 3 }, 'ให้ครบกำหนดในอีก 3 วัน'],
      [{ do: 'due', days: null }, 'ลบวันครบกำหนด'],
      [{ do: 'check', title: 'ก่อนส่ง', items: ['ก', 'ข'] }, 'เพิ่มเช็กลิสต์ “ก่อนส่ง” 2 ข้อ'],
      [{ do: 'comment', text: 'ทำต่อได้เลย' }, 'เขียนความคิดเห็น “ทำต่อได้เลย”'],
      [{ do: 'archive' }, 'เก็บเข้าคลัง'],
      [{ do: 'add', list: 10, title: 'ประชุม' }, 'เพิ่มการ์ด “ประชุม” ใน รอทำ'],
      [{ do: 'sort', list: 10, by: 'due' }, 'เรียง รอทำ ตามวันครบกำหนด'],
      [{ do: 'sort', list: 10, by: 'title' }, 'เรียง รอทำ ตามชื่อ'],
      [{ do: 'clear', list: 13 }, 'เก็บการ์ดทั้งหมดใน เสร็จแล้ว เข้าคลัง'],
      [{ do: 'clear', list: 12, to: 13 }, 'ย้ายการ์ดทั้งหมดใน รอตรวจ ไป เสร็จแล้ว'],
    ];
    for (const [a, s, on] of said) expect(doText(b, a, on ?? 'done')).toBe(s);
  });

  it('is named by its sentence until someone gives it a name, and shows what is gone', () => {
    const r: Draft = {
      trig: { on: 'done' },
      acts: [
        { do: 'due', days: null },
        { do: 'done', on: true },
        { do: 'move', list: 13, top: true },
      ],
    };
    expect(ruleText(b, r)).toBe('เมื่อติ๊กเสร็จ → ลบวันครบกำหนด, ติ๊กว่าเสร็จ แล้วย้ายไปบนสุดของ เสร็จแล้ว');
    const saved = (name: string, x = r) => ({ id: 1, board: 1, name, ...x }) as TkRule;
    expect(ownName(saved(autoName(b, r)))).toBe('');
    expect(ownName(saved('ปิดงาน'))).toBe('ปิดงาน');
    // a button is called what it does, and that is on it
    const press: Draft = { trig: { on: 'button' }, acts: [{ do: 'archive' }] };
    expect(autoName(b, press)).toBe('เก็บเข้าคลัง');
    expect(ownName(saved('เก็บเข้าคลัง', press))).toBe('เก็บเข้าคลัง');
    expect(
      autoName(b, { ...press, acts: [{ do: 'comment', text: 'ก'.repeat(300) }, ...r.acts, ...r.acts] }).length,
    ).toBeLessThan(101);
    expect(broken(b, r)).toBe(false);
    expect(broken(b, { ...r, acts: [{ do: 'move', list: 99 }] })).toBe(true);
    expect(broken(b, { ...r, trig: { on: 'label', label: 99 } })).toBe(true);
    // a column may only be in the archive
    expect(ruleText(b, { ...r, acts: [{ do: 'move', list: 99 }] })).toBe('เมื่อติ๊กเสร็จ → ย้ายไปท้ายของ (ไม่อยู่บนบอร์ดแล้ว)');
  });

  it('is suggested from the columns and labels that are there, once', () => {
    const all = ideas(b).map((r) => r.name ?? ruleText(b, r));
    expect(all).toHaveLength(9);
    expect(all).toContain('เมื่อติ๊กเสร็จ → ย้ายไปบนสุดของ เสร็จแล้ว');
    expect(all).toContain('ก่อนครบกำหนด 1 วัน → ติดป้าย ด่วน');
    expect(all).toContain('ทุกวันจันทร์ 09:00 น. → เพิ่มการ์ด “วางแผนงานสัปดาห์นี้” ใน รอทำ');
    // red means a bug here, and not a hurry; a red label with no name can only mean the hurry
    const red = (name: string) => board({ labels: [{ id: 1, board: 1, name, color: '#e5484d' }] });
    const near = (x: Board) => ideas(x).filter((r) => r.trig.on === 'due' && r.acts[0]?.do === 'label').length;
    expect([near(red('Bug')), near(red(''))]).toEqual([0, 1]);
    const [first] = ideas(b);
    const had = board({ rules: [{ id: 1, board: 1, name: 'ของฉัน', ...first }] });
    expect(ideas(had).map((r) => ruleText(had, r))).not.toContain(ruleText(b, first!));
    // a board of ideas has no column for work in hand, none for review and no label that hurries
    const plain = board({ lists: [{ id: 10, board: 1, name: 'จดไว้', pos: 'a' }], labels: [] });
    expect(ideas(plain).every((r) => !broken(plain, r))).toBe(true);
    expect(ideas(plain).some((r) => r.trig.on === 'checks' || r.trig.on === 'done')).toBe(false);
  });
});

it('tells the history in lines: a run of one kind of work is one of them', () => {
  const at = Date.UTC(2026, 11, 30, 5);
  let id = 100;
  const e = (min: number, kind: string, card?: number, uid = 'me', data = {}): TkLogEntry => ({
    id: id--,
    board: 1,
    uid,
    kind,
    data,
    at: at - min * 60_000,
    ...(card === undefined ? {} : { card }),
  });
  const lines = foldLog(b, [
    e(0, 'card.add', 3),
    e(1, 'card.add', 2),
    e(2, 'card.add', 1),
    e(3, 'card.desc', 1),
    e(4, 'card.desc', 1),
    e(5, 'card.desc', 1, 'u2'),
    e(6, 'card.move', 1, 'u2', { from: 10, to: 11 }),
    e(7, 'card.move', 1, 'u2', { from: 11, to: 10 }),
    e(30, 'board.edit'),
    e(31, 'board.edit'),
    e(60, 'board.edit'),
  ]);
  expect(lines.map((l) => [l.by, l.text, l.cards, l.n])).toEqual([
    ['me', 'สร้างการ์ด', [3, 2, 1], 1],
    ['me', 'แก้รายละเอียด', [1], 2],
    ['u2', 'แก้รายละเอียด', [1], 1],
    ['u2', 'ย้ายจาก รอทำ ไป กำลังทำ', [1], 1],
    ['u2', 'ย้ายจาก กำลังทำ ไป รอทำ', [1], 1],
    ['me', 'แก้การตั้งค่าบอร์ด', [], 2],
    ['me', 'แก้การตั้งค่าบอร์ด', [], 1],
  ]);
  expect(lines[0]).toMatchObject({ at, from: at - 2 * 60_000 });
});
