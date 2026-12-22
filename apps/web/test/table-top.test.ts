import { describe, expect, it } from 'vitest';
import { drawOrder, LAYER_BIAS, TOP_BIAS } from '../src/art/decor';
import { type FootPiece, footBlocked } from '../src/world/table-top';

// a 46 x 39 table 'table-wood' standing at (100, 200): its picture is x 100..146, y 161..200 and its feet are all but the back rows
const table: FootPiece = { id: 1, item: 'table-wood', x: 100, y: 200, w: 46, h: 39, solids: [[100, 167, 46, 33]] };
const chair: FootPiece = { id: 2, item: 'armchair', x: 150, y: 200, w: 16, h: 19, solids: [[150, 194, 16, 6]] };

describe('small pieces on a table top', () => {
  it('a table-top piece may stand where the table is; any other piece may not', () => {
    const foot: [number, number, number, number] = [110, 190, 10, 4];
    expect(footBlocked(foot, true, [table])).toBe(false);
    expect(footBlocked(foot, false, [table])).toBe(true);
  });

  it('a table-top piece half off the table is still blocked by the table, and a chair still blocks it', () => {
    expect(footBlocked([140, 190, 10, 4], true, [table])).toBe(true);
    expect(footBlocked([152, 196, 8, 4], true, [table, chair])).toBe(true);
  });

  it('the piece being moved does not block itself', () => {
    expect(footBlocked([110, 190, 10, 4], false, [table], 1)).toBe(false);
  });
});

describe('the draw order key', () => {
  it('goes by the base line, moved by a table top and by the layer', () => {
    expect(drawOrder({ top: false }, { y: 100 })).toBe(100);
    expect(drawOrder({ top: true }, { y: 100 })).toBe(100 + TOP_BIAS);
    expect(drawOrder({ top: false }, { y: 100, layer: 'front' })).toBe(100 + LAYER_BIAS);
    expect(drawOrder({ top: false }, { y: 100, layer: 'back' })).toBe(100 - LAYER_BIAS);
    // a piece set in front of a table stays in front of a table-top piece next to it
    expect(drawOrder({ top: false }, { y: 100, layer: 'front' })).toBeGreaterThan(drawOrder({ top: true }, { y: 100 }));
  });
});
