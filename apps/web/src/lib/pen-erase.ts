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

/** How finely a segment is checked, as a share of the eraser's radius. */
const STEP = 0.25;

function distance(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax;
  const dy = by - ay;
  const len = dx * dx + dy * dy;
  const t = len ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len)) : 0;
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}

/** What is left of one stroke, or null when the eraser did not touch it. */
export function cutStroke(c: number[], { c: path, rx, ry }: Eraser): Piece[] | null {
  if (path.length < 2) return null;
  // in units of the eraser's radius, where it is round
  const e = path.map((v, i) => v / (i % 2 ? ry : rx));
  const xs = e.filter((_, i) => !(i % 2));
  const ys = e.filter((_, i) => i % 2);
  const [x0, x1, y0, y1] = [Math.min(...xs) - 1, Math.max(...xs) + 1, Math.min(...ys) - 1, Math.max(...ys) + 1];
  const hit = (x: number, y: number) => {
    if (x < x0 || x > x1 || y < y0 || y > y1) return false;
    if (e.length === 2) return Math.hypot(x - e[0]!, y - e[1]!) <= 1;
    for (let i = 2; i < e.length; i += 2) if (distance(x, y, e[i - 2]!, e[i - 1]!, e[i]!, e[i + 1]!) <= 1) return true;
    return false;
  };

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
  let wasHit = hit(ax, ay);
  if (wasHit) lose();
  else keep(ax, ay, 0);
  for (let i = 1; i < c.length / 2; i++) {
    const bx = c[i * 2]! / rx;
    const by = c[i * 2 + 1]! / ry;
    // a segment far from the eraser needs no closer look
    const near = Math.max(ax, bx) >= x0 && Math.min(ax, bx) <= x1 && Math.max(ay, by) >= y0 && Math.min(ay, by) <= y1;
    if (near) {
      const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / STEP));
      let lx = ax;
      let ly = ay;
      for (let s = 1; s <= steps; s++) {
        const x = ax + ((bx - ax) * s) / steps;
        const y = ay + ((by - ay) * s) / steps;
        const now = hit(x, y);
        if (now) {
          // the line ends at the last spot outside
          if (!wasHit) keep(lx, ly, i - 1);
          lose();
        } else if (wasHit) keep(x, y, i);
        wasHit = now;
        lx = x;
        ly = y;
      }
    }
    if (!wasHit) keep(bx, by, i);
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
