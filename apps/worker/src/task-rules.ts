import { TK_MAX_RULES, TK_RULE_UID, type TkAct, type TkRule, type TkTrigger } from '@tangwong/protocol';
import { dayOf, dueAt, plusDays } from '@tangwong/protocol/task-logic';
import {
  addCard,
  addChecklist,
  addComment,
  archiveCard,
  type Batch,
  clearList,
  join,
  moveCard,
  newBatch,
  roomFor,
  setDone,
  setDue,
  setLabel,
  setPerson,
  type TaskEvent,
} from './task-ops';
import { type ListRow, parse, type TaskBoards, type TaskMsg } from './tasks';

/*
 * Rules and buttons of a board (ADR 0050). A rule waits for something to happen to a card or for a time; a button is
 * pressed. What a rule does goes in the history as `sys:rule`, never sets off another rule, and stops quietly at
 * whatever is not there any more (a deleted column, a person who left).
 */

type RuleRow = {
  id: number;
  board: number;
  name: string;
  trig: string;
  acts: string;
  off: number;
  at: number;
  next: number | null;
};

/**
 * What rules may do after one change, in actions. A full board moved at once with four actions for every card fits (under
 * a second); without an end a column moved past forty rules would stop the house. Cards beyond it are counted (`left`).
 */
export const MAX_ACTS = 8000;
const REST_MS = 30_000;
/** What an action costs: a whole column is as much work as its cards. */
const weight = (t: TaskBoards, a: TkAct): number =>
  a.do === 'sort' || a.do === 'clear'
    ? 1 +
      Math.ceil(
        t.count('SELECT COUNT(*) AS n FROM tk_cards WHERE list = ? AND arch IS NULL', a.list) /
          (a.do === 'sort' ? 10 : 1),
      )
    : 1;
const cost = (t: TaskBoards, r: TkRule) => r.acts.reduce((n, a) => n + weight(t, a), 0);
/** Actions that need no card: the only ones a board button or a clock may do. */
const ON_BOARD: TkAct['do'][] = ['add', 'sort', 'clear'];

const face = (r: RuleRow): TkRule => ({
  id: r.id,
  board: r.board,
  name: r.name,
  trig: parse<TkTrigger>(r.trig, { on: 'button' }),
  acts: parse<TkAct[]>(r.acts, []),
  ...(r.off ? { off: true } : {}),
});

export const rulesOf = (t: TaskBoards, board: number): TkRule[] =>
  t.sql.exec<RuleRow>('SELECT * FROM tk_rules WHERE board = ? ORDER BY id', board).toArray().map(face);

/** The next time a clock rule runs, Bangkok time: on these weekdays, on a day of the month, or every day. */
export function nextTime(trig: TkTrigger, now: number): number | null {
  if (trig.on !== 'time') return null;
  for (let d = 0, day = dayOf(now); d < 63; d++, day = plusDays(day, 1)) {
    const at = dueAt(day, trig.time)!;
    if (at <= now) continue;
    const date = new Date(`${day}T00:00:00Z`);
    if (trig.wd && !trig.wd.includes(date.getUTCDay())) continue;
    if (trig.md) {
      // the 31st is the last day of a shorter month
      const last = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
      if (date.getUTCDate() !== Math.min(trig.md, last)) continue;
    }
    return at;
  }
  return null;
}

/** What a rule names is there, on this board, and it does only what its trigger allows. */
function valid(t: TaskBoards, board: number, trig: TkTrigger, acts: TkAct[]): boolean {
  const list = (id: number | undefined) => {
    const l = id === undefined ? undefined : t.list(id);
    return id === undefined || (l?.board === board && !l.arch);
  };
  if (!list('list' in trig ? trig.list : undefined)) return false;
  if (trig.on === 'label' && !t.hasLabel(board, trig.label)) return false;
  const cardless = trig.on === 'board' || trig.on === 'time';
  return acts.every((a) => {
    if (cardless && !ON_BOARD.includes(a.do)) return false;
    if ('list' in a && !list(a.list)) return false;
    if (a.do === 'clear') return list(a.to) && a.to !== a.list;
    if (a.do === 'label') return t.hasLabel(board, a.label);
    if (a.do === 'who') return a.uid === 'me' || t.role(board, a.uid) !== null;
    return true;
  });
}

type NewRule = Omit<TkRule, 'id'> & { by: string };
const store = (t: TaskBoards, r: NewRule) =>
  t.sql
    .exec<{ id: number }>(
      'INSERT INTO tk_rules(board, name, trig, acts, off, by, at, next) VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING id',
      r.board,
      r.name,
      JSON.stringify(r.trig),
      JSON.stringify(r.acts),
      r.off ? 1 : 0,
      r.by,
      t.h.now(),
      nextTime(r.trig, t.h.now()),
    )
    .one().id;
