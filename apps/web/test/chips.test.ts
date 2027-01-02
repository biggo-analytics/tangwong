import { expect, it } from 'vitest';
import { chipStacksFor, smallStackSize } from '../src/art/chips.js';

it('draws the largest denominations first and omits remainders smaller than one chip', () => {
  expect(chipStacksFor(-5)).toEqual([]);
  expect(chipStacksFor(4)).toEqual([]);
  expect(chipStacksFor(1669, 8, 6)).toEqual([
    { c: 'y', n: 1 },
    { c: 'k', n: 1 },
    { c: 'g', n: 1 },
    { c: 'b', n: 1 },
    { c: 'r', n: 1 },
    { c: 'w', n: 1 },
  ]);
});

it('limits the picture without converting hidden chips to smaller denominations', () => {
  expect(chipStacksFor(9565)).toEqual([
    { c: 'y', n: 8 },
    { c: 'k', n: 1 },
    { c: 'b', n: 1 },
    { c: 'r', n: 1 },
  ]);
  expect(smallStackSize(1)).toEqual({ w: 12, h: 9 });
  expect(smallStackSize(8)).toEqual({ w: 12, h: 23 });
});
