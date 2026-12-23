/** A small piece standing on a table or desk top, as the draw order sees it: where it stands and its own sort key. */
export interface TopPiece {
  /** The picture's left and right edge (map px). */
  x0: number;
  x1: number;
  /** Its base line (map px). */
  y: number;
  /** Its draw order key (what it sorts by next to people and furniture). */
  o: number;
}

/** How far beside a piece's picture a person still counts as standing at it (px). */
const SIDE = 6;

/**
 * The draw order key of a person, given the key they would sort by (their feet, or their seat). A small piece on a
 * desk top is sorted lower than its base so it draws over the desk, which can put it over a person who sits or stands
 * in front of that desk and hide their head. A person at or below the piece's base line, in line with its picture,
 * draws over it. Anyone behind it, or beside it, is left alone. Pieces set "in front" by hand are not passed in, so
 * they keep covering people.
 */
export function overTops(key: number, x: number, tops: readonly TopPiece[]): number {
  let out = key;
  for (const t of tops) if (key >= t.y && x >= t.x0 - SIDE && x <= t.x1 + SIDE && out <= t.o) out = t.o + 0.01;
  return out;
}
