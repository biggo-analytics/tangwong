import { expect, it } from 'vitest';
import { cutStroke, eraseStrokes } from '../src/lib/pen-erase';
import { capKept, DRAWER_STROKES, eraseKeptAlong, type KeptInk } from '../src/lib/pen-kept';

const across = [1000, 5000, 9000, 5000];
const down = { c: [5000, 4000, 5000, 6000], rx: 500, ry: 500 };

it('cuts a line where the eraser passed, even between two far points', () => {
  const [left, right] = cutStroke(across, down)!;
  expect(left!.c.slice(0, 2)).toEqual([1000, 5000]);
  expect(right!.c.slice(-2)).toEqual([9000, 5000]);
  // the gap is about as wide as the eraser
  expect(left!.c.at(-2)).toBeGreaterThan(4200);
  expect(left!.c.at(-2)).toBeLessThan(4500);
  expect(right!.c[0]).toBeGreaterThan(5500);
  expect(right!.c[0]).toBeLessThan(5800);
});

it('leaves a line the eraser misses, and removes one it covers', () => {
  expect(cutStroke(across, { c: [5000, 1000], rx: 500, ry: 500 })).toBeNull();
  expect(cutStroke([5000, 5000], { c: [5000, 5000], rx: 100, ry: 100 })).toEqual([]);
  expect(cutStroke([5000, 5000, 5100, 5000], down)).toEqual([]);
});

it('keeps the end of a stroke still being drawn open, and touches only the named drawer', () => {
  const list = [
    { sid: 2, c: across, ended: false },
    { sid: 3, c: across, ended: true },
  ];
  const out = eraseStrokes(list, 2, down, (k, p, open) => ({ ...k, c: p.c, ended: !open }));
  expect(out.map((k) => [k.sid, k.ended])).toEqual([
    [2, true],
    [2, false],
    [3, true],
  ]);
});

it('holds the pieces of cut lines to the same limit per drawer', () => {
  const map: KeptInk = new Map();
  const list = Array.from({ length: DRAWER_STROKES }, (_, id) => ({
    sid: 3,
    id,
    c: [...across],
    ended: true,
    stay: true as const,
  }));
  capKept(list);
  map.set(2, list);
  eraseKeptAlong(map, 2, 2, down);
  expect(map.get(2)).toHaveLength(DRAWER_STROKES);
});
