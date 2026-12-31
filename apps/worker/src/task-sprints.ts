import { TK_MAX_SPRINTS, TK_SPRINT_DAYS, type TkSprint } from '@tangwong/protocol';
import { dayOf, daysBetween, laterDay, plusDays, sprintStat } from '@tangwong/protocol/task-logic';
import { archiveCard, moveCard } from './task-ops';
import { type CardRow, parse, type SprintRow, type TaskBoards, type TaskMsg } from './tasks';

/*
 * Sprints (ADR 0050): one runs at a time on a board, the next ones wait planned. A card is in one sprint or none; the
 * backlog column takes it out and a working column puts it in (`entered` in task-ops.ts). When a sprint is finished
 * its numbers are kept with it, so they stay true after its cards move on.
 */

/** Two weeks, first and last day counted. */
const SPRINT_DAYS = 13;

const face = (t: TaskBoards, r: SprintRow): TkSprint => ({
  id: r.id,
  board: r.board,
  name: r.name,
  goal: r.goal,
  start: r.start,
  end: r.fin,
  state: r.state,
  ...(r.ended ? { ended: r.ended } : {}),
  ...(r.stat ? { stat: parse(r.stat, { cards: 0, done: 0, pts: 0, donePts: 0, days: [] }) } : {}),
  ...(r.state === 'on' ? past(t, r.id) : {}),
});

/** Finished cards of the running sprint that were archived already: the page does not have them, and they count. */
function past(t: TaskBoards, id: number): Pick<TkSprint, 'past'> {
  const rows = t.sql
    .exec<{ pts: number | null; done_at: number | null }>(
      'SELECT pts, done_at FROM tk_cards WHERE sprint = ? AND done = 1 AND arch IS NOT NULL',
      id,
    )
    .toArray();
  return rows.length ? { past: rows.map((r) => [r.pts ?? 0, r.done_at ?? 0]) } : {};
}

export const sprintsOf = (t: TaskBoards, board: number): TkSprint[] =>
  t.sql
    .exec<SprintRow>('SELECT * FROM tk_sprints WHERE board = ? ORDER BY id', board)
    .toArray()
    .map((r) => face(t, r));

export function sendSprint(t: TaskBoards, id: number) {
  const r = t.sprintRow(id);
  if (r) t.tell(r.board, { v: 1, t: 'tk.sprint', sprint: face(t, r) });
}

/** Whether a sprint can have these days (either may be ''): in order, and few enough to draw one by one. */
export const sprintFits = (start: string, end: string) =>
  !start || !end || (end >= start && daysBetween(start, end) < TK_SPRINT_DAYS);

/** A planned sprint after the last one, two weeks long unless the dates say otherwise. */
export function addSprint(
  t: TaskBoards,
  board: number,
  over: {
    name?: string | undefined;
    goal?: string | undefined;
    start?: string | undefined;
    end?: string | undefined;
  } = {},
): number {
  const rows = t.sql
    .exec<{ name: string; fin: string }>('SELECT name, fin FROM tk_sprints WHERE board = ?', board)
    .toArray();
  // the number after the highest one used, so a deleted sprint's number is not used twice in a row
  const n = Math.max(rows.length, ...rows.map((r) => Number(/^Sprint (\d{1,4})\b/.exec(r.name)?.[1] ?? 0))) + 1;
  const today = dayOf(t.h.now());
  const last =
    rows
      .map((r) => r.fin)
      .sort()
      .at(-1) ?? '';
  const start = over.start ?? (last >= today ? laterDay(last, 1) : today);
  const asked = over.end ?? (start ? laterDay(start, SPRINT_DAYS) : '');
  // an end without a start is checked here: the start is only known now
  const end = sprintFits(start, asked) ? asked : '';
  return t.sql
    .exec<{ id: number }>(
      'INSERT INTO tk_sprints(board, name, goal, start, fin, at) VALUES (?, ?, ?, ?, ?, ?) RETURNING id',
      board,
      over.name ?? `Sprint ${n}`,
      over.goal ?? '',
      start,
      end,
      t.h.now(),
    )
    .one().id;
}

/** The next sprint of a board that is planned, made when there is none. */
export function ensureSprint(t: TaskBoards, board: number): number {
  const next = t.sql
    .exec<{ id: number }>(
      "SELECT id FROM tk_sprints WHERE board = ? AND state = 'plan' ORDER BY start = '', start, id LIMIT 1",
      board,
    )
    .toArray()[0];
  return next?.id ?? addSprint(t, board);
}

const running = (t: TaskBoards, board: number) =>
  t.count("SELECT COUNT(*) AS n FROM tk_sprints WHERE board = ? AND state = 'on'", board) > 0;

