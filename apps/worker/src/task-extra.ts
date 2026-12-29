import { TK_ACTIVITY_PAGE, TK_MAX_LINKS, type TkLogEntry } from '@tangwong/protocol';
import { type CardRow, type ListRow, parse, type TaskBoards, type TaskMsg } from './tasks';

/* The smaller parts of the task boards (ADR 0050): stars, votes, links, watching a column and the board's history. */

type Of<T extends TaskMsg['t']> = Extract<TaskMsg, { t: T }>;

/** A star is mine alone: it puts a board first on my list. Anyone who sees the board may give it one. */
export function star(t: TaskBoards, ws: WebSocket, uid: string, m: Of<'tk.board.star'>) {
  const b = t.board(m.board);
  if (!b || !t.sees(b, uid)) return t.err(ws, 'tk_not_found');
  if (m.on) t.sql.exec('INSERT OR IGNORE INTO tk_stars(uid, board) VALUES (?, ?)', uid, b.id);
  else t.sql.exec('DELETE FROM tk_stars WHERE uid = ? AND board = ?', uid, b.id);
  t.tellMine(uid);
}

/** A vote changes nothing about the card itself: no history, and it does not count as activity. */
export function vote(t: TaskBoards, uid: string, c: CardRow, on: boolean) {
  if (on) t.sql.exec('INSERT OR IGNORE INTO tk_votes(card, uid) VALUES (?, ?)', c.id, uid);
  else t.sql.exec('DELETE FROM tk_votes WHERE card = ? AND uid = ?', c.id, uid);
  t.sendCard(c.id);
}

/** The columns of a board this person watches. */
export const watchedLists = (t: TaskBoards, board: number, uid: string): number[] =>
  t.sql
    .exec<{ id: number }>(
      'SELECT l.id FROM tk_list_watch w JOIN tk_lists l ON l.id = w.list WHERE w.uid = ? AND l.board = ? ORDER BY l.id',
      uid,
      board,
    )
    .toArray()
    .map((r) => r.id);

export function listWatch(t: TaskBoards, ws: WebSocket, uid: string, row: ListRow, on: boolean) {
  const b = t.need(ws, uid, row.board);
  if (!b) return;
  if (on) t.sql.exec('INSERT OR IGNORE INTO tk_list_watch(list, uid) VALUES (?, ?)', row.id, uid);
  else t.sql.exec('DELETE FROM tk_list_watch WHERE list = ? AND uid = ?', row.id, uid);
  const msg = { v: 1, t: 'tk.list.watching', board: b.id, ids: watchedLists(t, b.id, uid) } as const;
  for (const p of t.h.peers()) if (p.uid === uid && p.tkb.includes(b.id)) t.h.send(p.ws, msg);
}

/** A person leaves a board: what they watched and voted for there goes with them. */
export function dropWatches(t: TaskBoards, board: number, uid: string) {
  t.sql.exec(
    'DELETE FROM tk_list_watch WHERE uid = ? AND list IN (SELECT id FROM tk_lists WHERE board = ?)',
    uid,
    board,
  );
  t.sql.exec('DELETE FROM tk_votes WHERE uid = ? AND card IN (SELECT id FROM tk_cards WHERE board = ?)', uid, board);
}

export function linkMsg(t: TaskBoards, ws: WebSocket, uid: string, m: Of<`tk.link.${string}` & TaskMsg['t']>) {
  if (m.t === 'tk.link.add') {
    const r = t.needCard(ws, uid, m.card);
    if (!r) return;
    if (t.count('SELECT COUNT(*) AS n FROM tk_links WHERE card = ?', r.c.id) >= TK_MAX_LINKS)
      return t.err(ws, 'tk_limit');
    t.h.tx(() => {
      t.sql.exec(
        'INSERT INTO tk_links(card, url, name, uid, at) VALUES (?, ?, ?, ?, ?)',
        r.c.id,
        m.url,
        m.name ?? '',
        uid,
        t.h.now(),
      );
      t.touch(r.c.id);
      t.log(r.b.id, r.c.id, uid, 'link.add');
    });
    return t.sendCard(r.c.id);
  }
  const link = t.sql
    .exec<{ id: number; card: number }>('SELECT id, card FROM tk_links WHERE id = ?', m.id)
    .toArray()[0];
  if (!link) return t.err(ws, 'tk_not_found');
  const r = t.needCard(ws, uid, link.card);
  if (!r) return;
  t.h.tx(() => {
    if (m.t === 'tk.link.edit') t.sql.exec('UPDATE tk_links SET name = ? WHERE id = ?', m.name, link.id);
    else {
      t.sql.exec('DELETE FROM tk_links WHERE id = ?', link.id);
      t.log(r.b.id, r.c.id, uid, 'link.del');
    }
    t.touch(r.c.id);
  });
  t.sendCard(r.c.id);
}

/** One page of what happened on a board, newest first, with the titles of the cards it names. */
export function activity(t: TaskBoards, ws: WebSocket, uid: string, m: Of<'tk.activity'>) {
  const b = t.board(m.board);
  if (!b || !t.sees(b, uid)) return t.err(ws, 'tk_not_found');
  type Entry = { id: number; board: number; card: number | null; uid: string; kind: string; data: string; at: number };
  const rows = t.sql
    .exec<Entry>(
      'SELECT id, board, card, uid, kind, data, at FROM tk_log WHERE board = ? AND id < ? ORDER BY id DESC LIMIT ?',
      b.id,
      m.before ?? Number.MAX_SAFE_INTEGER,
      TK_ACTIVITY_PAGE + 1,
    )
    .toArray();
  const log = rows
    .slice(0, TK_ACTIVITY_PAGE)
    .map<TkLogEntry>(({ card, ...r }) => ({ ...r, ...(card === null ? {} : { card }), data: parse(r.data, {}) }));
  const ids = [...new Set(log.flatMap((l) => l.card ?? []))];
  const cards: Record<string, string> = {};
  if (ids.length)
    for (const c of t.sql.exec<{ id: number; title: string }>(
      `SELECT id, title FROM tk_cards WHERE id IN (${ids.map(() => '?').join(',')})`,
      ...ids,
    ))
      cards[String(c.id)] = c.title;
  t.h.send(ws, {
    v: 1,
    t: 'tk.activity',
    board: b.id,
    log,
    cards,
    ...t.former(log.map((l) => l.uid)),
    more: rows.length > TK_ACTIVITY_PAGE,
    ...(m.before ? { older: true } : {}),
  });
}
