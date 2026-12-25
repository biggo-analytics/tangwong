import type { TkBoardSummary, TkCard } from '@tangwong/protocol';
import { beforeEach, describe, expect, it } from 'vitest';
import { TaskStore } from '../src/lib/tasks';
import { FakeWebSocket } from './fake-ws';

const sum = (id: number): TkBoardSummary => ({
  id,
  name: `B${id}`,
  color: '#fff',
  vis: 'members',
  tpl: false,
  role: 'admin',
  members: 1,
  cards: 0,
  watch: false,
});
const card = (id: number, list: number, pos: string, extra: Partial<TkCard> = {}): TkCard => ({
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
  ck: [0, 0],
  com: 0,
  att: [],
  cover: null,
  tpl: false,
  created: 1,
  active: 1,
  vals: {},
  ...extra,
});

let ws: FakeWebSocket;
let store: TaskStore;
const sent = () => ws.sent.map((s) => JSON.parse(s as string));
const board = () => ({
  v: 1 as const,
  t: 'tk.board' as const,
  board: sum(1),
  members: [{ uid: 'u1', role: 'admin' as const }],
  lists: [
    { id: 10, board: 1, name: 'Todo', pos: 'a0' },
    { id: 11, board: 1, name: 'Done', pos: 'a1', arch: 5 },
  ],
  cards: [card(100, 10, 'a1'), card(101, 10, 'a0')],
  labels: [],
  fields: [],
  watching: [],
  templates: [],
});

beforeEach(() => {
  FakeWebSocket.instances = [];
  ws = new FakeWebSocket('ws://x');
  ws.open();
  // the store talks through the socket exactly as HouseSession does: { v: 1, ...msg }
  store = new TaskStore((m) => ws.send(JSON.stringify({ v: 1, ...m })));
  ws.onmessage = (e) => store.handle(JSON.parse(e.data as string));
});

