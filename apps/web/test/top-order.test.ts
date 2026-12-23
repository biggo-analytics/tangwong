import { describe, expect, it } from 'vitest';
import { drawOrder, TOP_BIAS } from '../src/art/decor';
import { overTops, type TopPiece } from '../src/world/top-order';

/** A plant on a desk top: base 100, 12 wide, sorted the way a desk piece is (TOP_BIAS plus the desk's 12). */
const plant = (x: number, y = 100): TopPiece => ({
  x0: x,
  x1: x + 12,
  y,
  o: drawOrder({ top: true }, { y, desk: 1 }),
});

describe('people in front of the pieces on a desk top', () => {
  it('sorts a desk piece well below its base, which is what hid a sitter', () => {
    expect(plant(10).o).toBe(100 + TOP_BIAS + 12);
  });
  it('draws a person at or in front of the piece, in line with it, over it', () => {
    const t = [plant(10)];
    expect(overTops(112, 16, t)).toBeGreaterThan(t[0]!.o);
    expect(overTops(100, 16, t)).toBeGreaterThan(t[0]!.o);
  });
  it('leaves a person behind the piece alone, even if the piece sorts below them', () => {
    expect(overTops(80, 16, [plant(10)])).toBe(80);
  });
  it('leaves a person beside the piece alone', () => {
    expect(overTops(112, 40, [plant(10)])).toBe(112);
    expect(overTops(112, -10, [plant(10)])).toBe(112);
  });
  it('keeps a key that is already over the piece', () => {
    expect(overTops(200, 16, [plant(10)])).toBe(200);
  });
  it('goes over every piece it is in front of, whatever order they come in', () => {
    const tops = [plant(10, 100), plant(12, 96), plant(8, 104)];
    const top = Math.max(...tops.map((t) => t.o));
    expect(overTops(120, 16, tops)).toBeGreaterThan(top);
    expect(overTops(120, 16, [...tops].reverse())).toBeGreaterThan(top);
  });
  it('is the same for a seat and does not push twice', () => {
    const tops = [plant(10)];
    const once = overTops(112, 16, tops);
    expect(overTops(once, 16, tops)).toBe(once);
  });
  it('a piece set in front by hand is not passed in, so it still covers the person', () => {
    // (the engine leaves layer "front" pieces out of the list); a back piece sorts lower than the person anyway
    const back = { ...plant(10), o: drawOrder({ top: true }, { y: 100, desk: 1, layer: 'back' }) };
    expect(overTops(112, 16, [back])).toBe(112);
  });
});
