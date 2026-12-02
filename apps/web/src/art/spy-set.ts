// The หาสายลับ table set: a sofa corner round a coffee table (the approved mock-up "ข", docs: spy-set-pilot.html), placed as one
// piece of furniture with 8 seats. Top: sofa-dark seen from the front; bottom: the same sofa seen from behind (hand drawn, LimeZu
// has no rear view); left and right: sofa-light-grey side sofas; in the middle a stretched table-wood with a card in front of each
// seat that is taken and a messy pile. Everything except the rear sofa, the cards and the pile is a whole LimeZu piece.
// This file holds the picture, the places to sit and what blocks walking; the table behind a set is the house's (like the board sets).
import { type SeatFace, seatPose } from '../world/seat';
import type { PieceSeat } from './game-set';

/** The whole LimeZu pieces a spy set is made of (the picture asks the caller to draw them from the atlas). */
export type SpyPieceId = 'sofa-dark' | 'sofa-light-grey' | 'table-wood';
export type DrawPiece = (
  g: CanvasRenderingContext2D,
  id: SpyPieceId,
  x: number,
  base: number,
  flip?: boolean,
  sw?: number,
  sh?: number,
) => void;

/** Which part of the picture: the sofas, table and cards (`back`), the rear sofa that stands over the people behind it (`front`), or both. */
export type SpyLayer = 'all' | 'back' | 'front';

const SOFA = { w: 31, h: 24 };
const SIDE = { w: 22, h: 41 };
const TABLE = { w: 44, h: 30 };
/** Picture size: the box round the five pieces (94 x 82, six tiles square). */
export const SPY = { w: 94, h: 82 } as const;
/** Where the pieces stand in the picture: x of the left edge and the bottom edge row. */
const P = {
  top: { x: 31, base: 24 },
  table: { x: 25, base: 56 },
  left: { x: 0, base: 61 },
  right: { x: 72, base: 61 },
  rear: { x: 31, base: 82 },
} as const;
/** Seats: top 0-1, behind 2-3, left 4-5 (the nearer first), right 6-7. */
export const SPY_SEATS = 8;
/** What a sitter's head reaches above its feet row. */
const HEAD = 27;

/** What blocks walking, as [dx, up, w, h] like the catalog's `feet` (up = the top of the block above the picture's bottom edge). */
export const SPY_FEET: [number, number, number, number][] = [
  [P.table.x, SPY.h - (P.table.base - 6), TABLE.w, 6],
  [P.top.x, SPY.h - (P.top.base - 8), SOFA.w, 8],
  [P.left.x, SPY.h - (P.left.base - 35), SIDE.w, 35],
  [P.right.x, SPY.h - (P.right.base - 35), SIDE.w, 35],
  [P.rear.x, 12, SOFA.w, 12],
];

interface SeatDef {
  x: number;
  y: number;
  dir: SeatFace;
  box: [number, number, number, number];
}
/** The 8 seats in picture coordinates (x from the left edge, y from the top). */
function seatDefs(): SeatDef[] {
  const out: SeatDef[] = [];
  const on = (x: number, base: number, face: SeatFace, w: number, h: number, cx: number) => {
    const p = seatPose({ x: cx - w / 2, y: base }, { w, h }, face);
    return { x: p.x, y: p.y, dir: p.dir };
  };
  for (const [piece, face] of [
    [P.top, 'down'],
    [P.rear, 'up'],
  ] as const)
    for (let k = 0; k < 2; k++) {
      const s = on(piece.x, piece.base, face, SOFA.w, SOFA.h, piece.x + (k ? 23 : 8));
      out.push({ ...s, box: [piece.x + (k ? 16 : 0), piece.base - SOFA.h, k ? 15 : 16, SOFA.h] });
    }
  for (const [piece, face, dx] of [
    [P.left, 'right', 8],
    [P.right, 'left', 14],
  ] as const)
    for (let k = 0; k < 2; k++) {
      const s = on(piece.x, piece.base, face, SIDE.w, SIDE.h, piece.x + dx);
      // the two sitters on a side sofa overlap: the nearer (lower) one is drawn over the one behind
      out.push({ ...s, y: piece.base - 12 - k * 14, box: [piece.x, piece.base - SIDE.h + (k ? 0 : 20), SIDE.w, 20] });
    }
  return out;
}
const DEFS = seatDefs();
/** How far the sitters' heads reach above the picture's top edge (the tag over the set floats above them), with a little air. */
export const SPY_TAG_UP = Math.max(0, ...DEFS.map((s) => HEAD - s.y)) + 3;

