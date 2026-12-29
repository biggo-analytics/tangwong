import type { TkBoardSummary, TkCard } from '@tangwong/protocol';
import { beforeEach, describe, expect, it } from 'vitest';
import { TaskInbox } from '../src/lib/task-inbox';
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

  it('sends the person and date with the new card in one message', () => {
    store.addCard(10, 'Split', 100, undefined, { who: ['u2'], due: '2027-01-08' });
    expect(sent()).toEqual([
      { v: 1, t: 'tk.card.add', list: 10, title: 'Split', after: 100, who: ['u2'], due: '2027-01-08' },
    ]);
  });

  it('copies a card with chosen parts and renames a file, and shows the new name', () => {
    store.copyCard(100, { list: 10, title: 'Copy', with: { desc: true, files: true } });
    store.renameFile('tabcdefgh1', 'new.png');
    expect(sent()).toEqual([
      { v: 1, t: 'tk.card.copy', id: 100, list: 10, title: 'Copy', with: { desc: true, files: true } },
      { v: 1, t: 'tk.file.rename', id: 'tabcdefgh1', name: 'new.png' },
    ]);
    const file = { id: 'tabcdefgh1', uid: 'u1', name: 'old.png', type: 'image/png', size: 1, at: 1 };
    store.detail.value = {
      card: 100,
      desc: '',
      checks: [],
      items: [],
      comments: [],
      comTotal: 0,
      log: [],
      watching: false,
      former: {},
      files: [file],
      links: [],
      votes: [],
    };
    ws.receive({ v: 1, t: 'tk.file', card: 100, file: { ...file, name: 'new.png' } });
    expect(store.detail.value?.files[0]?.name).toBe('new.png');
  });

  it('sends list copy and sort, a filtered search and asks for my items', () => {
    store.copyList(10, 'Copy');
    store.sortList(10, 'due', -1);
    store.search('', { who: ['u1'], not: { is: ['done'] } }, 'due');
    store.loadMyItems();
    expect(sent()).toEqual([
      { v: 1, t: 'tk.list.copy', id: 10, name: 'Copy' },
      { v: 1, t: 'tk.list.sort', id: 10, by: 'due', dir: -1 },
      { v: 1, t: 'tk.search', f: { who: ['u1'], not: { is: ['done'] } }, sort: 'due' },
      { v: 1, t: 'tk.items.mine' },
    ]);
    ws.receive({
      v: 1,
      t: 'tk.myitems',
      items: [{ board: 1, card: 100, check: 5, item: 6, text: 'x', due: '', done: false }],
    });
    expect(store.myItems.value?.length).toBe(1);
  });

  it('moves or archives a whole column with one message', () => {
    store.clearList(10, 12);
    store.clearList(10);
    expect(sent()).toEqual([
      { v: 1, t: 'tk.list.clear', id: 10, to: 12 },
      { v: 1, t: 'tk.list.clear', id: 10 },
    ]);
  });

  it('sends pasted checklist lines in as few messages as fit, also when the checklist is made first', () => {
    const lines = Array.from({ length: 40 }, (_, i) => `line ${i}`);
    store.addItems(100, lines, 5);
    expect(sent()).toEqual([{ v: 1, t: 'tk.item.add', check: 5, text: 'line 0', more: lines.slice(1) }]);
    ws.sent = [];
    // long lines are split over messages, none over the size the server takes, and none is lost
    const long = Array.from({ length: 60 }, (_, i) => `${i} ${'ก'.repeat(190)}`);
    store.addItems(100, long, 5);
    const parts = sent() as { text: string; more?: string[] }[];
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.flatMap((m) => [m.text, ...(m.more ?? [])])).toEqual(long);
    expect(Math.max(...ws.sent.map((m) => String(m).length))).toBeLessThan(8000);
    ws.sent = [];
    // a card with no checklist: the lines wait for it
    store.addItems(100, ['one', 'two']);
    expect(sent()).toEqual([{ v: 1, t: 'tk.check.add', card: 100, title: 'เช็กลิสต์' }]);
    ws.receive({
      v: 1,
      t: 'tk.detail',
      card: 100,
      desc: '',
      checks: [{ id: 7, card: 100, title: 'เช็กลิสต์', pos: 'V' }],
      items: [],
      comments: [],
      comTotal: 0,
      log: [],
      watching: false,
    });
    expect(sent().at(-1)).toEqual({ v: 1, t: 'tk.item.add', check: 7, text: 'one', more: ['two'] });
  });

  it('every small action is one message', () => {
    const start = sent().length;
    store.openCard(100);
    store.loadArchive(1);
    store.addList(1, 'ใหม่');
    store.addList(1, 'แรก', null);
    store.moveList(10, 11);
    store.editCard(100, { pts: 3 });
    store.addComment(100, 'ดี');
    store.addComment(100, 'รูป', ['tf']);
    store.react(7, '👍');
    store.copyBoard(1, 'สำเนา', true, 4);
    store.closeCard();
    store.closeBoard(1);
    expect(sent().slice(start)).toEqual([
      { v: 1, t: 'tk.card.open', id: 100 },
      { v: 1, t: 'tk.archive', board: 1 },
      { v: 1, t: 'tk.list.add', board: 1, name: 'ใหม่' },
      { v: 1, t: 'tk.list.add', board: 1, name: 'แรก', after: null },
      { v: 1, t: 'tk.list.move', id: 10, after: 11 },
      { v: 1, t: 'tk.card.edit', id: 100, pts: 3 },
      { v: 1, t: 'tk.com.add', card: 100, text: 'ดี' },
      { v: 1, t: 'tk.com.add', card: 100, text: 'รูป', att: ['tf'] },
      { v: 1, t: 'tk.com.react', id: 7, emoji: '👍' },
      { v: 1, t: 'tk.board.copy', from: 1, name: 'สำเนา', ref: expect.any(String), cards: true, project: 4 },
      { v: 1, t: 'tk.card.close' },
      { v: 1, t: 'tk.close', board: 1 },
    ]);
  });

  it('follows the people and the fields of an open board, and forgets it when it is closed', () => {
    store.handle({ v: 1, t: 'tk.boards', boards: [sum(1), sum(2)] } as never);
    store.handle(board() as never);
    store.handle({ v: 1, t: 'tk.members', board: 1, members: [{ uid: 'u2', role: 'member' }] } as never);
    store.handle({ v: 1, t: 'tk.members', board: 9, members: [] } as never); // not open here
    const field = { id: 7, board: 1, name: 'งบ', type: 'number', opts: [], front: true, pos: 'a' };
    store.handle({ v: 1, t: 'tk.field', field } as never);
    expect(store.open.value[1]).toMatchObject({ members: [{ uid: 'u2' }], fields: [field] });
    // the line of the board in the list is the newest one, whichever message brought it
    store.handle({ ...board(), board: { ...sum(1), name: 'ชื่อใหม่' } } as never);
    expect(store.boards.value?.map((b) => b.name)).toEqual(['ชื่อใหม่', 'B2']);
    store.closeBoard(1);
    expect(store.open.value).toEqual({});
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

  it('keeps the cards of a column that was put away, and drops them when it is deleted', () => {
    ws.receive({ ...board(), templates: [card(102, 10, 'a2', { tpl: true })] });
    ws.receive({ v: 1, t: 'tk.gone', kind: 'list', id: 10, board: 1 });
    const now = () => store.open.value[1]!;
    expect(store.lists(1)).toEqual([]);
    // somebody may have one of them open
    expect(now().cards.map((c) => c.id)).toEqual([100, 101]);
    // renamed by somebody else just after it was put away: it stays away
    ws.receive({ v: 1, t: 'tk.list', list: { id: 10, board: 1, name: 'ชื่อใหม่', pos: 'a0', arch: 5 } });
    expect(store.lists(1)).toEqual([]);
    ws.receive({ v: 1, t: 'tk.archived', board: 1, lists: [], cards: [card(9, 10, 'z', { arch: 3 })] });
    ws.receive({ v: 1, t: 'tk.gone', kind: 'list', id: 10, board: 1 });
    expect(now()).toMatchObject({ cards: [], templates: [], archived: { cards: [] } });
  });

  it('keeps a card in one place: on the board, among the templates or in the archive', () => {
    ws.receive(board());
    ws.receive({ v: 1, t: 'tk.archived', board: 1, lists: [], cards: [] });
    const now = () => store.open.value[1]!;
    const where = () => [now().cards, now().templates, now().archived!.cards].map((xs) => xs.map((c) => c.id));
    ws.receive({ v: 1, t: 'tk.card', card: card(100, 10, 'a1', { arch: 7 }) });
    expect(where()).toEqual([[101], [], [100]]);
    ws.receive({ v: 1, t: 'tk.card', card: card(100, 10, 'a1', { tpl: true }) });
    expect(where()).toEqual([[101], [100], []]);
    ws.receive({ v: 1, t: 'tk.card', card: card(100, 10, 'a1') });
    expect(where()).toEqual([[101, 100], [], []]);
  });

  it('marks a card I follow at once, also when it is not open, and goes by what an open card says', () => {
    ws.receive(board());
    ws.receive({ ...board(), board: sum(2), cards: [card(200, 20, 'a0')] });
    const marks = () => [store.open.value[1]!.watching, store.open.value[2]!.watching];
    store.watchCard(100, true);
    expect(sent()).toEqual([{ v: 1, t: 'tk.watch', card: 100, on: true }]);
    expect(marks()).toEqual([[100], []]);
    store.watchCard(100, false);
    expect(marks()).toEqual([[], []]);
    ws.receive({
      v: 1,
      t: 'tk.detail',
      card: 101,
      desc: '',
      checks: [],
      items: [],
      comments: [],
      comTotal: 0,
      log: [],
      watching: true,
    });
    expect(marks()).toEqual([[101], []]);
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

  it('asks again for a board, a card and an archive that the screen shows, also when no answer came yet', () => {
    // a link opens the card before the house is connected: these two are lost
    store.openBoard(7);
    store.openCard(70);
    ws.sent = [];
    store.reset();
    expect(sent()).toEqual([
      { v: 1, t: 'tk.boards' },
      { v: 1, t: 'tk.open', board: 7 },
      { v: 1, t: 'tk.card.open', id: 70 },
    ]);
    store.closeCard();
    store.closeBoard(7);
    store.openBoard(1);
    ws.receive(board());
    ws.receive({ v: 1, t: 'tk.archived', board: 1, lists: [], cards: [] });
    ws.sent = [];
    store.reset();
    expect(sent()).toEqual([
      { v: 1, t: 'tk.boards' },
      { v: 1, t: 'tk.open', board: 1 },
      { v: 1, t: 'tk.archive', board: 1 },
    ]);
    // a board that is gone is not asked for any more
    ws.receive({ v: 1, t: 'tk.gone', kind: 'board', id: 1 });
    ws.sent = [];
    store.reset();
    expect(sent()).toEqual([{ v: 1, t: 'tk.boards' }]);
  });

  it('opens only the board I asked for, matched by my ref, never one someone else made', () => {
    ws.receive({ v: 1, t: 'tk.boards', boards: [sum(1)] });
    store.addBoard('Mine', { kit: 'agile', project: 3 });
    const ref = sent().at(-1).ref;
    expect(ref).toMatch(/^r/);
    expect(sent()).toEqual([{ v: 1, t: 'tk.board.add', name: 'Mine', ref, kit: 'agile', project: 3 }]);
    ws.sent = [];
    // someone else's new board: only the broadcast list arrives, and a created message carrying another ref is ignored
    ws.receive({ v: 1, t: 'tk.boards', boards: [sum(1), { ...sum(2), name: 'Mine' }] });
    ws.receive({ v: 1, t: 'tk.board.created', board: 2, ref: 'other' });
    ws.receive({ v: 1, t: 'tk.board.created', board: 2 });
    expect(sent()).toEqual([]);
    expect(store.created.value).toBeNull();
    ws.receive({ v: 1, t: 'tk.board.created', board: 4, ref });
    // the screen opens it
    expect(sent()).toEqual([]);
    expect(store.created.value).toBe(4);
  });

  it('keeps projects, sprints, rules and watched columns as the server sends them', () => {
    const project = { id: 3, name: 'P', desc: '', color: '', start: '', due: '', mine: true };
    ws.receive({ v: 1, t: 'tk.boards', boards: [sum(1)], projects: [project] });
    expect(store.projects.value).toEqual([project]);
    const ref = store.addProject({ name: 'Q' });
    ws.receive({ v: 1, t: 'tk.project.created', id: 9, ref });
    expect(store.projectMade.value).toEqual({ id: 9, ref });
    const sprint = { id: 5, board: 1, name: 'Sprint 1', goal: '', start: '', end: '', state: 'plan' };
    const rule = { id: 6, board: 1, name: 'R', trig: { on: 'button' }, acts: [{ do: 'archive' }] };
    ws.receive({ ...board(), sprints: [sprint], listWatch: [10] });
    const now = () => store.open.value[1]!;
    expect(now()).toMatchObject({ sprints: [sprint], rules: [], listWatch: [10] });
    ws.receive({ v: 1, t: 'tk.sprint', sprint: { ...sprint, state: 'on' } });
    ws.receive({ v: 1, t: 'tk.rule', rule });
    ws.receive({ v: 1, t: 'tk.list.watching', board: 1, ids: [] });
    expect(now()).toMatchObject({ sprints: [{ state: 'on' }], rules: [rule], listWatch: [] });
    ws.receive({ v: 1, t: 'tk.card', card: card(100, 10, 'a1', { sprint: 5 }) });
    ws.receive({ v: 1, t: 'tk.card', card: card(101, 10, 'a0', { sprint: 4 }) });
    ws.receive({ v: 1, t: 'tk.sprint.gone', board: 1, id: 5 });
    ws.receive({ v: 1, t: 'tk.rule.gone', board: 1, id: 6 });
    expect(now()).toMatchObject({ sprints: [], rules: [] });
    // its cards are in no sprint again, so the next one can take them
    expect(now().cards.map((c) => c.sprint)).toEqual([undefined, 4]);
    // an older server says nothing about projects
    ws.receive({ v: 1, t: 'tk.boards', boards: [sum(1)] });
    expect(store.projects.value).toEqual([]);
  });

  it('adds an older page of the history under what is shown, and starts again for a fresh one', () => {
    const line = (id: number) => ({ id, board: 1, uid: 'u1', kind: 'card.add', data: {}, at: id });
    store.loadActivity(1);
    ws.receive({ v: 1, t: 'tk.activity', board: 1, log: [line(9), line(8)], cards: { 1: 'A' }, more: true });
    store.loadActivity(1, 8);
    expect(sent()).toEqual([
      { v: 1, t: 'tk.activity', board: 1 },
      { v: 1, t: 'tk.activity', board: 1, before: 8 },
    ]);
    const older = { v: 1, t: 'tk.activity', board: 1, log: [line(7)], cards: { 2: 'B' }, more: false, older: true };
    ws.receive({ ...older, former: { u9: 'Old' } });
    expect(store.activity.value).toMatchObject({ cards: { 1: 'A', 2: 'B' }, former: { u9: 'Old' }, more: false });
    expect(store.activity.value?.log.map((l) => l.id)).toEqual([9, 8, 7]);
    ws.receive({ v: 1, t: 'tk.activity', board: 1, log: [line(10)], cards: {}, more: true });
    expect(store.activity.value?.log.map((l) => l.id)).toEqual([10]);
    // another board's history does not show the last one's while it loads
    store.loadActivity(2);
    expect(store.activity.value).toBeNull();
  });

  it('forgets the board it was waiting for after an error or a reconnect', () => {
    store.addBoard('Mine');
    const r1 = sent().at(-1).ref;
    ws.receive({ v: 1, t: 'error', code: 'tk_limit' });
    ws.sent = [];
    ws.receive({ v: 1, t: 'tk.board.created', board: 9, ref: r1 });
    store.addBoard('Again');
    const r2 = sent().at(-1).ref;
    store.reset();
    ws.sent = [];
    ws.receive({ v: 1, t: 'tk.board.created', board: 10, ref: r2 });
    expect(sent()).toEqual([]);
    expect(store.created.value).toBeNull();
  });
});

describe('task inbox', () => {
  it('keeps notices and a pending link across the first open, reconnect and reopen', () => {
    const inbox = new TaskInbox((m) => ws.send(JSON.stringify({ v: 1, ...m })));
    ws.onmessage = (e) => inbox.handle(JSON.parse(e.data as string));
    inbox.reset();
    inbox.loadNotices();
    ws.receive({ v: 1, t: 'tk.notices', items: [], unread: 2, off: ['due'] });
    ws.receive({ v: 1, t: 'tk.boards', boards: [sum(1)] });
    inbox.goTo(1, 100);
    expect(inbox.store).toBeUndefined();
    expect(inbox.notices.value.unread).toBe(2);
    const active = inbox.openStore(TaskStore);
    expect(active.goto.value).toEqual({ board: 1, card: 100 });
    expect(active.boards.value).toEqual([sum(1)]);
    expect(active.notices.value.off).toEqual(['due']);
    ws.receive(board());
    ws.receive({ v: 1, t: 'tk.notices', items: [], unread: 0, off: [] });
    expect(inbox.notices.value.unread).toBe(0);
    inbox.reset();
    expect(inbox.openStore(TaskStore)).toBe(active);
    expect(sent()).toEqual([
      { v: 1, t: 'tk.notices' },
      { v: 1, t: 'tk.boards' },
      { v: 1, t: 'tk.open', board: 1 },
    ]);
  });

  it('forgets revoked boards before first open and keeps another session isolated', () => {
    const inbox = new TaskInbox((m) => ws.send(JSON.stringify({ v: 1, ...m })));
    ws.onmessage = (e) => inbox.handle(JSON.parse(e.data as string));
    ws.receive({ v: 1, t: 'tk.boards', boards: [sum(1), sum(2)] });
    ws.receive({ v: 1, t: 'tk.gone', kind: 'board', id: 1 });
    inbox.reset();
    inbox.markRead();
    inbox.setNotify('due', false);
    expect(sent()).toEqual([
      { v: 1, t: 'tk.boards' },
      { v: 1, t: 'tk.notice.read' },
      { v: 1, t: 'tk.notify', kind: 'due', on: false },
    ]);
    expect(inbox.handle({ t: 'error', code: 'other' })).toBe(false);
    expect(inbox.handle({ t: 'error', code: 'tk_not_found' })).toBe(true);
    const active = inbox.openStore(TaskStore);
    expect(active.boards.value).toEqual([sum(2)]);
    expect(active.error.value).toBe('tk_not_found');
    const other = new TaskInbox(() => undefined).openStore(TaskStore);
    expect(other.boards.value).toBeNull();
    expect(other.error.value).toBeNull();
  });
});