export const addRule = store;

export function ruleMsg(t: TaskBoards, ws: WebSocket, uid: string, m: Extract<TaskMsg, { t: `tk.rule.${string}` }>) {
  const send = (id: number) => {
    const r = t.sql.exec<RuleRow>('SELECT * FROM tk_rules WHERE id = ?', id).toArray()[0];
    if (r) t.tell(r.board, { v: 1, t: 'tk.rule', rule: face(r) });
  };
  if (m.t === 'tk.rule.add') {
    // what a board does by itself is an admin's to say, like its fields
    const b = t.need(ws, uid, m.board, true);
    if (!b) return;
    if (t.count('SELECT COUNT(*) AS n FROM tk_rules WHERE board = ?', b.id) >= TK_MAX_RULES)
      return t.err(ws, 'tk_limit');
    if (!valid(t, b.id, m.trig, m.acts)) return t.err(ws, 'tk_bad_target');
    const id = t.h.tx(() => {
      t.log(b.id, null, uid, 'rule.add', { name: m.name });
      return store(t, { board: b.id, name: m.name, trig: m.trig, acts: m.acts, by: uid });
    });
    send(id);
    return t.h.wake();
  }
  const r = t.sql.exec<RuleRow>('SELECT * FROM tk_rules WHERE id = ?', m.id).toArray()[0];
  if (!r) return t.err(ws, 'tk_not_found');
  const b = t.need(ws, uid, r.board, m.t !== 'tk.rule.run');
  if (!b) return;
  const rule = face(r);
  if (m.t === 'tk.rule.run') {
    const c = m.card === undefined ? undefined : t.cardRow(m.card);
    const card = rule.trig.on === 'button';
    if (rule.off || (!card && rule.trig.on !== 'board') || (card && (c?.board !== b.id || c.arch || c.mirror)))
      return t.err(ws, 'tk_bad_target');
    t.act(b.id, uid, (o) => apply(t, o, rule, card ? c!.id : null, uid));
    return;
  }
  if (m.t === 'tk.rule.del') {
    t.sql.exec('DELETE FROM tk_rules WHERE id = ?', r.id);
    t.log(b.id, null, uid, 'rule.del', { name: r.name });
    t.tell(b.id, { v: 1, t: 'tk.rule.gone', board: b.id, id: r.id });
    return t.h.wake();
  }
  const trig = m.trig ?? rule.trig;
  const acts = m.acts ?? rule.acts;
  if ((m.trig || m.acts) && !valid(t, b.id, trig, acts)) return t.err(ws, 'tk_bad_target');
  const off = m.off ?? !!r.off;
  // changed or switched on again: what was due before now is not made up for
  const anew = !!m.trig || (r.off === 1 && !off);
  t.sql.exec(
    'UPDATE tk_rules SET name = ?, trig = ?, acts = ?, off = ?, at = ?, next = ? WHERE id = ?',
    m.name ?? r.name,
    JSON.stringify(trig),
    JSON.stringify(acts),
    off ? 1 : 0,
    anew ? t.h.now() : r.at,
    anew ? nextTime(trig, t.h.now()) : r.next,
    r.id,
  );
  send(r.id);
  t.h.wake();
}

/** Do what a rule says. `starter` is the person whose click or change set it off (or nobody, for a clock). */
function apply(t: TaskBoards, o: Batch, rule: TkRule, card: number | null, starter: string) {
  // in the rule's own name, untold to the one who started it; its events go nowhere, so rules never chain
  const r: Batch = { ...o, actor: TK_RULE_UID, quiet: new Set([TK_RULE_UID, starter]), events: [] };
  const live = (id: number): ListRow | undefined => {
    const l = t.list(id);
    return l && l.board === o.board && !l.arch ? l : undefined;
  };
  if (card !== null) t.log(o.board, card, starter, 'rule.run', { name: rule.name });
  for (const a of rule.acts) {
    const list = 'list' in a ? live(a.list) : undefined;
    if ('list' in a && !list) continue;
    if (a.do === 'add') {
      if (roomFor(t, o.board)) addCard(t, r, list!, { title: a.title });
    } else if (a.do === 'sort') for (const id of t.sortList(list!.id, a.by, starter)) r.cards.add(id);
    else if (a.do === 'clear') {
      const to = a.to === undefined ? null : live(a.to);
      if (to !== undefined) clearList(t, r, list!, to);
    } else {
      const c = card === null ? undefined : t.cardRow(card);
      if (!c || c.arch) break;
      if (a.do === 'move') moveCard(t, r, c.id, list!, a.top ? null : undefined);
      else if (a.do === 'done') setDone(t, r, c.id, a.on);
      else if (a.do === 'label') {
        if (t.hasLabel(o.board, a.label)) setLabel(t, r, c.id, a.label, a.on);
      } else if (a.do === 'who') {
        const who = a.uid === 'me' ? starter : a.uid;
        if (t.role(o.board, who) !== null) setPerson(t, r, c.id, who, a.on);
      } else if (a.do === 'due') setDue(t, r, c.id, a.days === null ? '' : plusDays(dayOf(t.h.now()), a.days));
      else if (a.do === 'check') addChecklist(t, r, c.id, a.title, a.items);
      else if (a.do === 'comment') addComment(t, r, c.id, a.text);
      else if (a.do === 'archive') archiveCard(t, r, c.id);
    }
  }
  o.lists ||= r.lists;
  o.wake ||= r.wake;
}

