import { PEN_STAY_POINTS } from '@tangwong/protocol';
import { type Eraser, eraseStrokes } from './pen-erase';

/**
 * Screen-share lines that stay until erased ("เส้นถาวร"). The server stores no ink, so the session keeps them while
 * the page is open: a view that is opened again shows them. Someone who joins or reconnects later does not see them.
 */
export interface KeptStroke {
  sid: number;
  id: number;
  col?: number;
  c: number[];
  ended: boolean;
  stay: true;
}

/** By the sid of the person sharing. */
export type KeptInk = Map<number, KeptStroke[]>;

/** One stroke holds no more points than this; the rest of it is ignored. */
export const STROKE_POINTS = 4000;
/** What one drawer may have over one share; past it their own oldest lines go. */
export const DRAWER_STROKES = 200;
/** What one share holds in all; past it the heaviest drawer's oldest lines go. */
export const SHARE_POINTS = 30_000;
export const SHARE_STROKES = 600;

/** Add points to a stroke, up to its limit. Returns how many numbers (x and y) were taken. */
export function addPoints(c: number[], more: number[]) {
  const n = Math.max(0, Math.min(more.length, STROKE_POINTS * 2 - c.length));
  for (let i = 0; i < n; i++) c.push(more[i]!);
  return n;
}

interface Capped {
  sid: number;
  c: number[];
  /** Only lines that stay count: fading ink goes by itself. */
  stay?: boolean;
}

/** Hold the lines that stay over one share to the limits, oldest first. */
export function capKept(list: Capped[]) {
  const by = new Map<number, { points: number; strokes: number }>();
  let points = 0;
  let strokes = 0;
  for (const k of list) {
    if (!k.stay) continue;
    const u = by.get(k.sid) ?? { points: 0, strokes: 0 };
    by.set(k.sid, u);
    u.points += k.c.length / 2;
    u.strokes++;
    points += k.c.length / 2;
    strokes++;
  }
  const evict = (sid: number) => {
    const u = by.get(sid)!;
    const [k] = list.splice(
      list.findIndex((x) => x.stay && x.sid === sid),
      1,
    );
    u.points -= k!.c.length / 2;
    u.strokes--;
    points -= k!.c.length / 2;
    strokes--;
  };
  for (const [sid, u] of by) while (u.points > PEN_STAY_POINTS || u.strokes > DRAWER_STROKES) evict(sid);
  while (points > SHARE_POINTS || strokes > SHARE_STROKES) {
    const of = points > SHARE_POINTS ? 'points' : 'strokes';
    evict([...by].reduce((a, b) => (b[1][of] > a[1][of] ? b : a))[0]);
  }
}

/** A batch of points of a line that stays. */
export function keepStroke(
  map: KeptInk,
  m: { sid: number; at: number; id: number; c: number[]; end?: boolean; col?: number },
) {
  const list = map.get(m.at) ?? [];
  map.set(m.at, list);
  let k = list.find((x) => x.sid === m.sid && x.id === m.id && !x.ended);
  if (!k) {
    k = { sid: m.sid, id: m.id, ...(m.col !== undefined ? { col: m.col } : {}), c: [], ended: false, stay: true };
    list.push(k);
  }
  addPoints(k.c, m.c);
  k.ended = !!m.end;
  capKept(list);
}

/** An eraser path drawn by `sid` over the share of `at`: the person sharing erases anyone's, others their own. */
export function eraseKeptAlong(map: KeptInk, at: number, sid: number, eraser: Eraser) {
  const list = map.get(at);
  if (!list) return;
  const next = eraseStrokes(list, sid === at ? null : sid, eraser, (k, p, open) => ({ ...k, c: p.c, ended: !open }));
  // cutting makes more strokes: the limits hold for those too
  capKept(next);
  map.set(at, next);
}

/** Drawing over the share of `at` was closed to others: only the sharer's own lines stay. */
export function keepSharers(map: KeptInk, at: number) {
  const list = map.get(at);
  if (list)
    map.set(
      at,
      list.filter((k) => k.sid === at),
    );
}

/** `sid` erased what they drew over the share of `at`. */
export function eraseKept(map: KeptInk, at: number, sid: number) {
  const list = map.get(at);
  if (list)
    map.set(
      at,
      list.filter((k) => k.sid !== sid),
    );
}

/** `sid` left the house: their share and everything they drew go. */
export function forgetKept(map: KeptInk, sid: number) {
  map.delete(sid);
  for (const at of map.keys()) eraseKept(map, at, sid);
}
