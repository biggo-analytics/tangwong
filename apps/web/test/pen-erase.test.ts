import { expect, it } from 'vitest';
import { cutStroke, eraseStrokes } from '../src/lib/pen-erase';
import { capKept, DRAWER_STROKES, eraseKeptAlong, type KeptInk } from '../src/lib/pen-kept';

const across = [1000, 5000, 9000, 5000];
const down = { c: [5000, 4000, 5000, 6000], rx: 500, ry: 500 };

it('cuts a line where the eraser passed, even between two far points', () => {
  const [left, right] = cutStroke(across, down)!;
  expect(left!.c.slice(0, 2)).toEqual([1000, 5000]);
  expect(right!.c.slice(-2)).toEqual([9000, 5000]);
  // the gap is as wide as the eraser
  expect(left!.c.slice(-2)).toEqual([4500, 5000]);
  expect(right!.c.slice(0, 2)).toEqual([5500, 5000]);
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

it('cuts across a slanted eraser and at both of its round ends', () => {
  const [a, b] = cutStroke(across, { c: [4000, 4000, 6000, 6000], rx: 100, ry: 100 })!;
  expect(a!.c.at(-2)).toBe(4859);
  expect(b!.c[0]).toBe(5141);
  // along the line itself: everything from one round end to the other goes
  const [c, d] = cutStroke(across, { c: [3000, 5000, 7000, 5000], rx: 200, ry: 200 })!;
  expect([c!.c.at(-2), d!.c[0]]).toEqual([2800, 7200]);
});

it('stays quick for a tiny eraser sent by someone else, over everything a share can hold', () => {
  // every segment crosses the whole picture, the worst case for anything that steps along a line
  const zigzag = Array.from({ length: 4000 }, (_, i) => [i % 2 ? 10_000 : 0, (i * 7) % 10_000]).flat();
  const list = Array.from({ length: 8 }, () => ({ sid: 2, c: zigzag, ended: true }));
  const path = Array.from({ length: 40 }, (_, i) => [i % 2 ? 10_000 : 0, i * 250]).flat();
  const start = performance.now();
  for (const r of [0, 1e-9, -5, Number.NaN])
    eraseStrokes(list.slice(0, 2), null, { c: path, rx: r, ry: r }, (k, p) => ({ ...k, c: p.c }));
  eraseStrokes(list, null, { c: path, rx: 1, ry: 1 }, (k, p) => ({ ...k, c: p.c }));
  // about 2.5 million segment pairs; sampling a quarter of a 20-unit radius would be over 300 million steps
  expect(performance.now() - start).toBeLessThan(10_000);
});
