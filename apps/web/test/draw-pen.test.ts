import { describe, expect, it } from 'vitest';
import { BASIC_COLORS, BRUSH_SIZES, PALETTE, penAfterClear, pickColor } from '../src/lib/draw-pen';

describe('the drawing pen', () => {
  it('has 24 distinct colours that the protocol accepts, and keeps the first eight as they were', () => {
    expect(PALETTE).toHaveLength(24);
    expect(new Set(PALETTE.map((c) => c.toLowerCase())).size).toBe(24);
    expect(BASIC_COLORS).toEqual([
      '#252A47',
      '#E5484D',
      '#2D4BA0',
      '#2F9D57',
      '#E7B12F',
      '#7A55C0',
      '#F08A3C',
      '#FFFFFF',
    ]);
    expect(BRUSH_SIZES.length).toBeGreaterThanOrEqual(3);
  });
  it('takes the pen back from the eraser when a colour is chosen or the board is cleared', () => {
    const erasing = { color: 3, width: 5, erase: true };
    expect(pickColor(erasing, 9)).toEqual({ color: 9, width: 5, erase: false });
    expect(penAfterClear(erasing)).toEqual({ color: 3, width: 5, erase: false });
    const pen = { color: 3, width: 5, erase: false };
    expect(penAfterClear(pen)).toBe(pen);
  });
});
