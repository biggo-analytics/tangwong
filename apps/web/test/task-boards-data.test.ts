import type { TkCard } from '@tangwong/protocol';
import { beforeEach, describe, expect, it } from 'vitest';
import { TaskStore } from '../src/lib/tasks';
import {
  afterOf,
  bind,
  boards,
  canAdmin,
  canDelete,
  canEdit,
  findCard,
  fromWire,
  groupLog,
  hits,
  inSprint,
  labelsOf,
  NO_FILTER,
  placeCard,
  shown,
  sprintNow,
  toWire,
  visible,
  withDetail,
} from '../src/ui/tasks/data';

const face = (id: number, list: number, pos: string, over: Partial<TkCard> = {}): TkCard => ({
  id,
  board: 1,
  list,
  title: `C${id}`,
  pos,
  who: [],
  lbs: [],
  start: '',
  due: '',
  done: false,
  hasDesc: false,
  ck: [1, 3],
  com: 2,
  att: [],
  cover: { type: 'color', val: '#fff', size: 'half' },
  tpl: false,
  created: 1,
  active: 1,
  vals: { '7': 'x' },
  ...over,
});

let sent: Record<string, unknown>[];
let store: TaskStore;
const open = (role: 'admin' | 'member' | null = 'member') => {
  store.handle({
    t: 'tk.boards',
    boards: [{ id: 1, name: 'B', color: '', vis: 'members', tpl: false, role, members: 2, cards: 3, watch: false }],
  } as never);
  store.handle({
    t: 'tk.board',
    board: { id: 1, name: 'B', color: '', vis: 'members', tpl: false, role, members: 2, cards: 3, watch: false },
    members: [{ uid: 'me', role: 'admin' }],
    lists: [{ id: 10, board: 1, name: 'Todo', pos: 'a0' }],
    cards: [face(100, 10, 'a1', { by: 'me' }), face(101, 10, 'a0'), face(102, 10, 'a2')],
    labels: [{ id: 5, board: 1, name: 'API', color: '#000' }],
    fields: [{ id: 7, board: 1, name: 'Hours', type: 'number', opts: [], front: false, pos: 'a' }],
    watching: [100],
    templates: [],
  } as never);
};

beforeEach(() => {
  sent = [];
  store = new TaskStore((m) => sent.push(m));
  bind(store, 'me', [
    { uid: 'me', name: 'Kit' },
    { uid: 'u2', name: 'Tun' },
  ]);
});

