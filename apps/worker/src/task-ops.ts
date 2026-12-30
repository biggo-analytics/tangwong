import {
  TK_MAX_CARDS_ACTIVE,
  TK_MAX_CARDS_HOUSE,
  TK_MAX_CHECKS,
  TK_MAX_COMMENTS,
  TK_MAX_ITEMS,
  type TkStage,
} from '@tangwong/protocol';
import { dayOf, daysBetween, dueAt, laterDay, nextRepeat } from '@tangwong/protocol/task-logic';
import { POS_REBALANCE, spread } from './task-pos';
import { type CardRow, type ListRow, parse, type TaskBoards } from './tasks';

/*
 * What can happen to a card (ADR 0050), once and in one place: a person's own click, a rule or button of the board and
 * the meeting assistant all go through these, so each keeps the same history, tells the same people and has the same
 * effect of a column on the cards in it. They check nothing about who is asking: the caller did, and calls them inside
 * `TaskBoards.act`, which runs them in one transaction and sends the messages afterwards.
 */

/** Something that happened to a card, which may set off a rule. */
export type TaskEvent = { card: number } & (
  | { on: 'add' | 'move'; list: number }
  | { on: 'done' | 'undone' | 'who' | 'checks' }
  | { on: 'label'; label: number }
);

/** What one change did, for the rules it sets off and the messages that follow it. */
export interface Batch {
  board: number;
  /** Who the history and the notices name: a member, `sys:rule` or `sys:meet`. */
  actor: string;
  /** Not told about it: whoever started it. */
  quiet: Set<string>;
  events: TaskEvent[];
  /** Cards to send again, cards that left the board, lists whose keys must be spread, sprints that changed. */
  cards: Set<number>;
  gone: Set<number>;
  crowded: Set<number>;
  sprints: Set<number>;
  /** The numbers on the list of boards changed; a due date did. */
  lists: boolean;
  wake: boolean;
  /** Cards that a rule was not run on any more, because one change may set off only so much. */
  left: Set<number>;
  /** What the rules did for it, as work of whoever started it. */
  spent: number;
}

export const newBatch = (board: number, actor: string): Batch => ({
  board,
  actor,
  quiet: new Set([actor]),
  events: [],
  cards: new Set(),
  gone: new Set(),
  crowded: new Set(),
  sprints: new Set(),
  lists: false,
  wake: false,
  left: new Set(),
  spent: 0,
});

/** What another change to the same board did, to be told together with this one. */
export function join(o: Batch, more: Batch) {
  for (const k of ['cards', 'gone', 'crowded', 'sprints'] as const) for (const id of more[k]) o[k].add(id);
  o.lists ||= more.lists;
  o.wake ||= more.wake;
}

/** Room for `n` more cards on a board and in the house. */
export const roomFor = (t: TaskBoards, board: number, n = 1): boolean =>
  t.count('SELECT COUNT(*) AS n FROM tk_cards WHERE board = ? AND arch IS NULL AND tpl = 0', board) + n <=
    TK_MAX_CARDS_ACTIVE && t.count('SELECT COUNT(*) AS n FROM tk_cards') + n <= TK_MAX_CARDS_HOUSE;

const people = (t: TaskBoards, card: number) =>
  t.sql
    .exec<{ uid: string }>('SELECT uid FROM tk_card_members WHERE card = ?', card)
    .toArray()
    .map((r) => r.uid);

/** Who made a card: a person, or nobody when a rule or the meeting assistant did. */
const maker = (o: Batch) => (o.actor.startsWith('sys:') ? '' : o.actor);

/** What a new card may start with. */
export interface NewCard {
  title: string;
  after?: number | null | undefined;
  /** A template card of the board to copy. */
  from?: CardRow | undefined;
  desc?: string | undefined;
  who?: string[] | undefined;
  due?: string | undefined;
  dueTime?: string | undefined;
  lbs?: number[] | undefined;
  pts?: number | null | undefined;
}

