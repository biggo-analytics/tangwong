// Box selection in decorate mode (Shift + drag, or a long press and drag on a touch screen): which pieces a rectangle
// takes. A piece counts by its foot, the point its picture stands on: the middle of its bottom edge.

export interface BoxPiece {
  id: number;
  /** Map px: left edge, base line, picture width. */
  x: number;
  y: number;
  w: number;
  /** A rug or mat (kind `floor`): it lies under everything. */
  rug: boolean;
}

export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** A rectangle from two corners in any order. */
export const boxOf = (ax: number, ay: number, bx: number, by: number): Box => ({
  x0: Math.min(ax, bx),
  y0: Math.min(ay, by),
  x1: Math.max(ax, bx),
  y1: Math.max(ay, by),
});

/** The foot of a piece: the middle of its bottom edge. */
export const footOf = (p: Pick<BoxPiece, 'x' | 'y' | 'w'>) => ({ x: p.x + p.w / 2, y: p.y });

/** Is the piece's foot inside the box (edges count)? */
export function footInBox(p: Pick<BoxPiece, 'x' | 'y' | 'w'>, b: Box): boolean {
  const f = footOf(p);
  return f.x >= b.x0 && f.x <= b.x1 && f.y >= b.y0 && f.y <= b.y1;
}

/**
 * The ids a box takes: every piece whose foot is inside. Rugs are left out when other pieces are in the box too (a
 * box drawn over a sofa and its rug takes the sofa), unless `withRugs`; a box with only rugs in it takes them.
 */
export function pickInBox(pieces: readonly BoxPiece[], b: Box, withRugs: boolean): number[] {
  const inside = pieces.filter((p) => footInBox(p, b));
  const others = inside.filter((p) => !p.rug);
  const take = withRugs || !others.length ? inside : others;
  return take.map((p) => p.id);
}
