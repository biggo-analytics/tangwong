import type { TkCard } from '@tangwong/protocol';
import { beforeEach, expect, it } from 'vitest';
import { undoing } from '../src/lib/task-undo';
import { TaskStore } from '../src/lib/tasks';

/* Taking back what I did to cards: the message that is sent, and what is left to take back or do again after it. */

const card = (id: number, list: number, pos: string, extra: Partial<TkCard> = {}): TkCard => ({
  id,
  board: 1,
  list,
  title: `C${id}`,
  pos,
  who: ['u1'],
  lbs: [5],
  start: '',
  due: '2026-12-30',
  dueTime: '17:00',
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

let sent: Record<string, unknown>[];
let store: TaskStore;
/** The server's answer: the card as it is now. */
const now = (c: TkCard) => store.handle({ v: 1, t: 'tk.card', card: c } as { t: string });
const last = () => sent.at(-1);

beforeEach(() => {
  sent = [];
  store = new TaskStore((m) => sent.push(m));
  store.openBoard(1);
  store.handle({
    v: 1,
    t: 'tk.board',
    board: {
      id: 1,
      name: 'B',
      color: '',
      vis: 'members',
      tpl: false,
      role: 'admin',
      members: 1,
      cards: 3,
      watch: false,
    },
    members: [
      { uid: 'u1', role: 'admin' },
      { uid: 'u2', role: 'member' },
    ],
    lists: [
      { id: 10, board: 1, name: 'Todo', pos: 'a' },
      { id: 11, board: 1, name: 'Doing', pos: 'b' },
      { id: 12, board: 1, name: 'Done', pos: 'c', stage: 'done' },
    ],
    cards: [card(100, 10, 'a'), card(101, 10, 'b'), card(102, 11, 'a')],
    labels: [{ id: 5, board: 1, name: 'ด่วน', color: '#fff' }],
    fields: [],
    sprints: [{ id: 7, board: 1, name: 'Sprint 1', goal: '', start: '', end: '', state: 'on' }],
    watching: [],
    templates: [],
  } as { t: string });
  sent.length = 0;
});

it('puts a card back where it lay, and moves it again', () => {
  store.moveCard(101, 11);
  expect(last()).toEqual({ t: 'tk.card.move', id: 101, list: 11 });
  now(card(101, 11, 'b'));
  expect(store.undos.undo()).toMatchObject({ kind: 'move', title: 'C101' });
  expect(last()).toEqual({ t: 'tk.card.move', id: 101, list: 10, after: 100 });
  now(card(101, 10, 'b'));
  expect(store.undos.undo(), 'nothing else was done').toBeUndefined();
  expect(store.undos.redo()).toMatchObject({ kind: 'move' });
  expect(last()).toEqual({ t: 'tk.card.move', id: 101, list: 11, after: 102 });
  now(card(101, 11, 'b'));
  store.undos.undo();
  expect(last()).toEqual({ t: 'tk.card.move', id: 101, list: 10, after: 100 });
  // the first of its column goes back to the top
  now(card(101, 10, 'b'));
  store.moveCard(100, 10, 101);
  now(card(100, 10, 'c'));
  store.undos.undo();
  expect(last()).toEqual({ t: 'tk.card.move', id: 100, list: 10, after: null });
  // let go where it was picked up: that is no step
  now(card(100, 10, 'a'));
  store.moveCard(101, 10, 100);
  expect(store.undos.undo()).toBeUndefined();
});

it('gives back the whole date, with the hour that goes with the day', () => {
  const step = store.editCard(100, { due: '' });
  expect(last()).toEqual({ t: 'tk.card.edit', id: 100, due: '' });
  now(card(100, 10, 'a', { due: '', dueTime: undefined as unknown as string }));
  // from the button of the message, also when something else was done since
  store.editCard(101, { title: 'อื่น' });
  now(card(101, 10, 'b', { title: 'อื่น' }));
  expect(store.undos.undo(step)).toBe(step);
  expect(last()).toEqual({ t: 'tk.card.edit', id: 100, due: '2026-12-30', dueTime: '17:00' });
  expect(store.undos.undo()).toMatchObject({ kind: 'title', title: 'C101' });
  expect(last()).toEqual({ t: 'tk.card.edit', id: 101, title: 'C101' });
});

it('opens a card again and fetches it from the column the tick had sent it to', () => {
  store.editCard(101, { done: true });
  // (a rule of the board moved it)
  now(card(101, 12, 'a', { done: true }));
  sent.length = 0;
  store.undos.undo();
  expect(sent).toEqual([
    { t: 'tk.card.edit', id: 101, done: false },
    { t: 'tk.card.move', id: 101, list: 10, after: 100 },
  ]);
  now(card(101, 10, 'b'));
  // one step to do again, not two
  sent.length = 0;
  store.undos.redo();
  expect(sent).toEqual([{ t: 'tk.card.edit', id: 101, done: true }]);
  now(card(101, 11, 'c', { done: true }));
  // somebody took it to another working column: it stays there
  sent.length = 0;
  store.undos.undo();
  expect(sent).toEqual([{ t: 'tk.card.edit', id: 101, done: false }]);
});

it('leaves out who and what has left the board since', () => {
  now(card(100, 10, 'a', { who: ['u1', 'u2'], lbs: [5], sprint: 7 }));
  store.editCard(100, { who: [] });
  store.editCard(100, { lbs: [] });
  store.editCard(100, { sprint: null });
  now(card(100, 10, 'a', { who: [], lbs: [] }));
  store.handle({ v: 1, t: 'tk.members', board: 1, members: [{ uid: 'u1', role: 'admin' }] } as { t: string });
  store.handle({ v: 1, t: 'tk.gone', kind: 'label', id: 5, board: 1 } as { t: string });
  store.handle({ v: 1, t: 'tk.sprint.gone', board: 1, id: 7 } as { t: string });
  store.undos.undo();
  expect(last()).toEqual({ t: 'tk.card.edit', id: 100, sprint: null });
  store.undos.undo();
  expect(last()).toEqual({ t: 'tk.card.edit', id: 100, lbs: [] });
  store.undos.undo();
  expect(last()).toEqual({ t: 'tk.card.edit', id: 100, who: ['u1'] });
});

it('takes back a description, which only an open card tells, and the archive', () => {
  store.editCard(100, { desc: 'ใหม่' });
  expect(store.undos.undo(), 'not known what was there').toBeUndefined();
  const detail = { card: 100, checks: [], items: [], comments: [], comTotal: 0, log: [], watching: false };
  store.handle({ v: 1, t: 'tk.detail', ...detail, desc: 'เดิม' } as { t: string });
  store.editCard(100, { desc: 'ใหม่' });
  store.closeCard();
  store.undos.undo();
  expect(last()).toEqual({ t: 'tk.card.edit', id: 100, desc: 'เดิม' });
  store.undos.redo();
  expect(last()).toEqual({ t: 'tk.card.edit', id: 100, desc: 'ใหม่' });
  store.archiveCard(100, 'C100');
  expect(last()).toEqual({ t: 'tk.card.archive', id: 100 });
  store.handle({ v: 1, t: 'tk.gone', kind: 'card', id: 100, board: 1 } as { t: string });
  store.undos.undo();
  expect(last()).toEqual({ t: 'tk.card.restore', id: 100 });
  expect(store.undos.redo()).toMatchObject({ kind: 'archive', title: 'C100' });
  expect(last()).toEqual({ t: 'tk.card.archive', id: 100 });
});

it('forgets what can be done again after something new, and everything when the board closes', () => {
  store.editCard(100, { title: 'หนึ่ง' });
  now(card(100, 10, 'a', { title: 'หนึ่ง' }));
  store.undos.undo();
  now(card(100, 10, 'a'));
  store.editCard(100, { pts: 3 });
  expect(store.undos.redo()).toBeUndefined();
  now(card(100, 10, 'a', { pts: 3 }));
  store.closeBoard(1);
  expect(store.undos.undo()).toBeUndefined();
  // no more than fifty steps are kept
  store.openBoard(1);
  for (let i = 0; i < 60; i++) store.archiveCard(200 + i, `${i}`);
  let n = 0;
  while (store.undos.undo()) n++;
  expect(n).toBe(50);
});

it('knows no way back for what it cannot give back whole', () => {
  const c = card(1, 10, 'a');
  expect(undoing(c, { att: ['f1'] })).toBeNull();
  expect(undoing(c, { title: 'ใหม่', tpl: true })).toBeNull();
  expect(undoing(c, { title: 'C1' }), 'nothing changes').toBeNull();
  expect(undoing(c, {})).toBeNull();
  expect(undoing(c, { start: '2026-12-01', due: '2027-01-02' })).toEqual({
    kind: 'dates',
    was: { start: '', due: '2026-12-30', dueTime: '17:00' },
  });
});

it('says how many cards the rules of the board did not get to', () => {
  expect(store.handle({ v: 1, t: 'tk.rule.left', board: 1, cards: 167 } as { t: string })).toBe(true);
  expect(store.unruled.value).toBe(167);
});