export function addCard(t: TaskBoards, o: Batch, list: ListRow, n: NewCard): number {
  const now = t.h.now();
  const pos = t.place('tk_cards', 'list', list.id, n.after);
  if (pos.length > POS_REBALANCE) o.crowded.add(list.id);
  const id = n.from
    ? t.copyCardInto(n.from, { board: list.board, list: list.id, pos, uid: maker(o), title: n.title })
    : t.sql
        .exec<{ id: number }>(
          'INSERT INTO tk_cards(board, list, title, descr, pos, by, created, active) VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING id',
          list.board,
          list.id,
          n.title,
          n.desc ?? '',
          pos,
          maker(o),
          now,
          now,
        )
        .one().id;
  if (n.due !== undefined)
    t.sql.exec('UPDATE tk_cards SET due = ?, due_time = ? WHERE id = ?', n.due, n.due ? (n.dueTime ?? '') : '', id);
  if (n.pts !== undefined) t.sql.exec('UPDATE tk_cards SET pts = ? WHERE id = ?', n.pts, id);
  for (const l of new Set(n.lbs ?? []))
    t.sql.exec('INSERT OR IGNORE INTO tk_card_labels(card, label) VALUES (?, ?)', id, l);
  const row = t.cardRow(id)!;
  const who = [...new Set(n.who ?? [])];
  if (who.length) {
    for (const u of who) t.sql.exec('INSERT OR IGNORE INTO tk_card_members(card, uid) VALUES (?, ?)', id, u);
    for (const u of who) if (!o.quiet.has(u)) t.notice(u, 'assign', row, o.actor);
    t.log(o.board, id, o.actor, 'card.who', { who });
  }
  t.log(o.board, id, o.actor, 'card.add', { list: list.id });
  t.tellWatchers(row, o.actor, [...o.quiet, ...who], 'new');
  o.cards.add(id);
  o.lists = true;
  if (n.due) o.wake = true;
  o.events.push({ on: 'add', card: id, list: list.id });
  entered(t, o, row, '', list);
  return id;
}

/**
 * What a column does to a card that comes into it: a `done` column finishes it and leaving one opens it again; on a
 * board with sprints the backlog takes it out of its sprint, and a working column puts it into the current one.
 */
export function entered(t: TaskBoards, o: Batch, c: CardRow, from: TkStage, list: ListRow) {
  if (c.tpl) return;
  if (list.stage === 'done') setDone(t, o, c.id, true, c.list);
  else if (from === 'done') setDone(t, o, c.id, false);
  if (!t.board(list.board)?.agile || !list.stage) return;
  const old = c.sprint ? t.sprintRow(c.sprint) : undefined;
  let sprint = c.sprint;
  if (list.stage === 'backlog') sprint = null;
  else if (!old || (old.state === 'done' && list.stage !== 'done')) sprint = t.currentSprint(list.board);
  if (sprint !== c.sprint) t.sql.exec('UPDATE tk_cards SET sprint = ? WHERE id = ?', sprint, c.id);
}

/**
 * Whole columns that came to a board with their cards: open cards in a working column join the sprint, as if each had
 * been put there. Finished ones do not: they are no work of this sprint.
 */
export function joinSprint(t: TaskBoards, board: number, lists: Iterable<number>) {
  const sprint = t.board(board)?.agile ? t.currentSprint(board) : null;
  if (sprint === null) return;
  for (const id of lists)
    if (['todo', 'doing', 'review'].includes(t.list(id)?.stage ?? ''))
      t.sql.exec(
        `UPDATE tk_cards SET sprint = ?
         WHERE list = ? AND sprint IS NULL AND done = 0 AND tpl = 0 AND arch IS NULL AND mirror IS NULL`,
        sprint,
        id,
      );
}

export function moveCard(t: TaskBoards, o: Batch, id: number, list: ListRow, after?: number | null) {
  const c = t.cardRow(id);
  if (!c) return;
  const pos = t.place('tk_cards', 'list', list.id, after, c.id);
  if (pos.length > POS_REBALANCE) o.crowded.add(list.id);
  t.sql.exec('UPDATE tk_cards SET list = ?, pos = ?, active = ? WHERE id = ?', list.id, pos, t.h.now(), c.id);
  o.cards.add(c.id);
  if (list.id !== c.list) moved(t, o, c, list);
}

/** After a card changed columns: its history, who hears of it, and what the column does to it. */
export function moved(t: TaskBoards, o: Batch, c: CardRow, list: ListRow, quietly = false) {
  if (!quietly) t.log(o.board, c.id, o.actor, 'card.move', { from: c.list, to: list.id });
  t.tellWatchers({ ...c, list: list.id }, o.actor, o.quiet, 'move', c.list);
  o.events.push({ on: 'move', card: c.id, list: list.id });
  entered(t, o, c, t.list(c.list)?.stage ?? '', list);
}

/** Finish a card or open it again. `home` is the column it came from, when finishing it moved it. */
export function setDone(t: TaskBoards, o: Batch, id: number, on: boolean, home?: number) {
  const c = t.cardRow(id);
  if (!c || !!c.done === on) return;
  t.sql.exec('UPDATE tk_cards SET done = ?, done_at = ? WHERE id = ?', on ? 1 : 0, on ? t.h.now() : null, c.id);
  t.touch(c.id);
  t.log(o.board, c.id, o.actor, on ? 'card.done' : 'card.undone');
  if (on) t.tellWatchers(c, o.actor, o.quiet, 'done');
  o.cards.add(c.id);
  o.wake = true;
  o.events.push({ on: on ? 'done' : 'undone', card: c.id });
  if (on && c.rep && !c.tpl) again(t, o, c, home);
}