const matches = (trig: TkTrigger, e: TaskEvent): boolean => {
  if (trig.on !== e.on) return false;
  if ((trig.on === 'add' || trig.on === 'move') && 'list' in e) return trig.list === undefined || trig.list === e.list;
  if (trig.on === 'label' && 'label' in e) return trig.label === e.label;
  return true;
};

/** Run the rules that what just happened sets off, in the same transaction. */
export function runRules(t: TaskBoards, o: Batch) {
  if (!o.events.length) return;
  const rules = rulesOf(t, o.board).filter((r) => !r.off);
  if (!rules.length) return;
  const ran = new Set<string>();
  let acts = 0;
  for (const e of o.events)
    for (const r of rules) {
      const key = `${r.id} ${e.card}`;
      if (!matches(r.trig, e) || ran.has(key)) continue;
      ran.add(key);
      const c = t.cardRow(e.card);
      if (!c || c.tpl) continue;
      acts += cost(t, r);
      if (acts > MAX_ACTS) o.left.add(e.card);
      else {
        o.spent = acts;
        apply(t, o, r, e.card, o.actor);
      }
    }
}

/**
 * The rules of the clock: with `run` do what is due now (once for each card and due date) and return what it did;
 * without it only say when the next one is. A board that is closed waits.
 */
export function timedRules(t: TaskBoards, asked: boolean): { next: number | null; ran: Batch[] } {
  const now = t.h.now();
  // after a run that used up its budget the house has some time for everything else
  const rest = Number(t.sql.exec<{ v: string }>("SELECT v FROM kv WHERE k = 'tk:rest'").toArray()[0]?.v ?? 0);
  const run = asked && now >= rest;
  // together for each board, so that a rule for hundreds of cards tells the screens once
  const ran = new Map<number, Batch>();
  let next: number | null = null;
  const soon = (at: number | null) => {
    if (at !== null && (next === null || at < next)) next = at;
  };
  // One budget for a run, shared between the boards so that one of them cannot keep the others waiting. What does not fit is
  // not marked as done, and a later run goes on with it.
  const share = MAX_ACTS / Math.max(1, t.count('SELECT COUNT(DISTINCT board) AS n FROM tk_rules WHERE off = 0'));
  const spent = new Map<number, number>();
  const fits = (rule: TkRule) => {
    const had = spent.get(rule.board) ?? 0;
    const n = cost(t, rule);
    if (had && had + n > share) {
      t.sql.exec("INSERT OR REPLACE INTO kv(k, v) VALUES ('tk:rest', ?)", String(now + REST_MS));
      return false;
    }
    spent.set(rule.board, had + n);
    return true;
  };
  const go = (rule: TkRule, card: number | null) => {
    const o = newBatch(rule.board, TK_RULE_UID);
    const had = t.pendingNotices.length;
    try {
      t.h.tx(() => apply(t, o, rule, card, TK_RULE_UID));
    } catch {
      // taken back by itself: one rule that cannot run stops neither the others nor the reminders of the house
      t.pendingNotices.length = had;
      console.error(JSON.stringify({ msg: 'task_rule_failed' }));
      return;
    }
    const all = ran.get(rule.board);
    if (all) join(all, o);
    else ran.set(rule.board, o);
  };
  const rows = t.sql
    .exec<RuleRow>(
      `SELECT r.* FROM tk_rules r JOIN tk_boards b ON b.id = r.board AND b.closed IS NULL
       WHERE r.off = 0 AND (r.next IS NOT NULL OR instr(r.trig, '"on":"due"') > 0) ORDER BY r.id`,
    )
    .toArray();
  for (const row of rows) {
    const rule = face(row);
    if (row.next !== null) {
      if (row.next > now || !run) {
        soon(Math.max(row.next, now, rest));
        continue;
      }
      if (!fits(rule)) {
        soon(now + REST_MS);
        continue;
      }
      // late or not it runs once, and then at its next time from now
      const at = nextTime(rule.trig, now);
      t.sql.exec('UPDATE tk_rules SET next = ? WHERE id = ?', at, row.id);
      soon(at);
      go(rule, null);
    } else if (rule.trig.on === 'due') {
      const cards = t.sql
        .exec<{ id: number; due: string; due_time: string }>(
          `SELECT id, due, due_time FROM tk_cards c WHERE board = ? AND due != '' AND done = 0 AND tpl = 0 AND arch IS NULL
           AND list NOT IN (SELECT id FROM tk_lists WHERE arch IS NOT NULL)
           AND NOT EXISTS (SELECT 1 FROM tk_sent WHERE key = ? || c.id || ':' || c.due || c.due_time)`,
          row.board,
          `${TK_RULE_UID}:${row.id}:`,
        )
        .toArray();
      for (const c of cards) {
        const at = (dueAt(c.due, c.due_time) ?? 0) - rule.trig.mins * 60_000;
        if (at > now) soon(at);
        // what was due before the rule was made is not made up for
        if (at > now || at < row.at) continue;
        const key = `${TK_RULE_UID}:${row.id}:${c.id}:${c.due}${c.due_time}`;
        // the first one that waits says when to come back
        if (!run) {
          soon(Math.max(now, rest));
          break;
        }
        if (!fits(rule)) {
          soon(now + REST_MS);
          break;
        }
        t.sql.exec('INSERT INTO tk_sent(key, at) VALUES (?, ?)', key, now);
        go(rule, c.id);
      }
    }
  }
  return { next, ran: [...ran.values()] };
}

