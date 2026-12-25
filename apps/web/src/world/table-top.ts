import { tableSize } from '@tangwong/protocol';

type Box = [number, number, number, number];
const overlap = (a: Box, b: Box) =>
  a[0] < b[0] + b[2] && a[0] + a[2] > b[0] && a[1] < b[1] + b[3] && a[1] + a[3] > b[1];

/** A placed piece as far as the foot test goes: where its picture is (x, y = bottom-left, w, h) and what blocks walking. */
export interface FootPiece {
  id: number;
  item: string;
  x: number;
  y: number;
  w: number;
  h: number;
  solids: readonly Box[];
}

/**
 * Does a foot (the part of a new piece that blocks walking) run into another piece's feet? A small thing meant for a
 * table top (`top`: a plate, a vase, a lamp) may stand on the top of a table: the feet of a table whose picture holds the
 * whole foot do not count against it. Everything else, and a top piece that is not on a table, is blocked as always.
 */
export function footBlocked(foot: Box, top: boolean, pieces: readonly FootPiece[], skip?: number): boolean {
  for (const q of pieces) {
    if (q.id === skip) continue;
    if (top && tableSize(q.item)) {
      const pic: Box = [q.x, q.y - q.h, q.w, q.h];
      const held =
        foot[0] >= pic[0] &&
        foot[0] + foot[2] <= pic[0] + pic[2] &&
        foot[1] >= pic[1] &&
        foot[1] + foot[3] <= pic[1] + pic[3];
      if (held) continue;
    }
    if (q.solids.some((f) => overlap(foot, f))) return true;
  }
  return false;
}

type Piece = Pick<FootPiece, 'w' | 'h' | 'solids'> & { p: Pick<FootPiece, 'id' | 'item' | 'x' | 'y'> };
const band = (y: number) => Math.floor(y / 32);

/** Narrow the scan to two-tile rows. A piece can have several feet far from its base line.
 * Include both edges in the index and let footBlocked decide exact contact, skip and table tops. */
export function indexFeet(pieces: readonly Piece[]) {
  const rows = new Map<number, FootPiece[]>();
  for (const { p, w, h, solids } of pieces) {
    if (!solids.length) continue;
    const piece = { id: p.id, item: p.item, x: p.x, y: p.y, w, h, solids };
    for (const f of solids) {
      const end = band(f[1] + f[3]);
      for (let i = band(f[1]); i <= end; i++) {
        const row = rows.get(i);
        if (!row) rows.set(i, [piece]);
        else if (row.at(-1) !== piece) row.push(piece);
      }
    }
  }
  return (foot: Box, top: boolean, skip?: number) => {
    const end = band(foot[1] + foot[3]);
    for (let i = band(foot[1]); i <= end; i++) {
      const row = rows.get(i);
      if (row && footBlocked(foot, top, row, skip)) return true;
    }
    return false;
  };
}
