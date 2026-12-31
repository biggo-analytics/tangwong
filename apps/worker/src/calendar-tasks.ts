import { type CalEntry, lvDayNumber } from '@tangwong/protocol';

/*
 * What the task boards have to say to the calendar (ADR 0057): due cards, my checklist items, projects and sprints.
 * The rule about who sees a board is the one of the boards themselves (ADR 0038): members, and everybody for a board
 * that the house sees. Closed boards, archived columns and cards, templates and mirrored cards are left out.
 */

/*
 * What an entry is named: a card by its board and itself (as in `?task=`), a checklist item by those and itself, a sprint
 * by its board and itself, and a project by itself.
 */

/** Boards that `?1` sees. */
const SEEN = `SELECT id FROM tk_boards WHERE closed IS NULL AND tpl = 0
  AND (vis = 'house' OR id IN (SELECT board FROM tk_members WHERE uid = ?1))`;
const LIVE = `c.mirror IS NULL AND c.arch IS NULL AND c.tpl = 0
  AND c.list NOT IN (SELECT id FROM tk_lists WHERE arch IS NOT NULL) AND c.board IN (${SEEN})`;
const WHO_MAX = 20;

type Row = Record<string, SqlStorageValue>;
const clock = (time: string) => (time ? { t1: Number(time.slice(0, 2)) * 60 + Number(time.slice(3)), mins: 0 } : {});

/** `mine`: only what this person has to do. */
export function taskEntries(
  sql: SqlStorage,
  uid: string,
  from: string,
  to: string,
  { limit, mine = false }: { limit: number; mine?: boolean },
): CalEntry[] {
  const own = 'EXISTS (SELECT 1 FROM tk_card_members m WHERE m.card = c.id AND m.uid = ?1)';
  const cards = sql
    .exec<
      Row & {
        id: string;
        title: string;
        due: string;
        time: string;
        done: number;
        board: string;
        color: string;
        who: string;
      }
    >(
      `SELECT c.board || '.' || c.id AS id, c.title, c.due, c.due_time AS time, c.done, b.name AS board, b.color,
         (SELECT json_group_array(uid) FROM tk_card_members WHERE card = c.id) AS who
       FROM tk_cards c JOIN tk_boards b ON b.id = c.board
       WHERE c.due BETWEEN ?2 AND ?3 AND ${LIVE} ${mine ? `AND ${own}` : ''} ORDER BY c.due, c.due_time, c.id LIMIT ?4`,
      uid,
      from,
      to,
      limit,
    )
    .toArray()
    .map((c): CalEntry => {
      const who = JSON.parse(c.who) as string[];
      return {
        k: 'card',
        id: c.id,
        title: c.title,
        day: c.due,
        ...clock(c.time),
        ...(c.done && { done: true }),
        ...(who.length && { who: who.slice(0, WHO_MAX) }),
        ...(who.includes(uid) && { mine: true }),
        board: c.board,
        ...(c.color && { color: c.color }),
      };
    });
  const checks = sql
    .exec<Row & { id: string; text: string; due: string; done: number; board: string; color: string }>(
      `SELECT c.board || '.' || c.id || '.' || i.id AS id, i.text, i.due, i.done, b.name AS board, b.color
       FROM tk_items i JOIN tk_cards c ON c.id = i.card JOIN tk_boards b ON b.id = c.board
       WHERE i.who = ?1 AND i.due BETWEEN ?2 AND ?3 AND ${LIVE} ORDER BY i.due, i.id LIMIT ?4`,
      uid,
      from,
      to,
      limit,
    )
    .toArray()
    .map(
      (i): CalEntry => ({
        k: 'check',
        id: i.id,
        title: i.text,
        day: i.due,
        ...(i.done && { done: true }),
        uid,
        mine: true,
        board: i.board,
        ...(i.color && { color: i.color }),
      }),
    );
  if (mine) return [...cards, ...checks];
  const projects = sql
    .exec<Row & { id: number; name: string; due: string; color: string }>(
      `SELECT id, name, due, color FROM tk_projects p
       WHERE closed IS NULL AND due BETWEEN ?2 AND ?3 AND (by = ?1 OR id IN (SELECT project FROM tk_boards WHERE id IN (${SEEN})))
       ORDER BY due, id LIMIT ?4`,
      uid,
      from,
      to,
      limit,
    )
    .toArray()
    .map(
      (p): CalEntry => ({
        k: 'plan',
        id: String(p.id),
        title: `ครบกำหนดโครงการ ${p.name}`,
        day: p.due,
        ...(p.color && { color: p.color }),
      }),
    );
  const sprints = sql
    .exec<
      Row & {
        id: number;
        board: number;
        name: string;
        start: string;
        fin: string;
        state: string;
        title: string;
        color: string;
      }
    >(
      `SELECT s.id, s.board, s.name, s.start, s.fin, s.state, b.name AS title, b.color
       FROM tk_sprints s JOIN tk_boards b ON b.id = s.board
       WHERE s.start <> '' AND s.fin >= ?2 AND s.start <= ?3 AND s.board IN (${SEEN}) ORDER BY s.start, s.id LIMIT ?4`,
      uid,
      from,
      to,
      limit,
    )
    .toArray()
    .map((s): CalEntry => {
      const days = (lvDayNumber(s.fin) ?? 0) - (lvDayNumber(s.start) ?? 0) + 1;
      return {
        k: 'sprint',
        id: `${s.board}.${s.id}`,
        title: s.name,
        day: s.start,
        ...(days > 1 && { days }),
        ...(s.state === 'done' && { done: true }),
        board: s.title,
        ...(s.color && { color: s.color }),
      };
    });
  return [...cards, ...checks, ...projects, ...sprints];
}
