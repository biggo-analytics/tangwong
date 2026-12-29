import type { TkStage } from '@tangwong/protocol';
import { TK_MAX_LABELS } from '@tangwong/protocol';
import type { MeetOp } from '@tangwong/protocol/meet-plan';
import { stageOf } from '@tangwong/protocol/task-logic';
import {
  addCard,
  addComment,
  archiveCard,
  type Batch,
  moveCard,
  setDone,
  setDue,
  setLabel,
  setPerson,
} from './task-ops';
import type { ListRow, TaskBoards } from './tasks';

/*
 * Putting one line of a meeting's plan on the board, and taking it back (ADR 0051). Both run inside `TaskBoards.act`
 * as the assistant, after the caller checked the person and the board. What changed is kept with the line, so undo
 * puts back exactly that, and leaves alone what somebody changed since.
 */

/** What a line did, to take it back. */
export interface Undo {
  card: number;
  /** The card was made by it: the last line of its history then. */
  made?: number;
  list?: [from: number, to: number];
  /** Whether it was finished before. */
  done?: boolean;
  due?: [from: string, time: string, to: string];
  added?: string[];
  removed?: string[];
  label?: number;
  /** A "stuck" label it took off. */
  freed?: number;
  comment?: number;
  arch?: true;
}

export interface Line {
  op: MeetOp;
  card: number;
  title: string;
  text: string;
  who: string[];
  /** Who hands the card over. */
  drop: string[];
  due?: string;
  stage?: TkStage;
  /** The last lines of a new card or a comment: which meeting, who and when. */
  source: string;
  /** Whose words or name it carries, for "forget me". */
  names: string[];
}

const STUCK = 'ติดปัญหา';

/** The column for a purpose, or the nearest one there is. */
export function listFor(lists: ListRow[], stage: TkStage): ListRow | undefined {
  const at = (s: TkStage) => lists.find((l) => stageOf(l) === s);
  if (stage === 'done') return at('done');
  if (stage === 'backlog') return at('backlog');
  if (stage === 'review') return at('review') ?? at('doing');
  if (stage === 'doing') return at('doing');
  return (
    at('todo') ??
    lists.find((l) => stageOf(l) === '') ??
    at('backlog') ??
    lists.find((l) => stageOf(l) !== 'done') ??
    lists[0]
  );
}

/** A board without a single column gets one, so that the work has somewhere to be. */
function firstList(t: TaskBoards, board: number): ListRow | undefined {
  const row = t.list(t.addList(board, 'ต้องทำ', 'V', { stage: 'todo' }));
  if (row) t.tell(board, { v: 1, t: 'tk.list', list: t.listRow(row) });
  return row;
}

const onCard = (t: TaskBoards, card: number) =>
  t.sql
    .exec<{ uid: string }>('SELECT uid FROM tk_card_members WHERE card = ?', card)
    .toArray()
    .map((r) => r.uid);
const lastLog = (t: TaskBoards, card: number) =>
  t.count('SELECT COALESCE(MAX(id), 0) AS n FROM tk_log WHERE card = ?', card);

function stuckLabel(t: TaskBoards, board: number, make: boolean): number | null {
  const had = t.sql
    .exec<{ id: number }>(
      "SELECT id FROM tk_labels WHERE board = ? AND (name = ? OR lower(name) = 'blocked') LIMIT 1",
      board,
      STUCK,
    )
    .toArray()[0];
  if (had || !make) return had?.id ?? null;
  if (t.count('SELECT COUNT(*) AS n FROM tk_labels WHERE board = ?', board) >= TK_MAX_LABELS) return null;
  const id = t.addLabel(board, STUCK, '#e9a23b');
  t.sendLabel(id);
  return id;
}

/** The comment that says what was heard. Its words can go again when somebody asks to be forgotten. */
function comment(t: TaskBoards, o: Batch, card: number, line: Line): number | undefined {
  if (!line.text) return;
  if (!addComment(t, o, card, `${line.text}\n${line.source}`)) return;
  const id = t.count('SELECT COALESCE(MAX(id), 0) AS n FROM tk_comments WHERE card = ?', card);
  for (const u of new Set(line.names)) t.sql.exec('INSERT OR IGNORE INTO meet_said(comment, uid) VALUES (?, ?)', id, u);
  return id;
}