/** A board was opened again: its clock rules go on from now, without the times it slept through. */
export function rearm(t: TaskBoards, board: number) {
  const now = t.h.now();
  for (const r of t.sql.exec<RuleRow>('SELECT * FROM tk_rules WHERE board = ?', board).toArray())
    t.sql.exec('UPDATE tk_rules SET at = ?, next = ? WHERE id = ?', now, nextTime(face(r).trig, now), r.id);
}

/** Rules of a copied board, for its own columns and labels. People are not copied, so neither is what names one. */
export function copyRules(
  t: TaskBoards,
  from: number,
  to: number,
  uid: string,
  lists: Map<number, number>,
  labels: Map<number, number>,
) {
  const list = (id: number | undefined) => (id === undefined ? undefined : lists.get(id));
  for (const r of t.sql.exec<RuleRow>('SELECT * FROM tk_rules WHERE board = ? ORDER BY id', from).toArray()) {
    const { trig, acts, name, off } = face(r);
    const as = { ...trig } as TkTrigger;
    if ('list' in as && as.list !== undefined) as.list = list(as.list) ?? 0;
    if (as.on === 'label') as.label = labels.get(as.label) ?? 0;
    const doing = acts.flatMap((a): TkAct[] => {
      if (a.do === 'who' && a.uid !== 'me') return [];
      if (a.do === 'label') return [{ ...a, label: labels.get(a.label) ?? 0 }];
      if (a.do === 'clear') return [{ ...a, list: list(a.list) ?? 0, ...(a.to ? { to: list(a.to) ?? 0 } : {}) }];
      return ['list' in a ? { ...a, list: list(a.list) ?? 0 } : a];
    });
    if (doing.length && valid(t, to, as, doing))
      store(t, { board: to, name, trig: as, acts: doing, by: uid, ...(off ? { off } : {}) });
  }
}

/** A person left the board: rules stop naming them, and one that did nothing else goes. */
export function forgetInRules(t: TaskBoards, board: number, uid: string) {
  const named = t.sql
    .exec<RuleRow>('SELECT * FROM tk_rules WHERE board = ? AND instr(acts, ?) > 0', board, JSON.stringify(uid))
    .toArray();
  for (const r of named) {
    const acts = face(r).acts.filter((a) => a.do !== 'who' || a.uid !== uid);
    if (acts.length) t.sql.exec('UPDATE tk_rules SET acts = ? WHERE id = ?', JSON.stringify(acts), r.id);
    else t.sql.exec('DELETE FROM tk_rules WHERE id = ?', r.id);
  }
}
