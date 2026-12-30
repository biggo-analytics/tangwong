import type { TkCard, TkMirror } from '@tangwong/protocol';
import { beforeEach, expect, it } from 'vitest';
import { TaskStore } from '../src/lib/tasks';
import {
  bind,
  boards,
  findCard,
  frontOf,
  labelsOf,
  mayEditCard,
  NO_FILTER,
  ownCards,
  visible,
  whyShut,
} from '../src/ui/tasks/data';
import { linkedCard } from '../src/ui/tasks/link';

/* Mirror cards on the page (ADR 0052): one card in more than one place, seen from the board that only shows it. */

const face = (id: number, board: number, list: number, over: Partial<TkCard> = {}): TkCard => ({
  id,
  board,
  list,
  title: `C${id}`,
  pos: `a${id}`,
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
  ...over,
});
const here = (role: string | null) => ({
  id: 1,
  name: 'การตลาด',
  color: '',
  vis: 'members',
  tpl: false,
  role,
  members: 1,
  cards: 1,
  watch: false,
});
const there = (role: string | null) => ({ ...here(role), id: 2, name: 'เว็บ' });
/** What the board of the card adds to its mirror on board 1. */
const from: TkMirror = {
  card: 200,
  board: 2,
  list: 20,
  on: 'เว็บ',
  in: 'กำลังทำ',
  labels: [{ id: 50, board: 2, name: 'ด่วน', color: '#f00' }],
  fields: [{ id: 70, board: 2, name: 'ระดับ', type: 'drop', opts: ['สูง'], front: true, pos: 'a' }],
};
const mirror = (over: Partial<TkCard> = {}, m: TkMirror = from) =>
  face(101, 1, 10, { title: 'จ่ายเงิน', lbs: [50], vals: { '70': 'สูง' }, mirror: m, ...over });

let sent: Record<string, unknown>[];
let store: TaskStore;
const tell = (m: Record<string, unknown>) => store.handle({ v: 1, ...m } as never);
const snapshot = (board: 1 | 2, cards: TkCard[], role: string | null = 'member') =>
  tell({
    t: 'tk.board',
    board: board === 1 ? here(role) : there(role),
    members: [{ uid: 'me', role: 'member' }],
    lists: [
      { id: board * 10, board, name: 'ทำ', pos: 'a0' },
      { id: board * 10 + 1, board, name: 'เสร็จ', pos: 'a1', stage: 'done' },
    ],
    cards,
    labels: [],
    fields: [],
    watching: board === 1 ? [200] : [],
    templates: [],
  });
const b1 = () => boards.value.find((b) => b.id === '1')!;
const shown = () => findCard(b1(), '101')!;

beforeEach(() => {
  sent = [];
  store = new TaskStore((m) => sent.push(m));
  bind(store, 'me', [{ uid: 'me', name: 'Kit' }]);
  tell({ t: 'tk.boards', boards: [here('member'), there('member')] });
  store.openBoard(1);
  snapshot(1, [face(100, 1, 10), mirror()]);
  sent = [];
});

it('brings the labels, the fields and the following of the card along, and says where it is', () => {
  const k = shown();
  expect(k.mirror).toMatchObject({ card: '200', board: '2', on: 'เว็บ', in: 'กำลังทำ', arch: false });
  expect(labelsOf(b1(), k)).toEqual([{ id: '50', name: 'ด่วน', color: '#f00' }]);
  expect(frontOf(b1(), k).map((f) => f.name)).toEqual(['ระดับ']);
  expect(k.watch).toBe(true);
  expect(whyShut(k)).toBe('');
  // the numbers of a board are about its own cards
  expect(ownCards(b1()).map((c) => c.id)).toEqual(['100']);
});

it('leaves what a card says to the people of its own board, wherever it is shown', () => {
  expect(mayEditCard(b1(), shown())).toBe(true);
  tell({ t: 'tk.boards', boards: [here('member'), there(null)] });
  expect(mayEditCard(b1(), shown())).toBe(false);
  expect(mayEditCard(b1(), findCard(b1(), '100')!)).toBe(true);
  // reading here and working there
  tell({ t: 'tk.boards', boards: [here(null), there('member')] });
  expect(mayEditCard(b1(), shown())).toBe(true);
});

it('says why a mirror cannot be opened, and answers no filter for a card that I may not see', () => {
  tell({ t: 'tk.card', card: mirror({}, { ...from, arch: true }) });
  expect(whyShut(shown())).toContain('คลังของบอร์ด “เว็บ”');
  tell({ t: 'tk.card', card: mirror({ title: '', lbs: [], vals: {} }, {}) });
  expect(whyShut(shown())).toContain('ยังไม่ได้เข้า');
  expect(mayEditCard(b1(), shown())).toBe(false);
  expect(visible(shown(), NO_FILTER, undefined)).toBe(true);
  for (const f of [{ q: 'จ่าย' }, { who: ['me'] }, { lbs: ['50'] }])
    expect(visible(shown(), { ...NO_FILTER, ...f }, undefined)).toBe(false);
});