/** The seats of a set placed with its bottom-left corner at (x, y). Everyone sits over the picture (the rear sofa is drawn over them again). */
export function spySeats(p: { x: number; y: number }): PieceSeat[] {
  const top = p.y - SPY.h;
  return DEFS.map((s, i) => ({
    seat: i,
    x: p.x + s.x,
    y: top + s.y,
    dir: s.dir,
    order: 'over' as const,
    box: [p.x + s.box[0], top + s.box[1], s.box[2], s.box[3]],
  }));
}

// ---------------------------------------------------------------- cards
// The card back, hand-drawn: a plain back, dark outline, cream inner border, red fill with a two-tone check.
const CARD_ROWS = ['XXXXX', 'XwwwX', 'XwkwX', 'XwkwX', 'XwkwX', 'XwwwX', 'XXXXX'];
/** The bigger card (6 x 8) the set uses. */
const CARD6_ROWS = ['XXXXXX', 'XwwwwX', 'XwkKwX', 'XwKkwX', 'XwkKwX', 'XwKkwX', 'XwwwwX', 'XXXXXX'];
const DECK_ROWS = ['XXXXXXX', 'XwwwwwX', 'XwkkkwX', 'XwwwwwX', 'XXXXXXX'];
const CARD_PAL: Record<string, string> = { X: '#343246', w: '#FFF8EC', k: '#C8372D', K: '#A62C25' };
export function pixels(g: CanvasRenderingContext2D, rows: string[], x: number, y: number, skew = 0) {
  rows.forEach((row, ry) => {
    // a skewed card: the lower half sits one pixel over, so its edges stay straight
    const off = ry >= rows.length / 2 ? skew : 0;
    [...row].forEach((ch, rx) => {
      g.fillStyle = CARD_PAL[ch]!;
      g.fillRect(x + rx + off, y + ry, 1, 1);
    });
  });
}
export const drawCard = (g: CanvasRenderingContext2D, x: number, y: number, lying: boolean, big = false, skew = 0) =>
  pixels(g, lying ? DECK_ROWS : big ? CARD6_ROWS : CARD_ROWS, x, y, skew);
/** The pile: tidy (two lying cards, the lower one only an edge) or messy (three straight cards, a pixel or two apart). */
export function drawDeck(g: CanvasRenderingContext2D, x: number, y: number, messy = false) {
  if (messy) {
    pixels(g, CARD6_ROWS, x, y + 2);
    pixels(g, CARD6_ROWS, x + 2, y + 1);
    pixels(g, CARD6_ROWS, x + 1, y);
    return;
  }
  g.fillStyle = CARD_PAL.X!;
  g.fillRect(x + 1, y + 5, 5, 1);
  pixels(g, DECK_ROWS, x, y);
}
/** Where each seat's card lies, relative to the table's top-left corner: put down by hand, near the edge in front of its player, not evenly. */
const CARDS: [number, number][] = [
  [11, 1],
  [26, 2],
  [10, 16],
  [27, 15],
  [2, 15],
  [1, 2],
  [36, 14],
  [37, 3],
];
const DECK: [number, number] = [18, 9];