describe('task view-model', () => {
  it('maps the store to boards with string ids, ordered cards and the screen-only parts', () => {
    open();
    const b = boards.value[0];
    expect(b?.loaded).toBe(true);
    expect(b?.cards.map((c) => c.id)).toEqual(['101', '100', '102']);
    expect(b?.cards[0]?.col).toBe('10');
    expect(b?.cards[0]?.ckN).toEqual([1, 3]);
    expect(b?.cards[0]?.cover).toEqual({ type: 'color', val: '#fff', size: 'half' });
    expect(b?.cards[0]?.fields).toEqual({ '7': 'x' });
    expect(b?.cards.find((c) => c.id === '100')?.watch).toBe(true);
    expect(b?.fields[0]?.id).toBe('7');
  });

  it('shows no card of a column in the archive, but a link still finds it and a sprint counts it when finished', () => {
    open();
    store.handle({ t: 'tk.list', list: { id: 11, board: 1, name: 'Done', pos: 'a1' } } as never);
    store.handle({ t: 'tk.card', card: face(103, 11, 'a0', { sprint: 5, done: true }) } as never);
    store.handle({ t: 'tk.card', card: face(104, 11, 'a1', { sprint: 5 }) } as never);
    store.handle({ t: 'tk.card', card: face(100, 10, 'a1', { sprint: 5 }) } as never);
    const now = () => boards.value[0]!;
    const counted = () =>
      inSprint(now(), 5)
        .map((c) => c.id)
        .sort();
    expect(counted()).toEqual(['100', '103', '104']);
    store.handle({ t: 'tk.gone', kind: 'list', id: 11, board: 1 } as never);
    expect(now().cards.map((c) => c.id)).toEqual(['101', '100', '102']);
    expect(findCard(now(), '104')?.title).toBeTruthy();
    expect(findCard(now(), '100')?.id).toBe('100');
    expect(findCard(now(), '9')).toBeUndefined();
    expect(counted()).toEqual(['100', '103']);
  });

  it('carries the next checklist item to the card face', () => {
    open();
    store.handle({ t: 'tk.card', card: face(102, 10, 'a2', { next: { t: 'Paint', due: '2027-01-08' } }) } as never);
    const b = boards.value[0];
    expect(b?.cards.find((c) => c.id === '102')?.next).toEqual({ t: 'Paint', due: '2027-01-08' });
    expect(b?.cards.find((c) => c.id === '101')?.next).toBeUndefined();
  });

  it('says that a card repeats only when it does', () => {
    open();
    store.handle({ t: 'tk.card', card: face(100, 10, 'a1', { due: '2027-01-08', rep: 'ไม่ทำซ้ำ' }) } as never);
    store.handle({ t: 'tk.card', card: face(101, 10, 'a0', { due: '2027-01-08', rep: 'ทุกสัปดาห์' }) } as never);
    const rep = (id: string) => boards.value[0]?.cards.find((c) => c.id === id)?.rep;
    expect(rep('100')).toBeUndefined();
    expect(rep('101')).toBe('ทุกสัปดาห์');
  });

  it('a board seen only in the list is a summary until it is opened', () => {
    store.handle({
      t: 'tk.boards',
      boards: [
        { id: 2, name: 'H', color: '', vis: 'house', tpl: false, role: null, members: 4, cards: 9, watch: false },
      ],
    } as never);
    const b = boards.value[0];
    expect(b?.loaded).toBe(false);
    expect(b?.cols).toEqual([]);
    expect(b?.nMembers).toBe(4);
    expect(b && canEdit(b)).toBe(false);
  });

  it('an open board follows the list: joining it, a star and closing it show at once', () => {
    const line = { id: 1, name: 'B', color: '', vis: 'house', tpl: false, members: 1, cards: 3, watch: false };
    open('member');
    const list = (more: object) => store.handle({ t: 'tk.boards', boards: [{ ...line, ...more }] } as never);
    list({ role: null });
    expect(boards.value[0]).toMatchObject({ loaded: true, role: null, star: false });
    expect(boards.value[0] && canEdit(boards.value[0])).toBe(false);
    list({ role: 'member', star: true });
    expect(boards.value[0]).toMatchObject({ role: 'member', star: true });
    expect(boards.value[0] && canEdit(boards.value[0])).toBe(true);
    list({ role: 'admin', closed: 5 });
    expect(boards.value[0] && canEdit(boards.value[0])).toBe(false);
  });

  it('roles: members edit, admins manage, delete-forever for admins and the card creator', () => {
    open('member');
    let b = boards.value[0];
    expect(b && canEdit(b)).toBe(true);
    expect(b && canAdmin(b)).toBe(false);
    const mine = b?.cards.find((c) => c.id === '100');
    const theirs = b?.cards.find((c) => c.id === '101');
    expect(b && mine && canDelete(b, mine)).toBe(true);
    expect(b && theirs && canDelete(b, theirs)).toBe(false);
    open('admin');
    b = boards.value[0];
    expect(b && canAdmin(b)).toBe(true);
    expect(b && theirs && canDelete(b, theirs)).toBe(true);
  });

  it('puts the detail on the open card: its checklists in order, links, votes, comments and history', () => {
    open();
    store.handle({
      t: 'tk.detail',
      card: 100,
      desc: 'hello',
      checks: [
        { id: 3, card: 100, title: 'c', pos: 'b' },
        { id: 4, card: 100, title: 'd', pos: 'a' },
      ],
      items: [
        { id: 30, check: 3, text: 'one', done: true, pos: 'a' },
        { id: 40, check: 4, text: 'other list', done: false, pos: 'a' },
      ],
      comments: [{ id: 9, card: 100, uid: 'u2', text: 'hi <@me>', att: [], at: 5, rx: { '👍': ['me'] } }],
      comTotal: 12,
      log: [{ id: 1, board: 1, card: 100, uid: 'me', kind: 'card.rename', data: {}, at: 4 }],
      watching: false,
      links: [{ id: 6, url: 'https://example.com', name: '', uid: 'me', at: 1 }],
      votes: ['u2'],
    } as never);
    const k = withDetail(boards.value[0]?.cards.find((c) => c.id === '100') as never, store.detail.value);
    expect(k.desc).toBe('hello');
    expect(k.checks.map((c) => [c.id, c.items.map((i) => i.t)])).toEqual([
      ['4', ['other list']],
      ['3', ['one']],
    ]);
    expect(k).toMatchObject({ comTotal: 12, voters: ['u2'], links: [{ id: 6, url: 'https://example.com' }] });
    expect(k.com[0]?.rx).toEqual([{ uid: 'me', emoji: '👍' }]);
    expect(k.watch).toBe(false);
    // another card gets no detail
    const other = boards.value[0]?.cards.find((c) => c.id === '101') as never;
    expect(withDetail(other, store.detail.value)).toBe(other);
  });

  it('moves and orders: a card lands after its neighbour, a column end after the last card', () => {
    open();
    const b = boards.value[0];
    const col = b?.cards ?? [];
    expect(afterOf(col, '100', '102', false)).toBe('101');
    expect(afterOf(col, '102', '101', false)).toBeNull();
    expect(afterOf(col, '101', null, true)).toBe('102');
    expect(afterOf([], 'x', null, true)).toBeNull();
    b && placeCard(b, '101', '10', '102', true);
    expect(sent.at(-1)).toEqual({ t: 'tk.card.move', id: 101, list: 10, after: 102 });
    b && placeCard(b, '102', '10', '101', false);
    expect(sent.at(-1)).toEqual({ t: 'tk.card.move', id: 102, list: 10, after: null });
  });

  it('search hits come from the server and the filter narrows them', () => {
    open();
    store.handle({ t: 'tk.found', q: 'C', hits: [face(100, 10, 'a1', { who: ['u2'] }), face(101, 10, 'a0')] } as never);
    const h = hits();
    expect(h.map((x) => x.c.id)).toEqual(['100', '101']);
    const f = { ...NO_FILTER, who: ['u2'] };
    expect(h.filter((x) => visible(x.c, f)).map((x) => x.c.id)).toEqual(['100']);
  });

  it('names the column and the labels of a card found on a board that is not open', () => {
    open();
    store.closeBoard(1);
    store.handle({
      t: 'tk.found',
      q: '',
      hits: [face(100, 10, 'a1', { lbs: [5] })],
      lists: [
        { id: 10, board: 1, name: 'กำลังทำ', pos: 'a' },
        { id: 20, board: 2, name: 'ของบอร์ดอื่น', pos: 'a' },
      ],
      labels: [{ id: 5, board: 1, name: 'ด่วน', color: '#f00' }],
    } as never);
    const [h] = hits();
    expect(h?.bb.loaded).toBe(false);
    expect(h?.bb.cols.map((c) => c.name)).toEqual(['กำลังทำ']);
    expect(h && labelsOf(h.bb, h.c).map((l) => l.name)).toEqual(['ด่วน']);
    // an answer without the names (an older server) still shows its cards
    store.handle({ t: 'tk.found', q: '', hits: [face(100, 10, 'a1')] } as never);
    expect(hits()[0]?.bb.cols).toEqual([]);
  });

  it('the filter matches every word typed, small or capital, and knows the sprint on the bar', () => {
    open();
    store.handle({ t: 'tk.card', card: face(100, 10, 'a1', { title: 'จ่ายเงินด้วย QR', sprint: 8 }) } as never);
    store.handle({ t: 'tk.card', card: face(102, 10, 'a2', { title: 'จ่ายเงินสด', sprint: 7 }) } as never);
    const ids = (f: Partial<typeof NO_FILTER>) => {
      const b = boards.value[0]!;
      return b.cards.filter((k) => shown(b, k, { ...NO_FILTER, ...f })).map((k) => k.id);
    };
    expect(ids({ q: 'จ่าย' })).toEqual(['100', '102']);
    expect(ids({ q: 'qr จ่าย ' })).toEqual(['100']);
    // no sprint yet: nothing is in it
    expect(ids({ sprint: 'in' })).toEqual([]);
    expect(ids({ sprint: 'out' })).toEqual(['101']);
    const sprint = (id: number, state: string, start: string) =>
      store.handle({
        t: 'tk.sprint',
        sprint: { id, board: 1, name: `S${id}`, goal: '', start, end: '', state },
      } as never);
    sprint(9, 'plan', '2027-02-01');
    sprint(8, 'plan', '2027-01-15');
    expect(sprintNow(boards.value[0]!)?.id).toBe(8); // the next one planned
    expect(ids({ sprint: 'in' })).toEqual(['100']);
    sprint(7, 'on', '2027-01-01');
    expect(sprintNow(boards.value[0]!)?.id).toBe(7); // the one that runs
    expect(ids({ sprint: 'in' })).toEqual(['102']);
    // "my cards" is me alone, also when the rest matches any of several
    store.handle({ t: 'tk.card', card: face(101, 10, 'a0', { who: ['me', 'u2'] }) } as never);
    expect(ids({ who: ['me'], noWho: true })).toEqual(['101']);
  });

  it('mentions are <@uid> on the wire and @name on screen', () => {
    expect(toWire('hi @Tun and @Kit')).toBe('hi <@u2> and <@me>');
    expect(fromWire('hi <@u2>')).toBe('hi @Tun');
    expect(fromWire('<@gone>')).toBe('@อดีตสมาชิก');
  });
});

