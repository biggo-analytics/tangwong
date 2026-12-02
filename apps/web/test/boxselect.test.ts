import { describe, expect, it } from 'vitest';
import { boxOf, footInBox, footOf, pickInBox } from '../src/world/boxselect';

const sofa = { id: 1, x: 100, y: 140, w: 40, rug: false };
const lamp = { id: 2, x: 150, y: 120, w: 10, rug: false };
const rug = { id: 3, x: 90, y: 150, w: 80, rug: true };
const far = { id: 4, x: 400, y: 400, w: 20, rug: false };

describe('box selection', () => {
  it('builds the box from two corners in any order', () => {
    expect(boxOf(10, 20, 4, 2)).toEqual({ x0: 4, y0: 2, x1: 10, y1: 20 });
  });

  it('the foot is the middle of the bottom edge', () => {
    expect(footOf(sofa)).toEqual({ x: 120, y: 140 });
  });

  it('takes a piece by its foot, not by its picture: a box over only the top of a sofa misses it', () => {
    expect(footInBox(sofa, boxOf(100, 100, 140, 139))).toBe(false);
    expect(footInBox(sofa, boxOf(100, 100, 140, 141))).toBe(true);
    // a box that only clips the picture sideways: the foot is outside
    expect(footInBox(sofa, boxOf(130, 100, 200, 200))).toBe(false);
  });

  it('edges count as inside', () => {
    expect(footInBox(sofa, boxOf(120, 140, 130, 150))).toBe(true);
  });

  it('leaves the rug out when something else is in the box', () => {
    const ids = pickInBox([sofa, lamp, rug, far], boxOf(80, 100, 200, 200), false);
    expect(ids).toEqual([1, 2]);
  });

  it('a box with nothing but a rug takes the rug', () => {
    expect(pickInBox([sofa, rug], boxOf(125, 145, 135, 155), false)).toEqual([3]);
  });

  it('takes the rug along when asked (รวมพรม)', () => {
    expect(pickInBox([sofa, lamp, rug, far], boxOf(80, 100, 200, 200), true)).toEqual([1, 2, 3]);
  });

  it('an empty box takes nothing', () => {
    expect(pickInBox([sofa, rug], boxOf(0, 0, 10, 10), true)).toEqual([]);
  });
});
