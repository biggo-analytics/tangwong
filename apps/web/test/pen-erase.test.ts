import { expect, it } from 'vitest';
import { cutStroke, eraseStrokes } from '../src/lib/pen-erase';
import {
  capKept,
  DRAWER_STROKES,
  eraseKeptAlong,
  type KeptInk,
  SHARE_STROKES,
  STROKE_LIMITS,
} from '../src/lib/pen-kept';

const across = [1000, 5000, 9000, 5000];
const down = { c: [5000, 4000, 5000, 6000], rx: 500, ry: 500 };

it('cuts a line where the eraser passed, even between two far points', () => {
  const [left, right] = cutStroke(across, down, 9)!;
  expect(left!.c.slice(0, 2)).toEqual([1000, 5000]);
  expect(right!.c.slice(-2)).toEqual([9000, 5000]);
  // the gap is as wide as the eraser
  expect(left!.c.slice(-2)).toEqual([4500, 5000]);
  expect(right!.c.slice(0, 2)).toEqual([5500, 5000]);
});

it('leaves a line the eraser misses, and removes one it covers', () => {
  expect(cutStroke(across, { c: [5000, 1000], rx: 500, ry: 500 }, 9)).toBeNull();
  expect(cutStroke([5000, 5000], { c: [5000, 5000], rx: 100, ry: 100 }, 9)).toEqual([]);
  expect(cutStroke([5000, 5000, 5100, 5000], down, 9)).toEqual([]);
});

it('keeps the end of a stroke still being drawn open, and touches only the named drawer', () => {
  const list = [
    { sid: 2, c: across, ended: false },
    { sid: 3, c: across, ended: true },
  ];
  const out = eraseStrokes(list, 2, down, (k, p, open) => ({ ...k, c: p.c, ended: !open }), STROKE_LIMITS);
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
  const [a, b] = cutStroke(across, { c: [4000, 4000, 6000, 6000], rx: 100, ry: 100 }, 9)!;
  expect(a!.c.at(-2)).toBe(4859);
  expect(b!.c[0]).toBe(5141);
  // along the line itself: everything from one round end to the other goes
  const [c, d] = cutStroke(across, { c: [3000, 5000, 7000, 5000], rx: 200, ry: 200 }, 9)!;
  expect([c!.c.at(-2), d!.c[0]]).toEqual([2800, 7200]);
});

it('stays quick for a tiny eraser sent by someone else, over everything a share can hold', () => {
  // every segment crosses the whole picture, the worst case for anything that steps along a line
  const zigzag = Array.from({ length: 4000 }, (_, i) => [i % 2 ? 10_000 : 0, (i * 7) % 10_000]).flat();
  const list = Array.from({ length: 8 }, () => ({ sid: 2, c: zigzag, ended: true }));
  const path = Array.from({ length: 40 }, (_, i) => [i % 2 ? 10_000 : 0, i * 250]).flat();
  const start = performance.now();
  for (const r of [0, 1e-9, -5, Number.NaN])
    eraseStrokes(list.slice(0, 2), null, { c: path, rx: r, ry: r }, (k, p) => ({ ...k, c: p.c }), STROKE_LIMITS);
  eraseStrokes(list, null, { c: path, rx: 1, ry: 1 }, (k, p) => ({ ...k, c: p.c }), STROKE_LIMITS);
  // about 2.5 million segment pairs; sampling a quarter of a 20-unit radius would be over 300 million steps
  expect(performance.now() - start).toBeLessThan(10_000);
});

/** A line back and forth across the picture: an eraser along the middle cuts it once per crossing. */
const comb = (points: number) => Array.from({ length: points }, (_, i) => [1000 + i * 2, i % 2 ? 9000 : 1000]).flat();
const middle = { c: [0, 5000, 10_000, 5000], rx: 100, ry: 100 };

it('makes no more pieces than there is room for, dropping the rest of the stroke', () => {
  expect(cutStroke(comb(4000), middle, 1e9)!.length).toBe(4000);
  const some = cutStroke(comb(4000), middle, 5)!;
  expect(some).toHaveLength(5);
  // the first pieces, the same on every client
  expect(some).toEqual(cutStroke(comb(4000), middle, 1e9)!.slice(0, 5));
});

it('keeps the number of strokes within the limits after erasing, lines that stay and fading ink alike', () => {
  const stroke = (sid: number, id: number) => ({ sid, id, c: comb(4000), ended: true, stay: true as const });
  const map: KeptInk = new Map([[9, [2, 3, 4, 5].flatMap((sid) => [stroke(sid, 1), stroke(sid, 2)])]]);
  const start = performance.now();
  for (let i = 0; i < 50; i++) eraseKeptAlong(map, 9, 9, middle);
  const kept = map.get(9)!;
  expect(kept.length).toBeLessThanOrEqual(SHARE_STROKES);
  for (const sid of [2, 3, 4, 5]) expect(kept.filter((k) => k.sid === sid).length).toBeLessThanOrEqual(DRAWER_STROKES);
  // fading ink has the same stroke limits, counted apart
  let fading = [2, 3, 4, 5].map((sid) => ({ sid, c: comb(4000), ended: true }));
  for (let i = 0; i < 50; i++) fading = eraseStrokes(fading, null, middle, (k, p) => ({ ...k, c: p.c }), STROKE_LIMITS);
  capKept(fading);
  expect(fading.length).toBe(SHARE_STROKES);
  for (const sid of [2, 3, 4]) expect(fading.filter((k) => k.sid === sid).length).toBeLessThanOrEqual(DRAWER_STROKES);
  const many = Array.from({ length: 50_000 }, (_, i) => ({ sid: 2 + (i % 4), c: [1, 1, 2, 2] }));
  capKept(many);
  expect(many).toHaveLength(SHARE_STROKES);
  expect(performance.now() - start).toBeLessThan(10_000);
});