/** The day of the month a repeating card is about: the one its first card had, until somebody gives it another date. */
function monthDay(t: TaskBoards, c: CardRow): number {
  const born = t.sql
    .exec<{ data: string }>(
      "SELECT data FROM tk_log WHERE card = ? AND kind = 'card.again' ORDER BY id DESC LIMIT 1",
      c.id,
    )
    .toArray()[0];
  const was = parse<{ due?: string; dom?: number }>(born?.data ?? '{}', {});
  return was.dom && was.due === c.due ? was.dom : Number(c.due.slice(8));
}

/** A repeating card was finished: its next one, with the same content and people, due one step on. */
function again(t: TaskBoards, o: Batch, c: CardRow, home = c.list) {
  const now = t.h.now();
  const dom = monthDay(t, c);
  let due = nextRepeat(c.due, c.rep, dayOf(now), dom);
  // finished later than its hour on that day: a card that is late from the start helps nobody, so the one after it
  if (due && (dueAt(due, c.due_time) ?? now) < now) due = nextRepeat(due, c.rep, dayOf(now), dom);
  if (!due || !roomFor(t, c.board)) return;
  const live = t.lists(c.board);
  const list =
    live.find((l) => l.stage === 'todo') ??
    live.find((l) => l.id === home && l.stage !== 'done') ??
    live.find((l) => l.stage !== 'done');
  if (!list) return;
  const pos = t.place('tk_cards', 'list', list.id, undefined);
  if (pos.length > POS_REBALANCE) o.crowded.add(list.id);
  const all = { desc: true, dates: true, who: true, labels: true, checks: true, cover: true };
  const id = t.copyCardInto(c, { board: c.board, list: list.id, pos, uid: c.by, title: c.title, with: all });
  // a day that does not exist could be stored before the messages were checked for one
  const start = dueAt(c.start) === null ? '' : laterDay(c.start, daysBetween(c.due, due));
  t.sql.exec('UPDATE tk_cards SET due = ?, start = ? WHERE id = ?', due, start, id);
  // the finished one has had its turn: opening and finishing it again makes no second copy
  t.sql.exec("UPDATE tk_cards SET rep = '' WHERE id = ?", c.id);
  t.log(o.board, id, o.actor, 'card.again', { from: c.id, due, dom });
  o.cards.add(id);
  o.lists = true;
  o.wake = true;
  entered(t, o, t.cardRow(id)!, '', list);
}

export function setDue(t: TaskBoards, o: Batch, id: number, due: string, time?: string) {
  const c = t.cardRow(id);
  if (!c || (c.due === due && (time === undefined || c.due_time === time))) return;
  t.sql.exec('UPDATE tk_cards SET due = ?, due_time = ? WHERE id = ?', due, due ? (time ?? c.due_time) : '', c.id);
  t.touch(c.id);
  t.log(o.board, c.id, o.actor, 'card.due', { due });
  t.tellWatchers(c, o.actor, o.quiet, 'due');
  o.cards.add(c.id);
  o.wake = true;
}

/** Put a person on a card or take them off. They must be on the board (the caller's check). */
export function setPerson(t: TaskBoards, o: Batch, id: number, uid: string, on: boolean) {
  const c = t.cardRow(id);
  if (!c) return;
  const before = people(t, id);
  if (before.includes(uid) === on) return;
  if (on) t.sql.exec('INSERT OR IGNORE INTO tk_card_members(card, uid) VALUES (?, ?)', id, uid);
  else t.sql.exec('DELETE FROM tk_card_members WHERE card = ? AND uid = ?', id, uid);
  t.touch(id);
  t.log(o.board, id, o.actor, 'card.who', { who: people(t, id) });
  o.cards.add(id);
  if (c.due) o.wake = true;
  if (!on) return;
  if (!o.quiet.has(uid)) t.notice(uid, 'assign', c, o.actor);
  o.events.push({ on: 'who', card: id });
}

/** Put a label of the board on a card or take it off. */
export function setLabel(t: TaskBoards, o: Batch, id: number, label: number, on: boolean) {
  const had = t.sql.exec('SELECT 1 FROM tk_card_labels WHERE card = ? AND label = ?', id, label).toArray().length > 0;
  if (had === on) return;
  if (on) t.sql.exec('INSERT OR IGNORE INTO tk_card_labels(card, label) VALUES (?, ?)', id, label);
  else t.sql.exec('DELETE FROM tk_card_labels WHERE card = ? AND label = ?', id, label);
  t.touch(id);
  o.cards.add(id);
  if (on) o.events.push({ on: 'label', card: id, label });
}

