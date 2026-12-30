import { TK_MAX_MIRRORS, type TkCard, type TkField, type TkLabel } from '@tangwong/protocol';
import { archiveCard } from './task-ops';
import { POS_REBALANCE } from './task-pos';
import type { CardRow, FaceRow, ListRow, TaskBoards, TaskMsg } from './tasks';

/*
 * Mirror cards (ADR 0052). A mirror is a row of `tk_cards` that has a place and nothing else: what it shows is read from
 * the card it names each time it is sent, so there is no copy that could be out of date, or reach somebody who may not
 * see the card. A change made through it is made to the card (`TaskBoards.cardOf`) under the rules of that card's board.
 * What happens to the mirror itself sets off no rule, counts in no number and is told to the screens alone.
 */

type Of<T extends TaskMsg['t']> = Extract<TaskMsg, { t: T }>;
const CHUNK = 80;

/** Where these cards are shown now, apart from their own place. */
export function mirrorsOf(t: TaskBoards, cards: Iterable<number>): { id: number; board: number }[] {
  const ids = [...cards];
  const out: { id: number; board: number }[] = [];
  for (let i = 0; i < ids.length; i += CHUNK) {
    const part = ids.slice(i, i + CHUNK);
    const marks = part.map(() => '?').join(',');
    out.push(
      ...t.sql.exec<{ id: number; board: number }>(
        `SELECT id, board FROM tk_cards WHERE mirror IN (${marks}) AND arch IS NULL`,
        ...part,
      ),
    );
  }
  return out;
}

/** The faces of mirrors: the card each one names as it is now, in the mirror's own place. */
export function mirrorFaces(t: TaskBoards, rows: FaceRow[]): Map<number, TkCard> {
  const out = new Map<number, TkCard>();
  const cards = new Map(t.faces([...new Set(rows.flatMap((r) => r.mirror ?? []))]).map((c) => [c.id, c]));
  const boards = new Map<number, { name: string; labels: TkLabel[]; fields: TkField[] }>();
  const lists = new Map<number, ListRow | undefined>();
  for (const r of rows) {
    const c = r.mirror ? cards.get(r.mirror) : undefined;
    if (!c) continue;
    let from = boards.get(c.board);
    if (!from) {
      from = { name: t.board(c.board)?.name ?? '', labels: t.labels(c.board), fields: t.fields(c.board) };
      boards.set(c.board, from);
    }
    if (!lists.has(c.list)) lists.set(c.list, t.list(c.list));
    const list = lists.get(c.list);
    // its points and its sprint are counted on its own board
    const { pts: _pts, sprint: _sprint, arch, ...shown } = c;
    out.set(r.id, {
      ...shown,
      id: r.id,
      board: r.board,
      list: r.list,
      pos: r.pos,
      tpl: false,
      ...(r.arch ? { arch: r.arch } : {}),
      mirror: {
        card: c.id,
        board: c.board,
        list: c.list,
        on: from.name,
        in: list?.name ?? '',
        ...(c.board === r.board
          ? {}
          : {
              labels: from.labels.filter((l) => c.lbs.includes(l.id)),
              fields: from.fields.filter((f) => f.front && String(f.id) in c.vals),
            }),
        ...(arch || list?.arch ? { arch: true } : {}),
      },
    });
  }
  return out;
}

/** A mirror for somebody who may not see the card it shows: that there is one, and nothing else. */
export const veiled = (c: TkCard): TkCard => ({
  id: c.id,
  board: c.board,
  list: c.list,
  title: '',
  pos: c.pos,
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
  created: 0,
  active: 0,
  vals: {},
  mirror: {},
});

/** One more place for a card. 0 when this person may not see the card, or it has as many places as it may. */
export function putMirror(
  t: TaskBoards,
  card: number,
  at: { board: number; list: number; pos: string; uid: string },
): number {
  const from = t.board(t.cardRow(card)?.board ?? 0);
  if (!from || !t.sees(from, at.uid)) return 0;
  if (t.count('SELECT COUNT(*) AS n FROM tk_cards WHERE mirror = ? AND arch IS NULL', card) >= TK_MAX_MIRRORS) return 0;
  const now = t.h.now();
  return t.sql
    .exec<{ id: number }>(
      "INSERT INTO tk_cards(board, list, title, pos, mirror, created, active) VALUES (?, ?, '', ?, ?, ?, ?) RETURNING id",
      at.board,
      at.list,
      at.pos,
      card,
      now,
      now,
    )
    .one().id;
}

/** Whoever sees a card may show it on a board of theirs: nobody sees more of it there than they may anyway. */
export function addMirror(t: TaskBoards, ws: WebSocket, uid: string, m: Of<'tk.card.mirror'>) {
  const c = t.cardOf(m.id);
  const from = c && t.board(c.board);
  if (!c || !from || !t.sees(from, uid)) return t.err(ws, 'tk_not_found');
  const list = t.list(m.list);
  if (!list || list.arch || c.arch || c.tpl) return t.err(ws, 'tk_bad_target');
  const b = t.need(ws, uid, list.board);
  if (!b || !t.cardRoom(ws, b.id)) return;
  const pos = t.place('tk_cards', 'list', list.id, m.after);
  const id = putMirror(t, c.id, { board: b.id, list: list.id, pos, uid });
  if (!id) return t.err(ws, 'tk_limit');
  t.act(b.id, uid, (o) => {
    t.log(b.id, null, uid, 'mirror.add', { list: list.id });
    if (pos.length > POS_REBALANCE) o.crowded.add(list.id);
    o.cards.add(id);
  });
}

/** A mirror is moved on its board, taken off it or put back. The card it shows is not touched. */
export function placeMirror(
  t: TaskBoards,
  ws: WebSocket,
  uid: string,
  row: CardRow,
  m: Of<'tk.card.move' | 'tk.card.archive' | 'tk.card.restore' | 'tk.card.del'>,
) {
  const b = t.need(ws, uid, row.board);
  if (!b) return;
  if (m.t === 'tk.card.archive' || m.t === 'tk.card.del') {
    t.act(b.id, uid, (o) => archiveCard(t, o, row.id));
    return;
  }
  const back = m.t === 'tk.card.restore';
  const list = t.list(back ? row.list : m.list);
  if (!list || list.arch || list.board !== b.id || !!row.arch !== back) return t.err(ws, 'tk_bad_target');
  if (back && !t.cardRoom(ws, b.id)) return;
  t.act(b.id, uid, (o) => {
    const pos = back ? row.pos : t.place('tk_cards', 'list', list.id, m.after, row.id);
    t.sql.exec('UPDATE tk_cards SET list = ?, pos = ?, arch = NULL WHERE id = ?', list.id, pos, row.id);
    if (pos.length > POS_REBALANCE) o.crowded.add(list.id);
    o.cards.add(row.id);
  });
}