describe('TaskStore', () => {
  it('sends versioned tk messages', () => {
    store.loadBoards();
    store.openBoard(1);
    store.addCard(10, 'Hi', null);
    store.moveCard(100, 11, 101);
    store.setValue(100, 7, null);
    expect(sent()).toEqual([
      { v: 1, t: 'tk.boards' },
      { v: 1, t: 'tk.open', board: 1 },
      { v: 1, t: 'tk.card.add', list: 10, title: 'Hi', after: null },
      { v: 1, t: 'tk.card.move', id: 100, list: 11, after: 101 },
      { v: 1, t: 'tk.val.set', card: 100, field: 7, value: null },
    ]);
  });

  it('gives a split-off card its person and date when the new card arrives', () => {
    ws.receive(board());
    store.me = 'u1';
    store.addCardWith(10, 'Split', 100, { who: ['u2'], due: '2027-01-08' });
    ws.receive({ v: 1, t: 'tk.card', card: card(103, 10, 'a3', { title: 'Split', by: 'u9' }) }); // someone else's card with the same title: untouched
    ws.receive({ v: 1, t: 'tk.card', card: card(104, 10, 'a4', { title: 'Split', by: 'u1' }) });
    ws.receive({ v: 1, t: 'tk.card', card: card(104, 10, 'a4', { title: 'Split', by: 'u1', who: ['u2'] }) }); // the echo: no second edit
    expect(sent().filter((m) => m.t === 'tk.card.edit')).toEqual([
      { v: 1, t: 'tk.card.edit', id: 104, who: ['u2'], due: '2027-01-08' },
    ]);
  });

  it('keeps boards, a board snapshot and orders lists and cards by pos', () => {
    ws.receive({ v: 1, t: 'tk.boards', boards: [sum(1), sum(2)] });
    ws.receive(board());
    expect(store.boards.value?.map((b) => b.id)).toEqual([1, 2]);
    expect(store.lists(1).map((l) => l.id)).toEqual([10]); // archived list hidden
    expect(store.cards(1, 10).map((c) => c.id)).toEqual([101, 100]);
  });

  it('applies card, list and label updates by id and moves templates apart', () => {
    ws.receive(board());
    ws.receive({ v: 1, t: 'tk.card', card: card(100, 10, 'a5', { title: 'New' }) });
    ws.receive({ v: 1, t: 'tk.card', card: card(102, 10, 'a9') });
    expect(store.cards(1, 10).map((c) => c.title)).toEqual(['C101', 'New', 'C102']);
    ws.receive({ v: 1, t: 'tk.card', card: card(102, 10, 'a9', { tpl: true }) });
    expect(store.cards(1, 10).map((c) => c.id)).toEqual([101, 100]);
    expect(store.open.value[1]?.templates.map((c) => c.id)).toEqual([102]);
    ws.receive({ v: 1, t: 'tk.list', list: { id: 12, board: 1, name: 'New', pos: 'a2' } });
    ws.receive({ v: 1, t: 'tk.label', label: { id: 3, board: 1, name: 'x', color: '#000' } });
    expect(store.lists(1).map((l) => l.id)).toEqual([10, 12]);
    expect(store.open.value[1]?.labels).toHaveLength(1);
  });

  it('tk.gone removes things and closes a deleted card detail', () => {
    ws.receive(board());
    ws.receive({ v: 1, t: 'tk.boards', boards: [sum(1)] });
    ws.receive({
      v: 1,
      t: 'tk.detail',
      card: 100,
      desc: '',
      checks: [],
      items: [],
      comments: [],
      comTotal: 0,
      log: [],
      watching: false,
    });
    ws.receive({ v: 1, t: 'tk.gone', kind: 'card', id: 100, board: 1 });
    expect(store.cards(1, 10).map((c) => c.id)).toEqual([101]);
    expect(store.detail.value).toBeNull();
    ws.receive({ v: 1, t: 'tk.gone', kind: 'board', id: 1 });
    expect(store.open.value[1]).toBeUndefined();
    expect(store.boards.value).toEqual([]);
  });

  it('stores archive, search hits, notices and tk_ errors; ignores other messages', () => {
    ws.receive(board());
    ws.receive({ v: 1, t: 'tk.archived', board: 1, lists: [], cards: [card(9, 10, 'z', { arch: 3 })] });
    expect(store.open.value[1]?.archived?.cards).toHaveLength(1);
    ws.receive({ v: 1, t: 'tk.found', q: 'x', hits: [card(5, 10, 'a')] });
    expect(store.found.value?.hits[0]?.id).toBe(5);
    ws.receive({ v: 1, t: 'tk.notices', items: [], unread: 2, off: ['due'] });
    expect(store.notices.value.unread).toBe(2);
    ws.receive({ v: 1, t: 'error', code: 'tk_limit' });
    expect(store.error.value).toBe('tk_limit');
    expect(store.handle({ t: 'chat' })).toBe(false);
    expect(store.handle({ t: 'error', code: 'rate' } as never)).toBe(false);
    expect(store.handle({ t: 'tk.future' })).toBe(true); // unknown tk.* is ignored, not an error
  });

  it('asks for notices, switches a kind and marks them read', () => {
    ws.sent = [];
    store.loadNotices();
    store.setNotify('due', false);
    store.markRead([3]);
    store.markRead();
    expect(sent().map(({ v: _v, ...m }) => m)).toEqual([
      { t: 'tk.notices' },
      { t: 'tk.notify', kind: 'due', on: false },
      { t: 'tk.notice.read', ids: [3] },
      { t: 'tk.notice.read' },
    ]);
  });

  it('reset asks again for what was on screen', () => {
    ws.receive(board());
    ws.receive({
      v: 1,
      t: 'tk.detail',
      card: 100,
      desc: '',
      checks: [],
      items: [],
      comments: [],
      comTotal: 0,
      log: [],
      watching: false,
    });
    ws.sent = [];
    store.reset();
    expect(sent()).toEqual([
      { v: 1, t: 'tk.boards' },
      { v: 1, t: 'tk.open', board: 1 },
      { v: 1, t: 'tk.card.open', id: 100 },
    ]);
    expect(store.open.value).toEqual({});
  });

  it("opens only the board I asked for: same name, me as admin, not someone else's", () => {
    ws.receive({ v: 1, t: 'tk.boards', boards: [sum(1)] });
    store.addBoard('Mine', {}, ['A', 'B']);
    ws.sent = [];
    // someone else's new board arrives first: ignored
    ws.receive({ v: 1, t: 'tk.boards', boards: [sum(1), { ...sum(2), name: 'Theirs' }] });
    expect(sent()).toEqual([]);
    expect(store.created.value).toBeNull();
    // a same-named board where I am only a member: ignored too
    ws.receive({ v: 1, t: 'tk.boards', boards: [sum(1), sum(2), { ...sum(3), name: 'Mine', role: 'member' }] });
    expect(sent()).toEqual([]);
    ws.receive({ v: 1, t: 'tk.boards', boards: [sum(1), sum(2), sum(3), { ...sum(4), name: 'Mine' }] });
    expect(sent()).toEqual([
      { v: 1, t: 'tk.open', board: 4 },
      { v: 1, t: 'tk.list.add', board: 4, name: 'A' },
      { v: 1, t: 'tk.list.add', board: 4, name: 'B' },
    ]);
    expect(store.created.value).toBe(4);
  });

  it('forgets the board it was waiting for after an error or a reconnect', () => {
    ws.receive({ v: 1, t: 'tk.boards', boards: [] });
    store.addBoard('Mine', {}, ['A']);
    ws.receive({ v: 1, t: 'error', code: 'tk_limit' });
    ws.sent = [];
    ws.receive({ v: 1, t: 'tk.boards', boards: [{ ...sum(9), name: 'Mine' }] });
    expect(sent()).toEqual([]);
    store.addBoard('Again', {});
    store.reset();
    ws.sent = [];
    ws.receive({ v: 1, t: 'tk.boards', boards: [{ ...sum(10), name: 'Again' }] });
    expect(sent()).toEqual([]);
  });
});