describe('names of people who left', () => {
  it("uses the open card's former names, then says the data is erased", async () => {
    const { nameOf } = await import('../src/ui/tasks/data');
    expect(nameOf('gone')).toBe('อดีตสมาชิก');
    store.handle({
      t: 'tk.detail',
      card: 100,
      desc: '',
      checks: [],
      items: [],
      comments: [],
      comTotal: 0,
      log: [],
      watching: false,
      former: { gone: 'Old' },
    } as never);
    expect(nameOf('gone')).toBe('Old');
    expect(nameOf('erased')).toBe('ลบข้อมูลแล้ว');
    expect(nameOf('me')).toBe('Kit');
  });
});

describe('task history', () => {
  const e = (by: string, kind: string, at: number) => ({ by, kind, at });
  it('puts repeated edits by one person a few minutes apart on one line', () => {
    const min = 60_000;
    const g = groupLog([
      e('u1', 'card.desc', 10 * min),
      e('u1', 'card.desc', 12 * min),
      e('u1', 'card.desc', 13 * min),
      e('u2', 'card.desc', 13.5 * min),
      e('u1', 'card.desc', 30 * min),
      e('u1', 'card.rename', 31 * min),
    ]);
    expect(g.map((x) => [x.entry.by, x.entry.kind, x.n])).toEqual([
      ['u1', 'card.rename', 1],
      ['u1', 'card.desc', 1],
      ['u2', 'card.desc', 1],
      ['u1', 'card.desc', 3],
    ]);
    expect(g[3]?.times).toEqual([13 * min, 12 * min, 10 * min]);
  });
});