export function sprintMsg(
  t: TaskBoards,
  ws: WebSocket,
  uid: string,
  m: Extract<TaskMsg, { t: `tk.sprint.${string}` }>,
) {
  if (m.t === 'tk.sprint.add') {
    const b = t.need(ws, uid, m.board);
    if (!b) return;
    if (!sprintFits(m.start ?? '', m.end ?? '')) return t.err(ws, 'tk_bad_target');
    if (t.count('SELECT COUNT(*) AS n FROM tk_sprints WHERE board = ?', b.id) >= TK_MAX_SPRINTS)
      return t.err(ws, 'tk_limit');
    const id = t.h.tx(() => {
      const id = addSprint(t, b.id, m);
      if (!b.agile) t.sql.exec('UPDATE tk_boards SET agile = 1 WHERE id = ?', b.id);
      t.log(b.id, null, uid, 'sprint.add', { sprint: id });
      return id;
    });
    if (b.agile) return sendSprint(t, id);
    t.refreshLists();
    return t.resend(b.id);
  }
  const row = t.sprintRow(m.id);
  if (!row) return t.err(ws, 'tk_not_found');
  const b = t.need(ws, uid, row.board);
  if (!b) return;
  switch (m.t) {
    case 'tk.sprint.edit': {
      const start = m.start ?? row.start;
      const end = m.end ?? row.fin;
      const moved = start !== row.start || end !== row.fin;
      if (moved && (row.state === 'done' || !sprintFits(start, end))) return t.err(ws, 'tk_bad_target');
      t.sql.exec(
        'UPDATE tk_sprints SET name = ?, goal = ?, start = ?, fin = ? WHERE id = ?',
        m.name ?? row.name,
        m.goal ?? row.goal,
        start,
        end,
        row.id,
      );
      return sendSprint(t, row.id);
    }
    case 'tk.sprint.start': {
      if (row.state !== 'plan' || running(t, b.id)) return t.err(ws, 'tk_bad_target');
      const today = dayOf(t.h.now());
      const length = row.start && row.fin ? Math.min(daysBetween(row.start, row.fin), TK_SPRINT_DAYS - 1) : SPRINT_DAYS;
      // started before its planned day, or without one: it runs from today, as long as it was going to
      const start = row.start && row.start <= today ? row.start : today;
      const end = start === row.start && row.fin >= today ? row.fin : plusDays(today, length);
      const lists = t.lists(b.id);
      const first = lists.find((l) => l.stage === 'todo') ?? lists.find((l) => !['backlog', 'done'].includes(l.stage));
      t.act(b.id, uid, (o) => {
        t.sql.exec(
          "UPDATE tk_sprints SET state = 'on', start = ?, fin = ?, began = ? WHERE id = ?",
          start,
          end,
          t.h.now(),
          row.id,
        );
        if (!b.agile) t.sql.exec('UPDATE tk_boards SET agile = 1 WHERE id = ?', b.id);
        t.log(b.id, null, uid, 'sprint.start', { sprint: row.id });
        for (const id of new Set(m.cards ?? [])) {
          const c = t.cardRow(id);
          if (c?.board !== b.id || c.arch || c.tpl || c.mirror) continue;
          t.sql.exec('UPDATE tk_cards SET sprint = ? WHERE id = ?', row.id, c.id);
          o.cards.add(c.id);
          if (first && t.list(c.list)?.stage === 'backlog') moveCard(t, o, c.id, first);
        }
        o.sprints.add(row.id);
      });
      if (!b.agile) t.resend(b.id);
      return;
    }
    case 'tk.sprint.end': {
      if (row.state !== 'on') return t.err(ws, 'tk_bad_target');
      const now = t.h.now();
      // finished cards count wherever they are; an open one that was put away, alone or with its column, is out of it
      const cards = t.sql
        .exec<CardRow>(
          `SELECT * FROM tk_cards WHERE sprint = ? AND tpl = 0 AND (done = 1
             OR (arch IS NULL AND list NOT IN (SELECT id FROM tk_lists WHERE arch IS NOT NULL)))`,
          row.id,
        )
        .toArray();
      const stat = sprintStat(
        cards.map((c) => ({ pts: c.pts ?? 0, doneAt: c.done ? (c.done_at ?? now) : null })),
        row.start,
        dayOf(now),
      );
      const backlog = t.lists(b.id).find((l) => l.stage === 'backlog');
      t.act(b.id, uid, (o) => {
        t.sql.exec(
          "UPDATE tk_sprints SET state = 'done', ended = ?, stat = ? WHERE id = ?",
          now,
          JSON.stringify(stat),
          row.id,
        );
        t.log(b.id, null, uid, 'sprint.end', { sprint: row.id, done: stat.done, cards: stat.cards });
        const next = m.rest === 'next' ? ensureSprint(t, b.id) : null;
        for (const c of cards) {
          if (c.done) {
            if (m.archive) archiveCard(t, o, c.id);
            continue;
          }
          t.sql.exec('UPDATE tk_cards SET sprint = ? WHERE id = ?', next, c.id);
          o.cards.add(c.id);
          if (next === null && backlog && c.list !== backlog.id) moveCard(t, o, c.id, backlog);
        }
        // templates, and open cards that were put away
        const out = t.sql
          .exec<{ id: number; arch: number | null }>(
            'UPDATE tk_cards SET sprint = NULL WHERE sprint = ? AND done = 0 RETURNING id, arch',
            row.id,
          )
          .toArray();
        for (const c of out) if (c.arch === null) o.cards.add(c.id);
        o.sprints.add(row.id);
        if (next !== null) o.sprints.add(next);
      });
      return;
    }
    case 'tk.sprint.del': {
      if (row.state === 'on') return t.err(ws, 'tk_bad_target');
      // the numbers of a finished sprint go with it: an admin's decision
      if (row.state === 'done' && t.role(b.id, uid) !== 'admin') return t.err(ws, 'tk_not_allowed');
      t.h.tx(() => {
        t.sql.exec('UPDATE tk_cards SET sprint = NULL WHERE sprint = ?', row.id);
        t.sql.exec('DELETE FROM tk_sprints WHERE id = ?', row.id);
        t.log(b.id, null, uid, 'sprint.del', { name: row.name });
      });
      return t.tell(b.id, { v: 1, t: 'tk.sprint.gone', board: b.id, id: row.id });
    }
  }
}