// ---------------------------------------------------------------- the rear sofa
// The REAR view of sofa-dark, drawn by hand in the same palette and outline (LimeZu has none), following how LimeZu draws
// the back of a seat (chair-big-black): from above and behind you see a thin strip of the seat cushions and the inner sides
// of the armrests, then the lit rounded top rim of the backrest, then its tall plain rear panel (no seat band), the armrests'
// outer ends at the sides, short legs and the shadow. 31 x 24.
export const REAR_ROWS = [
  'ABBBBBBBBBBBBBBBBBBBBBBBBBBBBA.',
  'BCCCCDCDCDCDCDCDCDCDCDCDCDCCCB.',
  'BCCDDCDCDCDCDCDCDCDCDCDCDCDCCB.',
  'BCCBEEEEEEEEEEEEEEEEEEEEEEBCCB.',
  'ECCECCCCCCCCCCCCCCCCCCCCCCECCE.',
  'EDDECCCCCCCCCCCCCCCCCCCCCCEDDE.',
  'EDDEAAAAAAAAAAAAAAAAAAAAAAEDDE.',
  'EDDEAAAAAAAAAAAAAAAAAAAAAAEDDE.',
  'EDDEAAAAAAAAAAAAAAAAAAAAAAEDDE.',
  'EDDEAAAAAAAAAAAAAAAAAAAAAAEDDE.',
  'EDDEAAAAAAAAAAAAAAAAAAAAAAEDDE.',
  'BAABAAAAAAAAAAAAAAAAAAAAAABAAB.',
  'ECCEAAAAAAAAAAAAAAAAAAAAAAECCEF',
  'ECCEAAAAAAAAAAAAAAAAAAAAAAECCEF',
  'ECCEAAAAAAAAAAAAAAAAAAAAAAECCEF',
  'ECCEAAAAAAAAAAAAAAAAAAAAAAECCEF',
  'ECCEAAAAAAAAAAAAAAAAAAAAAAECCEF',
  'ECCEBBBBBBBBBBBBBBBBBBBBBBECCEF',
  'BAABBBBBBBBBBBBBBBBBBBBBBBBAABF',
  'EDDEBBBBBBBBBBBBBBBBBBBBBBEDDEF',
  'EDDEEEEEEEEEEEEEEEEEEEEEEEEDDEF',
  'EDDEAAAA..............AAAAEDDEF',
  'EDDEEEEE..............EEEEEDDEF',
  'BAABFFFFFFFFFFFFFFFFFFFFFFBAABF',
];
const REAR_PAL: Record<string, string> = {
  A: '#565972',
  B: '#46465e',
  C: '#8b8bab',
  D: '#6c6e85',
  E: '#3a3a50',
  F: '#a79796',
};
let rearCv: HTMLCanvasElement | null = null;
/** The hand-drawn rear view of sofa-dark (31 x 24). */
export function rearSofa(): HTMLCanvasElement {
  if (rearCv) return rearCv;
  const cv = document.createElement('canvas');
  cv.width = SOFA.w;
  cv.height = SOFA.h;
  const g = cv.getContext('2d')!;
  REAR_ROWS.forEach((row, y) => {
    [...row].forEach((ch, x) => {
      if (ch === '.') return;
      g.fillStyle = REAR_PAL[ch]!;
      g.fillRect(x, y, 1, 1);
    });
  });
  rearCv = cv;
  return cv;
}

// ---------------------------------------------------------------- the picture
const cache = new Map<string, HTMLCanvasElement>();
const CACHE_MAX = 32;

/**
 * The picture of a set, 94 x 82. `cards` says which seats have a card in front of them (bit i = seat i); the messy pile is
 * always there. Pictures are cached by layer and cards.
 */
export function spySetCanvas(draw: DrawPiece, layer: SpyLayer = 'all', cards = 0): HTMLCanvasElement {
  const mask = cards & 0xff;
  const key = `${layer}|${layer === 'front' ? 0 : mask}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = SPY.w;
  c.height = SPY.h;
  const g = c.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  if (layer !== 'front') {
    draw(g, 'sofa-dark', P.top.x, P.top.base);
    draw(g, 'table-wood', P.table.x, P.table.base, false, TABLE.w, TABLE.h);
    const tx = P.table.x;
    const ty = P.table.base - TABLE.h;
    CARDS.forEach(([x, y], i) => {
      if (mask & (1 << i)) drawCard(g, tx + x, ty + y, false, true);
    });
    drawDeck(g, tx + DECK[0], ty + DECK[1], true);
    draw(g, 'sofa-light-grey', P.left.x, P.left.base, true);
    draw(g, 'sofa-light-grey', P.right.x, P.right.base);
  }
  if (layer !== 'back') g.drawImage(rearSofa(), P.rear.x, P.rear.base - SOFA.h);
  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value!);
  cache.set(key, c);
  return c;
}
