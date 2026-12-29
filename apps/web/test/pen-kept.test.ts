import { PEN_STAY_POINTS } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import {
  addPoints,
  capKept,
  DRAWER_STROKES,
  eraseKept,
  forgetKept,
  type KeptInk,
  keepSharers,
  keepStroke,
  SHARE_POINTS,
  SHARE_STROKES,
  STROKE_POINTS,
} from '../src/lib/pen-kept';

const line = (points: number) => new Array<number>(points * 2).fill(1);
const stroke = (sid: number, id: number, points: number) => ({ sid, id, c: line(points), stay: true });
const points = (list: { sid: number; c: number[] }[], sid?: number) =>
  list.reduce((n, k) => n + (sid === undefined || k.sid === sid ? k.c.length / 2 : 0), 0);

it('ignores the points of a stroke past its limit, without starting another', () => {
  const map: KeptInk = new Map();
  for (let i = 0; i < 200; i++) keepStroke(map, { sid: 2, at: 1, id: 7, c: line(40) });
  keepStroke(map, { sid: 2, at: 1, id: 7, c: line(1), end: true });
  expect(map.get(1)).toHaveLength(1);
  expect(points(map.get(1)!)).toBe(STROKE_POINTS);
  expect(map.get(1)![0]!.ended).toBe(true);
  expect(addPoints(line(STROKE_POINTS), [1, 2])).toBe(0);
});

it('evicts the oldest lines of the drawer who is over their allowance, and no one else', () => {
  const list = [
    stroke(3, 1, 10),
    stroke(2, 1, STROKE_POINTS),
    stroke(2, 2, STROKE_POINTS),
    stroke(2, 3, STROKE_POINTS),
  ];
  capKept(list);
  expect(list.map((k) => [k.sid, k.id])).toEqual([
    [3, 1],
    [2, 2],
    [2, 3],
  ]);
  expect(points(list, 2)).toBeLessThanOrEqual(PEN_STAY_POINTS);
  const many = [stroke(3, 0, 1), ...Array.from({ length: DRAWER_STROKES + 5 }, (_, i) => stroke(2, i, 1))];
  capKept(many);
  expect(many).toHaveLength(DRAWER_STROKES + 1);
  expect(many[0]!.sid).toBe(3);
  expect(many[1]!.id).toBe(5);
});

it('holds a whole share to a ceiling, taking from the heaviest drawer first; fading ink does not count', () => {
  const list = [
    stroke(2, 1, 100),
    ...[3, 4, 5].flatMap((sid) => [stroke(sid, 1, 4000), stroke(sid, 2, 4000)]),
    ...[6].flatMap((sid) => [stroke(sid, 1, 4000), stroke(sid, 2, 4000), stroke(sid, 3, 1000)]),
    { ...stroke(7, 1, 9000), stay: false },
  ];
  capKept(list);
  expect(points(list.filter((k) => k.stay))).toBeLessThanOrEqual(SHARE_POINTS);
  // 6 was the heaviest: only their oldest line went
  expect(list.filter((k) => k.sid === 6).map((k) => k.id)).toEqual([2, 3]);
  expect(points(list, 2)).toBe(100);
  expect(points(list, 7)).toBe(9000);
  const small = Array.from({ length: SHARE_STROKES + 1 }, (_, i) => stroke(2 + (i % 4), i, 1));
  capKept(small);
  expect(small).toHaveLength(SHARE_STROKES);
});

it('erases by drawer, by departure and when drawing is closed', () => {
  const map: KeptInk = new Map();
  for (const sid of [1, 2, 3]) keepStroke(map, { sid, at: 1, id: 1, c: [1, 1] });
  const who = () => map.get(1)!.map((k) => k.sid);
  eraseKept(map, 1, 2);
  expect(who()).toEqual([1, 3]);
  keepSharers(map, 1);
  expect(who()).toEqual([1]);
  forgetKept(map, 1);
  expect(map.has(1)).toBe(false);
});