/** A comment by the actor. False when the card holds as many as it may. */
export function addComment(t: TaskBoards, o: Batch, id: number, text: string, att: string[] = []): boolean {
  const c = t.cardRow(id);
  if (!c || t.count('SELECT COUNT(*) AS n FROM tk_comments WHERE card = ?', id) >= TK_MAX_COMMENTS) return false;
  t.sql.exec(
    'INSERT INTO tk_comments(card, uid, text, att, at) VALUES (?, ?, ?, ?, ?)',
    id,
    o.actor,
    text,
    JSON.stringify(att),
    t.h.now(),
  );
  for (const a of att) t.sql.exec('UPDATE tk_files SET card = ? WHERE id = ?', id, a);
  t.touch(id);
  t.log(o.board, id, o.actor, 'comment.add');
  const told = new Set(o.quiet);
  for (const u of t.mentions(text)) {
    if (!told.has(u)) t.notice(u, 'mention', c, o.actor);
    told.add(u);
  }
  t.tellWatchers(c, o.actor, told, 'comment');
  o.cards.add(id);
  return true;
}

/** A checklist with its items at the end of the card's checklists. False when there is no room for one more. */
export function addChecklist(t: TaskBoards, o: Batch, id: number, title: string, items: string[] = []): boolean {
  if (t.count('SELECT COUNT(*) AS n FROM tk_checks WHERE card = ?', id) >= TK_MAX_CHECKS) return false;
  const pos = t.place('tk_checks', 'card', id, undefined);
  const chk = t.sql
    .exec<{ id: number }>('INSERT INTO tk_checks(card, title, pos) VALUES (?, ?, ?) RETURNING id', id, title, pos)
    .one().id;
  const lines = items.slice(0, TK_MAX_ITEMS);
  for (const [i, key] of spread(lines.length).entries())
    t.sql.exec('INSERT INTO tk_items(chk, card, text, pos) VALUES (?, ?, ?, ?)', chk, id, lines[i]!, key);
  t.touch(id);
  t.log(o.board, id, o.actor, 'check.add');
  o.cards.add(id);
  return true;
}

export function archiveCard(t: TaskBoards, o: Batch, id: number, quietly = false) {
  const c = t.cardRow(id);
  if (!c || c.arch) return;
  const now = t.h.now();
  t.sql.exec('UPDATE tk_cards SET arch = ? WHERE id = ?', now, id);
  o.gone.add(id);
  o.cards.delete(id);
  if (c.mirror) {
    // a place that was given up: kept for a day so that it can be taken back, and in no archive
    t.sql.exec('DELETE FROM tk_cards WHERE mirror IS NOT NULL AND arch < ?', now - 86_400_000);
    return;
  }
  if (!quietly) t.log(o.board, id, o.actor, 'card.archive');
  if (!c.tpl) o.lists = true;
  if (c.sprint) o.sprints.add(c.sprint);
  o.wake = true;
}

/** Every card of a list (not its templates) to the end of another one, in order, or to the archive. */
export function clearList(t: TaskBoards, o: Batch, list: ListRow, to: ListRow | null) {
  const cards = t.sql
    .exec<CardRow>('SELECT * FROM tk_cards WHERE list = ? AND arch IS NULL AND tpl = 0 ORDER BY pos, id', list.id)
    .toArray();
  if (!cards.length) return;
  const ids = cards.map((c) => c.id);
  const own = cards.filter((c) => !c.mirror).map((c) => c.id);
  if (!to) {
    for (const id of ids) archiveCard(t, o, id, true);
    t.logCards(o.board, own, o.actor, 'card.archive');
    return;
  }
  // keys under the last card of the target: every new key starts with that card's own key
  const last =
    t.sql
      .exec<{ pos: string }>(
        'SELECT pos FROM tk_cards WHERE list = ? AND arch IS NULL ORDER BY pos DESC LIMIT 1',
        to.id,
      )
      .toArray()[0]?.pos ?? '';
  const now = t.h.now();
  for (const [i, key] of spread(ids.length).entries())
    t.sql.exec('UPDATE tk_cards SET list = ?, pos = ?, active = ? WHERE id = ?', to.id, last + key, now, ids[i]!);
  t.logCards(o.board, own, o.actor, 'card.move', { from: list.id, to: to.id });
  if (last.length + 3 > POS_REBALANCE) o.crowded.add(to.id);
  for (const c of cards) {
    o.cards.add(c.id);
    if (!c.mirror) moved(t, o, c, to, true);
  }
}
