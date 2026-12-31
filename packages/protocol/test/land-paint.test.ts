import { describe, expect, it } from 'vitest';
import { type Cell, cellsToRects, checkLandPaint, type Layout, MAX_PAINT_CELLS } from '../src/layout';

const layout = (o: Partial<Layout> = {}): Layout => ({ ver: 1, land: [], rooms: [], corridors: [], ...o });
const plot = (id: number, x: number, y: number, w: number, h: number) => ({ id, x, y, w, h });
const block = (x: number, y: number, w: number, h: number): Cell[] => {
  const out: Cell[] = [];
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) out.push([x + i, y + j]);
  return out;
};
const area = (rs: { w: number; h: number }[]) => rs.reduce((n, r) => n + r.w * r.h, 0);

describe('cellsToRects', () => {
  it('cuts tiles into rectangles that cover exactly those tiles', () => {
    const cells = new Set(['0,0', '1,0', '2,0', '0,1', '1,1', '2,1', '5,5']);
    const rs = cellsToRects(cells);
    expect(area(rs)).toBe(7);
    expect(rs).toContainEqual({ x: 0, y: 0, w: 3, h: 2 });
    expect(rs).toContainEqual({ x: 5, y: 5, w: 1, h: 1 });
  });
  it('keeps every rectangle within 64 on a side', () => {
    const cells = new Set(block(0, 0, 3, 70).map(([x, y]) => `${x},${y}`));
    const rs = cellsToRects(cells);
    expect(area(rs)).toBe(210);
    expect(rs.every((r) => r.h <= 64)).toBe(true);
  });
});

describe('checkLandPaint', () => {
  const base = layout({ map: 'v3', land: [plot(1, 0, 0, 8, 8)] });
  it('takes a dragged box as the same tiles a brush would: the biggest box is MAX_PAINT_CELLS tiles', () => {
    const ok = checkLandPaint(base, block(8, 0, MAX_PAINT_CELLS / 64, 64), [], []);
    expect(ok.ok).toBe(true);
    expect(checkLandPaint(base, block(8, 0, MAX_PAINT_CELLS / 64 + 1, 64), [], [])).toEqual({
      ok: false,
      reason: 'too_big',
    });
  });
  it('lets a box lie partly on land that is already there: only the free tiles are new', () => {
    const r = checkLandPaint(base, block(4, 0, 8, 8), [], []);
    expect(r).toEqual({ ok: true, insert: [{ x: 0, y: 0, w: 12, h: 8 }], remove: [1] });
  });
  it('paints tiles that continue the land and joins a plot it continues exactly', () => {
    const r = checkLandPaint(base, block(8, 0, 2, 8), [], []);
    expect(r).toEqual({ ok: true, insert: [{ x: 0, y: 0, w: 10, h: 8 }], remove: [1] });
  });
  it('lets a brush of one tile make a neck one tile wide', () => {
    const r = checkLandPaint(
      base,
      [
        [8, 3],
        [9, 3],
        [10, 3],
      ],
      [],
      [],
    );
    expect(r.ok).toBe(true);
  });
  it('refuses tiles that do not touch the land, or touch it only at a corner', () => {
    expect(checkLandPaint(base, [[20, 20]], [], [])).toEqual({ ok: false, reason: 'not_connected' });
    expect(checkLandPaint(base, [[8, 8]], [], [])).toEqual({ ok: false, reason: 'not_connected' });
  });
  it('ignores tiles that already are land, and refuses a stroke with nothing new', () => {
    expect(checkLandPaint(base, [[1, 1]], [], [])).toEqual({ ok: false, reason: 'bad_size' });
    expect(checkLandPaint(base, [], [], [])).toEqual({ ok: false, reason: 'bad_size' });
  });
  it('checks range, whole numbers and the size of the stroke', () => {
    expect(checkLandPaint(base, [[255, 0]], [], [])).toEqual({ ok: false, reason: 'too_far' });
    expect(checkLandPaint(base, [[8.5, 0]], [], [])).toEqual({ ok: false, reason: 'bad_size' });
    expect(checkLandPaint(base, block(8, 0, 1, MAX_PAINT_CELLS + 1), [], [])).toEqual({ ok: false, reason: 'too_big' });
  });
  it('keeps the area and plot budgets', () => {
    const full = layout({ map: 'v3', land: [plot(1, 0, 0, 64, 64), plot(2, 64, 0, 64, 64)] });
    // 8192 tiles are used: one more is over the budget
    expect(checkLandPaint(full, [[128, 0]], [], [])).toEqual({ ok: false, reason: 'limit' });
  });
  it('does not paint on the first house of an older map', () => {
    const v2 = layout({ map: 'v2', land: [plot(1, 37, 0, 8, 8)] });
    expect(checkLandPaint(v2, [[36, 0]], [], []).ok).toBe(false);
    expect(checkLandPaint(v2, [[45, 0]], [], []).ok).toBe(true);
  });
  it('erases tiles by cutting the plot again from what is left', () => {
    const r = checkLandPaint(base, [], [[7, 7]], []);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.remove).toEqual([1]);
      expect(area(r.insert)).toBe(63);
    }
  });
  it('will not erase a tile that holds a room, its face, a corridor or a piece of furniture', () => {
    const rooms = [{ id: 1, name: '', x: 0, y: 0, w: 6, h: 6, floor: 0, wall: 0 }];
    const withRoom = layout({ map: 'v3', land: [plot(1, 0, 0, 12, 12)], rooms });
    expect(checkLandPaint(withRoom, [], [[2, 2]], [])).toEqual({ ok: false, reason: 'plot_busy' });
    expect(checkLandPaint(withRoom, [], [[2, 7]], [])).toEqual({ ok: false, reason: 'plot_busy' });
    expect(checkLandPaint(withRoom, [], [[11, 11]], []).ok).toBe(true);
    const cor = layout({
      map: 'v3',
      land: [plot(1, 0, 0, 12, 12)],
      corridors: [{ id: 1, x: 8, y: 0, w: 2, h: 6, floor: 0 }],
    });
    expect(checkLandPaint(cor, [], [[8, 1]], [])).toEqual({ ok: false, reason: 'plot_busy' });
    expect(checkLandPaint(base, [], [[3, 3]], [{ x: 3 * 16 + 4, y: 3 * 16 + 8 }])).toEqual({
      ok: false,
      reason: 'plot_busy',
    });
  });
  it('refuses an erase that cuts the land in two', () => {
    const wide = layout({ map: 'v3', land: [plot(1, 0, 0, 5, 1)] });
    expect(checkLandPaint(wide, [], [[2, 0]], [])).toEqual({ ok: false, reason: 'would_split' });
    expect(checkLandPaint(wide, [], [[4, 0]], []).ok).toBe(true);
  });
  it('can add and erase in one go', () => {
    const r = checkLandPaint(base, [[8, 0]], [[7, 7]], []);
    expect(r.ok).toBe(true);
    if (r.ok) expect(area(r.insert)).toBe(64);
  });
});