it('shows a mirror among the work of a sprint, and never as something to plan', () => {
  const only = (sprint: 'in' | 'out') => visible(shown(), { ...NO_FILTER, sprint }, 7);
  expect([only('in'), only('out')]).toEqual([true, false]);
  expect(visible(findCard(b1(), '100')!, { ...NO_FILTER, sprint: 'in' }, 7)).toBe(false);
});

it('keeps a board open as long as one part of the screen needs it', () => {
  store.openBoard(2);
  snapshot(2, [face(200, 2, 20)]);
  // the card of the mirror and a window that offers its columns
  store.openBoard(2);
  expect(sent).toEqual([{ t: 'tk.open', board: 2 }]);
  store.leaveBoard(2);
  expect(sent).toHaveLength(1);
  expect(boards.value.find((b) => b.id === '2')?.loaded).toBe(true);
  store.archiveCard(100, 'C100');
  store.leaveBoard(2);
  expect(sent.at(-1)).toEqual({ t: 'tk.close', board: 2 });
  expect(boards.value.find((b) => b.id === '2')?.loaded).toBe(false);
  // leaving a board behind the one on screen takes nothing from what can be taken back here
  expect(store.undos.undo()?.kind).toBe('archive');
  store.archiveCard(100, 'C100');
  store.closeBoard(1);
  expect(store.undos.undo()).toBeUndefined();
});

it('makes a mirror, takes it off the board and puts it back', () => {
  store.mirrorCard(200, 10);
  store.mirrorCard(200, 10, true);
  expect(sent).toEqual([
    { t: 'tk.card.mirror', id: 200, list: 10 },
    { t: 'tk.card.mirror', id: 200, list: 10, after: null },
  ]);
  store.archiveCard(101, 'จ่ายเงิน', true, 'mirror');
  expect(sent.at(-1)).toEqual({ t: 'tk.card.archive', id: 101 });
  expect(store.undos.undo()?.kind).toBe('mirror');
  expect(sent.at(-1)).toEqual({ t: 'tk.card.restore', id: 101 });
  expect(store.undos.redo()?.kind).toBe('mirror');
  expect(sent.at(-1)).toEqual({ t: 'tk.card.archive', id: 101 });
});

it('takes a tick through a mirror back, and the card out of the column for finished work', () => {
  store.editCard(101, { done: true });
  expect(sent).toEqual([{ t: 'tk.card.edit', id: 101, done: true }]);
  tell({ t: 'tk.card', card: mirror({ done: true }, { ...from, list: 21, in: 'เสร็จ' }) });
  store.undos.undo();
  expect(sent.slice(1)).toEqual([
    { t: 'tk.card.edit', id: 101, done: false },
    { t: 'tk.card.move', id: 200, list: 20 },
  ]);
  // nobody moved it: only the tick goes
  tell({ t: 'tk.card', card: mirror() });
  sent = [];
  store.editCard(101, { done: true });
  store.undos.undo();
  expect(sent.map((m) => m.t)).toEqual(['tk.card.edit', 'tk.card.edit']);
});

it('changes the card itself when its own board is open too, and puts it back where it lay', () => {
  store.openBoard(2);
  snapshot(2, [face(199, 2, 20), face(200, 2, 20, { title: 'จ่ายเงิน' })]);
  sent = [];
  store.editCard(101, { done: true });
  tell({ t: 'tk.card', card: face(200, 2, 21, { title: 'จ่ายเงิน', done: true }) });
  store.undos.undo();
  expect(sent).toEqual([
    { t: 'tk.card.edit', id: 200, done: true },
    { t: 'tk.card.edit', id: 200, done: false },
    { t: 'tk.card.move', id: 200, list: 20, after: 199 },
  ]);
});

it('reads the link of a card of this house, and nothing else', () => {
  const at = { pathname: '/h/abcdefghij' };
  expect(linkedCard('https://x.dev/h/abcdefghij?task=12.345', at)).toEqual({ board: 12, card: 345 });
  for (const text of [
    'https://x.dev/h/zyxwvutsrq?task=12.345',
    'https://x.dev/h/abcdefghij',
    'https://x.dev/h/abcdefghij?task=12',
    'ดู https://x.dev/h/abcdefghij?task=12.345',
    'https://x.dev/h/abcdefghij?task=12.345 ด้วย',
    'https://',
    'จ่ายเงิน',
  ])
    expect(linkedCard(text, at)).toBeNull();
});
