import { PEN_ERASE_MAX, PEN_ERASE_MIN } from '@tangwong/protocol';

/**
 * The eraser ("ยางลบ"): cut out of pen strokes the parts an eraser path passed over. Every client does this with the
 * same numbers (0..PEN_MAX across the picture), so their pictures agree without naming strokes.
 */

export interface Eraser {
  /** The path as x,y pairs. */
  c: number[];
  /** Half the eraser's size across and down, in the same units (the picture is not square). */
  rx: number;
  ry: number;
}

/** A part of a stroke that is left: its points, and for each the index of the original point it came from. */
export interface Piece {
  c: number[];
  from: number[];
}

/** A part of a segment, as shares of the way from its start to its end. */
type Span = [number, number];

/**
 * Where the segment from (ax, ay) by (dx, dy) lies within 1 of the eraser segment p to q (coordinates in eraser radii),
 * solved exactly: no sampling, so the cost does not depend on how long the line or how small the eraser is. The area
 * within 1 of a segment is convex (two discs and the box between them), so the answer is one span.
 */
function span(ax: number, ay: number, dx: number, dy: number, px: number, py: number, qx: number, qy: number) {
  let lo = Infinity;
  let hi = -Infinity;
  const add = (from: number, to: number) => {
    const a = Math.max(0, from);
    const b = Math.min(1, to);
    if (a > b) return;
    lo = Math.min(lo, a);
    hi = Math.max(hi, b);
  };
  const len2 = dx * dx + dy * dy;
  const disc = (cx: number, cy: number) => {
    const fx = ax - cx;
    const fy = ay - cy;
    const c = fx * fx + fy * fy - 1;
    if (!len2) return c < 0 ? add(0, 1) : undefined;
    const b = fx * dx + fy * dy;
    const d = b * b - len2 * c;
    if (d > 0) add((-b - Math.sqrt(d)) / len2, (-b + Math.sqrt(d)) / len2);
  };
  disc(px, py);
  disc(qx, qy);
  const len = Math.hypot(qx - px, qy - py);
  if (len) {
    const ux = (qx - px) / len;
    const uy = (qy - py) / len;
    let from = 0;
    let to = 1;
    // keep the part where v0 + t * dv stays between min and max
    const clip = (v0: number, dv: number, min: number, max: number) => {
      if (!dv) {
        if (v0 < min || v0 > max) to = -1;
        return;
      }
      const a = (min - v0) / dv;
      const b = (max - v0) / dv;
      from = Math.max(from, Math.min(a, b));
      to = Math.min(to, Math.max(a, b));
    };
    clip((ax - px) * ux + (ay - py) * uy, dx * ux + dy * uy, 0, len);
    clip((ay - py) * ux - (ax - px) * uy, dy * ux - dx * uy, -1, 1);
    add(from, to);
  }
  return lo <= hi ? ([lo, hi] as Span) : null;
}

const radius = (r: number) => Math.min(PEN_ERASE_MAX, Math.max(PEN_ERASE_MIN, r || PEN_ERASE_MIN));

/** What is left of one stroke, or null when the eraser did not touch it. */
export function cutStroke(c: number[], eraser: Eraser): Piece[] | null {
  const path = eraser.c;
  if (path.length < 2) return null;
  // whatever someone else sent, the eraser here is never smaller or larger than a real one
  const rx = radius(eraser.rx);
  const ry = radius(eraser.ry);
  // in units of the eraser's radius, where it is round; a single point is a segment of no length
  const e = (path.length === 2 ? [...path, ...path] : path).map((v, i) => v / (i % 2 ? ry : rx));
  // each eraser segment with the box it can reach, checked before anything else
  const parts: number[][] = [];
  for (let i = 2; i < e.length; i += 2) {
    const [px, py, qx, qy] = [e[i - 2]!, e[i - 1]!, e[i]!, e[i + 1]!];
    parts.push([
      px,
      py,
      qx,
      qy,
      Math.min(px, qx) - 1,
      Math.max(px, qx) + 1,
      Math.min(py, qy) - 1,
      Math.max(py, qy) + 1,
    ]);
  }

  const pieces: Piece[] = [];
  let piece: Piece | null = null;
  let touched = false;
  const keep = (x: number, y: number, from: number) => {
    if (!piece) {
      piece = { c: [], from: [] };
      pieces.push(piece);
    }
    const px = Math.round(x * rx);
    const py = Math.round(y * ry);
    if (piece.c[piece.c.length - 2] === px && piece.c[piece.c.length - 1] === py) return;
    piece.c.push(px, py);
    piece.from.push(from);
  };
  const lose = () => {
    piece = null;
    touched = true;
  };

  let ax = c[0]! / rx;
  let ay = c[1]! / ry;
  if (parts.some(([px, py, qx, qy]) => span(ax, ay, 0, 0, px!, py!, qx!, qy!))) lose();
  else keep(ax, ay, 0);
  for (let i = 1; i < c.length / 2; i++) {
    const bx = c[i * 2]! / rx;
    const by = c[i * 2 + 1]! / ry;
    const dx = bx - ax;
    const dy = by - ay;
    const spans: Span[] = [];
    for (const [px, py, qx, qy, x0, x1, y0, y1] of parts) {
      if (Math.max(ax, bx) < x0! || Math.min(ax, bx) > x1! || Math.max(ay, by) < y0! || Math.min(ay, by) > y1!)
        continue;
      const s = span(ax, ay, dx, dy, px!, py!, qx!, qy!);
      // only touching the edge (where an earlier cut ended) takes nothing
      if (s && s[1] - s[0] > 1e-9) spans.push(s);
    }
    spans.sort((a, b) => a[0] - b[0]);
    let done = 0;
    for (let j = 0; j < spans.length; ) {
      const lo = spans[j]![0];
      let hi = spans[j]![1];
      // join the spans that overlap
      for (j++; j < spans.length && spans[j]![0] <= hi; j++) hi = Math.max(hi, spans[j]![1]);
      // the line ends where the eraser begins, and starts again where it ends
      if (lo > done) keep(ax + dx * lo, ay + dy * lo, i - 1);
      lose();
      if (hi < 1) keep(ax + dx * hi, ay + dy * hi, i);
      done = hi;
    }
    if (done < 1) keep(bx, by, i);
    ax = bx;
    ay = by;
  }
  return touched ? pieces : null;
}

/**
 * Erase along a path from a list of strokes. `who`: only that drawer's strokes, or null for everyone's (the person
 * sharing). A part of an open stroke that still ends where the stroke did stays open, so later points join it.
 */
export function eraseStrokes<T extends { sid: number; c: number[]; ended: boolean }>(
  list: T[],
  who: number | null,
  eraser: Eraser,
  part: (k: T, piece: Piece, open: boolean) => T,
): T[] {
  return list.flatMap((k) => {
    if (who !== null && k.sid !== who) return [k];
    const pieces = cutStroke(k.c, eraser);
    if (!pieces) return [k];
    const last = k.c.length / 2 - 1;
    return (
      pieces
        .map((p) => ({ p, open: !k.ended && p.from[p.from.length - 1] === last }))
        // a lone point left behind would show as a dot
        .filter(({ p, open }) => open || p.c.length > 2)
        .map(({ p, open }) => part(k, p, open))
    );
  });
}
