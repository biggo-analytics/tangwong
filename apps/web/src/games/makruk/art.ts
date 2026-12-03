import type { MakrukSq } from '@tangwong/games';
import { mix, OUTLINE, sprite } from '../board/pixel';

/**
 * The หมากรุกไทย pieces, drawn here in code as pixel art (no picture files). Each piece is a turned wooden piece seen
 * at 3/4 on a round base, and each kind has its own outline so they read apart even small:
 * ขุน a tall tiered spire with a gold band · เม็ด a round seed on a stem · โคน a pointed lotus bud ·
 * ม้า a horse's head · เรือ a squat block with a flat top · เบี้ย a low cowrie shell (its smooth back) ·
 * เบี้ยหงาย the same shell turned over, its toothed slit and a gold rim showing.
 *
 * Template letters: `.` empty · `#` wood, shaded by where it sits in its row (light left, dark right, lit top) ·
 * `w` light · `b` body · `s` shade · `d` a carved line · `g` gold · `o` outline colour (eye, slit). An outline
 * is added round the whole shape, so a sprite is 2 px bigger than its template.
 */
export type MkKind = 'K' | 'M' | 'S' | 'N' | 'R' | 'P' | 'F';
export type MkSide = 0 | 1;

const BASE = ['..##########..', '.############.', '.dddddddddddd.', '..##########..'];

const SHAPES: Record<MkKind, string[]> = {
  K: [
    '......gg......',
    '.....gggg.....',
    '......##......',
    '.....####.....',
    '......dd......',
    '.....####.....',
    '....######....',
    '.....dddd.....',
    '....######....',
    '...########...',
    '...dddddddd...',
    '..##########..',
    '..gggggggggg..',
    '..##########..',
    '...########...',
    '....######....',
    '....######....',
    '...########...',
    ...BASE,
  ],
  M: [
    '......gg......',
    '.....####.....',
    '....######....',
    '...########...',
    '...########...',
    '....######....',
    '.....dddd.....',
    '.....####.....',
    '....######....',
    '...########...',
    ...BASE,
  ],
  S: [
    '......##......',
    '.....####.....',
    '.....####.....',
    '....######....',
    '...########...',
    '...########...',
    '....######....',
    '..dddddddddd..',
    '...########...',
    '....######....',
    '....######....',
    '...########...',
    '..##########..',
    ...BASE,
  ],
  N: [
    '......##......',
    '.....###.#....',
    '....#######...',
    '...#########..',
    '..###o######..',
    '.##########dd.',
    '###########dd.',
    '###..######dd.',
    '##....#####dd.',
    '......#####dd.',
    '.....######dd.',
    '....#######d..',
    '...########...',
    '..##########..',
    ...BASE,
  ],
  R: [
    '..wwwwwwwwww..',
    '.wwwwwwwwwwww.',
    '.wwwwwwwwwwww.',
    '.dddddddddddd.',
    '.############.',
    '.############.',
    '.############.',
    '.ggggggggggg#.',
    '.############.',
    '.############.',
    ...BASE,
  ],
  P: ['....######....', '..##########..', '.############.', '.dddddddddddd.', '..##########..'],
  F: ['...gggggggg...', '.gg########gg.', 'g###oooooo###g', 'g###o#o#o#o##g', '.gg########gg.', '..##########..'],
};

interface Palette {
  w: string;
  b: string;
  s: string;
  d: string;
  g: string;
}
/** Ivory (the side that moves first) and black lacquer. */
export const MAKRUK_PALETTE: Record<MkSide, Palette> = {
  0: { w: '#fffaf0', b: '#f3e2b8', s: '#cfac78', d: '#a87e4e', g: '#e2a93a' },
  1: { w: '#8f89ad', b: '#57516f', s: '#403b56', d: '#2b283c', g: '#e2a93a' },
};
export const SIDE_NAME: Record<MkSide, string> = { 0: 'ขาว', 1: 'ดำ' };
/** A mid-tone of each side, for the little chip beside a portrait. */
export const SIDE_BODY: Record<MkSide, string> = { 0: MAKRUK_PALETTE[0].b, 1: MAKRUK_PALETTE[1].b };
export const PIECE_NAME: Record<MkKind, string> = {
  K: 'ขุน',
  M: 'เม็ด',
  S: 'โคน',
  N: 'ม้า',
  R: 'เรือ',
  P: 'เบี้ย',
  F: 'เบี้ยหงาย',
};

export const mkKindOf = (v: MakrukSq): MkKind => v.toUpperCase() as MkKind;
export const mkSideOf = (v: MakrukSq): MkSide => (v === v.toUpperCase() ? 0 : 1);

/**
 * A piece as rows of colours (null = clear), without the DOM: the template coloured by side, with its outline.
 * The horse looks left for ivory and right for black, so the two sides face each other across the board.
 */
export function piecePixels(kind: MkKind, side: MkSide): (string | null)[][] {
  const pal = MAKRUK_PALETTE[side];
  const rows = SHAPES[kind].map((r) => (kind === 'N' && side === 1 ? [...r].reverse().join('') : r));
  const h = rows.length + 2;
  const w = rows[0]!.length + 2;
  const at = (x: number, y: number) => rows[y - 1]?.[x - 1] ?? '.';
  const out: (string | null)[][] = Array.from({ length: h }, () => Array<string | null>(w).fill(null));
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const c = at(x, y);
      if (c === '.') {
        const near = [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ].some(([dx, dy]) => at(x + dx!, y + dy!) !== '.');
        if (near) out[y]![x] = OUTLINE;
        continue;
      }
      if (c === 'o') out[y]![x] = OUTLINE;
      else if (c === 'w' || c === 'b' || c === 's' || c === 'd' || c === 'g') {
        // gold and carved lines are shaded too, so a band reads round
        let l = x;
        while (at(l - 1, y) !== '.') l--;
        let r = x;
        while (at(r + 1, y) !== '.') r++;
        const base = pal[c];
        out[y]![x] =
          c === 'g' || c === 'd'
            ? x === l
              ? mix(base, '#ffffff', 0.3)
              : r - x <= 1
                ? mix(base, '#1b1535', 0.3)
                : base
            : base;
      } else {
        let l = x;
        while (at(l - 1, y) !== '.') l--;
        let r = x;
        while (at(r + 1, y) !== '.') r++;
        const t = r === l ? 0.5 : (x - l) / (r - l);
        const top = at(x, y - 1) === '.';
        out[y]![x] = t > 0.72 ? pal.s : t < 0.2 || top ? pal.w : pal.b;
      }
    }
  return out;
}

const cache = new Map<string, HTMLCanvasElement>();
/** The sprite of a piece (drawn once per kind and side). */
export function pieceSprite(kind: MkKind, side: MkSide): HTMLCanvasElement {
  const key = `${kind}${side}`;
  let s = cache.get(key);
  if (!s) {
    const px = piecePixels(kind, side);
    s = sprite(px[0]!.length, px.length, (p) => {
      px.forEach((row, y) => {
        row.forEach((c, x) => {
          if (c) p(x, y, c);
        });
      });
    });
    cache.set(key, s);
  }
  return s;
}
export const spriteOf = (v: MakrukSq): HTMLCanvasElement => pieceSprite(mkKindOf(v), mkSideOf(v));

/** Height of the tallest sprite (the ขุน) in art pixels: the board makes room for what stands above its square. */
export const MK_SPRITE_H = SHAPES.K.length + 2;
