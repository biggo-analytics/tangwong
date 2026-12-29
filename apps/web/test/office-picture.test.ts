import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type DecorItem, ownImage } from '../src/art/decor';
import { Pictures, tonesOf, twice } from '../src/world/office-picture';
import { ctxOf, usePixelCanvas } from './pixel-canvas';

beforeEach(() => void usePixelCanvas());
afterEach(() => vi.restoreAllMocks());

const COLORS: Record<string, number> = { k: 0x3a3a50, r: 0xc03020, b: 0x3060c0, y: 0xf0d040 };
/** A picture from rows of letters; a dot is empty. */
function pixels(rows: string[]) {
  const out = new Uint8ClampedArray(rows.length * rows[0]!.length * 4);
  [...rows.join('')].forEach((c, i) => {
    const color = COLORS[c];
    if (color !== undefined) out.set([color >> 16, (color >> 8) & 255, color & 255, 255], i * 4);
  });
  return out;
}
const letters = (px: Uint8ClampedArray, w: number) => {
  const all = Array.from({ length: px.length / 4 }, (_, i) => {
    const c = (px[i * 4]! << 16) | (px[i * 4 + 1]! << 8) | px[i * 4 + 2]!;
    return px[i * 4 + 3] ? (Object.entries(COLORS).find(([, v]) => v === c)?.[0] ?? '?') : '.';
  }).join('');
  return all.match(new RegExp(`.{${w}}`, 'g'));
};

// a cupboard as the pack draws one: the top from above, a dark line, the front with a handle
const CUPBOARD = [
  '............',
  ...Array(4).fill('.bbbbbbbbbb.'),
  '.kkkkkkkkkk.',
  ...Array(3).fill('.rrrrrrrrrr.'),
  '.rrrryyrrrr.',
  ...Array(4).fill('.rrrrrrrrrr.'),
] as string[];

describe('what a picture tells about its piece', () => {
  it('finds the front, the top, the accent and where the top ends', () => {
    const t = tonesOf(pixels(CUPBOARD), 12, 14)!;
    expect([t.front, t.top, t.accent]).toEqual([COLORS.r, COLORS.b, COLORS.b]);
    expect(t.lid).toBe(5);
    expect(t.full).toBeCloseTo((13 * 10) / (12 * 14));
    expect(t.rows).toHaveLength(14);
    expect(t.rows[0]).toBeNull();
    expect(t.rows[1]).toEqual([1, 11, COLORS.b]);
    // a row that is only outline keeps a dark colour
    expect(t.rows[5]![2]).toBeLessThan(0x505070);
  });
  it('has nothing to say about an empty picture, and a fallback for one that is all outline', () => {
    expect(tonesOf(pixels(['....', '....']), 4, 2)).toBeNull();
    const t = tonesOf(pixels(['kkkk', 'kkkk']), 4, 2)!;
    expect(t.front).toBe(t.top);
    expect(t.front).toBe(t.accent);
  });
});

it('doubles a picture with smooth diagonals and no new colours', () => {
  expect(letters(twice(pixels(['rrb', 'rbb', 'bbb']), 3, 3), 6)).toEqual([
    'rrrrbb',
    'rrrbbb',
    'rrrbbb',
    'rbbbbb',
    'bbbbbb',
    'bbbbbb',
  ]);
  expect(letters(twice(pixels(['ry', 'ry']), 2, 2), 4)).toEqual(['rryy', 'rryy', 'rryy', 'rryy']);
});

describe('the sheet with the pictures of a house', () => {
  const item = (over: Partial<DecorItem>): DecorItem => ({
    id: 'sheet-cupboard',
    th: 'ตู้ทดสอบ',
    en: 'test cupboard',
    cat: 'deco',
    kind: 'stand',
    x: 40,
    y: 60,
    w: 12,
    h: 14,
    ...over,
  });
  /** The furniture atlas with the cupboard at 40, 60. */
  const atlas = () => {
    const cv = document.createElement('canvas');
    cv.width = cv.height = 100;
    ctxOf(cv).putImageData({ data: pixels(CUPBOARD), width: 12, height: 14 }, 40, 60);
    return cv as unknown as HTMLImageElement;
  };

  it('is not there before the atlas is', () => {
    expect(Pictures.from(null)).toBeNull();
  });
  it('reads the colours of a piece from the atlas', () => {
    expect(Pictures.from(atlas())!.tones(item({}))!.front).toBe(COLORS.r);
  });
  it('paints a piece once, twice as large, and says where', () => {
    const pictures = Pictures.from(atlas())!;
    const all = pictures.sprite(item({}))!;
    const side = pictures.canvas.width;
    const g = ctxOf(pictures.canvas);
    const [x, y] = [Math.floor(all.u * side), Math.floor(all.v * side)];
    expect([Math.ceil(all.w * side), Math.ceil(all.h * side)]).toEqual([23, 27]);
    expect(g.pixel(x, y)).toBeNull();
    expect(g.pixel(x + 4, y + 4)).toBe('#3060c0');
    expect(g.pixel(x + 4, y + 26)).toBe('#c03020');
    const before = g.calls.length;
    expect(pictures.sprite(item({}))).toBe(all);
    expect(g.calls.length).toBe(before);
    // only the front, beside the whole
    const front = pictures.sprite(item({}), 0, false, undefined, undefined, [1, 6, 10, 8])!;
    expect(front.u).toBeGreaterThan(all.u + all.w);
    expect(g.pixel(Math.floor(front.u * side), Math.floor(front.v * side))).toBe('#c03020');
  });
  it('does without a picture when the sheet is full', () => {
    const pictures = Pictures.from(atlas())!;
    const big = (n: number) => pictures.sprite(item({ id: `sheet-big-${n}`, w: 400, h: 300 }));
    expect(big(1)).not.toBeNull();
    expect(big(2)).toBeNull();
    expect(big(2)).toBeNull();
  });
  it('has a few made-up screens and shows each only once', () => {
    const pictures = Pictures.from(atlas())!;
    const first = pictures.screen(0)!;
    expect(first.w).toBeGreaterThan(0);
    expect(pictures.screen(0)).toBe(first);
    expect(pictures.screen(3)!.u).not.toBe(first.u);
  });
  it('says when a picture that was missing has come', () => {
    const pictures = Pictures.from(atlas())!;
    const late = [1, 2].map((n) => item({ id: `late-${n}`, own: { src: `late-${n}.png`, w: 12, h: 14 } }));
    const come = (d: DecorItem) =>
      Object.defineProperties(ownImage(d)!, { complete: { value: true }, naturalWidth: { value: 12 } });
    // nothing is missing yet
    expect(pictures.arrived(0)).toBe(false);
    for (const d of late) expect(pictures.sprite(d)).toBeNull();
    expect(pictures.arrived(100)).toBe(false);
    // wait a moment for all of them, then go on with those that are here
    come(late[0]!);
    expect(pictures.arrived(900)).toBe(false);
    expect(pictures.arrived(1700)).toBe(true);
    come(late[1]!);
    expect(pictures.arrived(900)).toBe(true);
  });
});