/** Make the change. Null when the card has gone or there is nowhere to put a new one. */
export function putLine(t: TaskBoards, o: Batch, line: Line): Undo | null {
  const lists = t.lists(o.board);
  if (line.op === 'new') {
    const list = listFor(lists, line.stage || 'todo') ?? listFor(lists, 'todo') ?? firstList(t, o.board);
    if (!list) return null;
    const told = line.text && line.text !== line.title ? line.text : '';
    const card = addCard(t, o, list, {
      title: line.title,
      desc: [told, line.source].filter(Boolean).join('\n'),
      who: line.who,
      ...(line.due ? { due: line.due } : {}),
    });
    if (line.stage === 'done') setDone(t, o, card, true);
    if (told)
      for (const u of new Set(line.names))
        t.sql.exec('INSERT OR IGNORE INTO tk_meet_names(card, uid, line) VALUES (?, ?, ?)', card, u, told);
    return { card, made: lastLog(t, card) };
  }
  const c = t.cardRow(line.card);
  if (!c || c.arch || c.board !== o.board) return null;
  const undo: Undo = { card: c.id };
  const move = (stage: TkStage) => {
    const to = listFor(lists, stage);
    if (!to || to.id === c.list) return;
    undo.list = [c.list, to.id];
    undo.done = !!c.done;
    moveCard(t, o, c.id, to);
  };
  const finish = (on: boolean) => {
    if (!!c.done !== on) undo.done = !!c.done;
    setDone(t, o, c.id, on);
  };
  if (line.op === 'done') {
    move('done');
    finish(true);
    const label = stuckLabel(t, o.board, false);
    if (
      label &&
      t.sql.exec('SELECT 1 FROM tk_card_labels WHERE card = ? AND label = ?', c.id, label).toArray().length
    ) {
      setLabel(t, o, c.id, label, false);
      undo.freed = label;
    }
  } else if (line.op === 'reopen') {
    move(line.stage || 'doing');
    finish(false);
  } else if (line.op === 'blocked') {
    const label = stuckLabel(t, o.board, true);
    if (
      label &&
      !t.sql.exec('SELECT 1 FROM tk_card_labels WHERE card = ? AND label = ?', c.id, label).toArray().length
    ) {
      setLabel(t, o, c.id, label, true);
      undo.label = label;
    }
  } else if (line.stage) move(line.stage);
  if (line.op === 'help' || line.op === 'assign') {
    const had = onCard(t, c.id);
    undo.added = line.who.filter((u) => !had.includes(u));
    undo.removed = line.op === 'assign' ? line.drop.filter((u) => had.includes(u) && !line.who.includes(u)) : [];
    for (const u of undo.removed) setPerson(t, o, c.id, u, false);
    for (const u of undo.added) setPerson(t, o, c.id, u, true);
  }
  if (line.due && line.due !== c.due) {
    undo.due = [c.due, c.due_time, line.due];
    setDue(t, o, c.id, line.due);
  }
  const said = comment(t, o, c.id, line);
  if (said) undo.comment = said;
  if (line.op === 'cancel') {
    archiveCard(t, o, c.id);
    undo.arch = true;
  }
  return undo;
}

/** Take a change back. True when part of it stays because somebody changed that part since. */
export function takeBack(t: TaskBoards, o: Batch, undo: Undo): boolean {
  const c = t.cardRow(undo.card);
  // the card was moved to another board or deleted for good: nothing here is ours any more
  if (!c || c.board !== o.board) return true;
  let kept = false;
  if (undo.made !== undefined) {
    const others = t.count(
      "SELECT COUNT(*) AS n FROM tk_log WHERE card = ? AND id > ? AND uid NOT LIKE 'sys:%'",
      c.id,
      undo.made,
    );
    if (others) return true;
    archiveCard(t, o, c.id);
    return false;
  }
  if (undo.arch) {
    if (!c.arch) return true;
    t.sql.exec('UPDATE tk_cards SET arch = NULL WHERE id = ?', c.id);
    t.log(o.board, c.id, o.actor, 'card.restore');
    o.gone.delete(c.id);
    o.cards.add(c.id);
    o.lists = true;
    o.wake = true;
  } else if (c.arch) return true;
  if (undo.comment) {
    t.sql.exec('DELETE FROM tk_reacts WHERE comment = ?', undo.comment);
    t.sql.exec('DELETE FROM tk_comments WHERE id = ? AND uid = ?', undo.comment, o.actor);
    t.sql.exec('DELETE FROM meet_said WHERE comment = ?', undo.comment);
    o.cards.add(c.id);
  }
  if (undo.due) {
    if (c.due === undo.due[2]) setDue(t, o, c.id, undo.due[0], undo.due[1]);
    else kept = true;
  }
  const had = onCard(t, c.id);
  for (const u of undo.added ?? []) if (had.includes(u)) setPerson(t, o, c.id, u, false);
  for (const u of undo.removed ?? []) if (!had.includes(u) && t.role(o.board, u)) setPerson(t, o, c.id, u, true);
  if (undo.label) setLabel(t, o, c.id, undo.label, false);
  if (undo.freed && t.hasLabel(o.board, undo.freed)) setLabel(t, o, c.id, undo.freed, true);
  if (undo.list) {
    const back = t.list(undo.list[0]);
    if (c.list === undo.list[1] && back && !back.arch && back.board === o.board) moveCard(t, o, c.id, back);
    else kept = true;
  }
  if (undo.done !== undefined && !kept) setDone(t, o, c.id, undo.done);
  return kept;
}
