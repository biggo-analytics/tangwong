import { expect, it } from 'vitest';
import { LAYOUTS, SCENE_W, sceneScale } from '../src/games/stumps/layout';
import { stumpsLines, stumpsSummary } from '../src/games/stumps/rules';

it('stumps: the scene takes the largest step that fits the room it has', () => {
  expect(sceneScale(355, 700, 272)).toBeCloseTo(1.95); // a phone fits to its width
  expect(sceneScale(1000, 800, 272)).toBe(2.5); // from 2.5x a half step
  expect(sceneScale(1400, 1200, 272)).toBe(4);
  expect(sceneScale(2400, 2400, 272)).toBe(6);
  expect(sceneScale(150, 500, 272)).toBeCloseTo(0.8); // under 1x it just fits
});

it('stumps: every table size has a seat for each player, one stump fewer than players, all inside the scene', () => {
  for (const n of [3, 4, 5, 6]) {
    const l = LAYOUTS[n]!;
    expect(l.slots).toHaveLength(n);
    expect(l.stumps).toHaveLength(n - 1);
    for (const s of l.slots) {
      expect(s.x).toBeGreaterThanOrEqual(0);
      expect(s.x + 16).toBeLessThanOrEqual(SCENE_W);
      expect(s.by).toBeLessThanOrEqual(l.h);
    }
    for (const [x, y] of l.stumps) {
      expect(x).toBeGreaterThan(0);
      expect(y).toBeLessThanOrEqual(l.h);
    }
  }
});

it('stumps: the rules text names the time to choose', () => {
  expect(stumpsLines({ seconds: 0 })).toEqual([['เวลาเลือกต่อรอบ', 'ไม่จำกัดเวลา']]);
  expect(stumpsSummary({ seconds: 15 })).toContain('15 วินาที');
});

import type { StumpsReveal } from '@tangwong/games';
import { beforeStump, bubbleLines, flightsOf, TOKEN, tokenSpots } from '../src/games/stumps/Cards';

const reveal = (choices: StumpsReveal['choices']): StumpsReveal => ({
  turn: 1,
  choices,
  stumps: [],
  steals: [],
  stored: [],
  rested: [],
  added: [],
});

it('stumps: tokens of people who picked the same stump line up in a row, a steal goes by the victim, a store by my burrow', () => {
  const l = LAYOUTS[4]!;
  const spots = tokenSpots(
    reveal([{ k: 'stump', n: 0 }, { k: 'stump', n: 0 }, { k: 'steal', n: 0 }, { k: 'store' }]),
    l,
    (seat) => seat,
    2,
  );
  expect(spots.map((s) => s.kind)).toEqual(['stump', 'stump', 'steal', 'store']);
  expect(spots[1]!.x - spots[0]!.x).toBeGreaterThanOrEqual(TOKEN);
  expect(spots[1]!.y).toBe(spots[0]!.y);
  // beside the victim's (seat 0) character, not on it
  expect(spots[2]!.x).toBeGreaterThan(l.slots[0]!.x * 2 + 16);
  // beside my own burrow (seat 3 here)
  expect(spots[3]!.x).toBeGreaterThan(l.slots[3]!.bx * 2);
});

it('stumps: a stump shows what it held before the round, and every piece of a pile flies', () => {
  expect(beforeStump([1, 0, 0, 0], [2, 1, 0, 0], [0, 0, 3, 0])).toEqual([3, 1, -3, 0]);
  expect(beforeStump([2, 0, 0, 0], null, undefined)).toEqual([2, 0, 0, 0]);
  const fl = flightsOf([2, 0, 1, 9], [0, 0], [5, 5]);
  expect(fl.map((f) => f.k)).toEqual([0, 0, 2, 3, 3, 3, 3, 3, 3, 3, 3, 3]);
});

it('stumps: the speech bubbles tell each person what happened to them', () => {
  const name = (s: number) => ['ก', 'ข', 'ค'][s]!;
  const r: StumpsReveal = {
    turn: 1,
    choices: [{ k: 'stump', n: 1 }, { k: 'steal', n: 2 }, { k: 'stump', n: 0 }, null],
    stumps: [
      { by: [2], took: [1, 1, 0, 0] },
      { by: [0], took: [3, 0, 0, 0] },
    ],
    steals: [{ thief: 1, target: 2, got: [0, 1, 0, 1], why: 'ok' }],
    stored: [],
    rested: [3],
    added: [],
  };
  expect(bubbleLines(r, 0, name)).toEqual(['ได้ 3 ลูกจากตอ 2']);
  expect(bubbleLines(r, 1, name)).toEqual(['ขโมย ค ได้ 2']);
  expect(bubbleLines(r, 2, name)).toEqual(['ได้ 2 ลูกจากตอ 1', 'โดนขโมย −2']);
  expect(bubbleLines(r, 3, name)).toEqual(['พักรอบนี้']);
  const clash: StumpsReveal = {
    ...r,
    stumps: [
      { by: [0, 2], took: null },
      { by: [], took: null },
    ],
    steals: [],
  };
  expect(bubbleLines({ ...clash, choices: [{ k: 'stump', n: 0 }, null, null, null] }, 0, name)).toEqual(['ชนกัน ไม่ได้']);
  expect(bubbleLines({ ...r, choices: [{ k: 'store' }, null, null, null] }, 0, name)).toEqual(['เก็บเข้าโพรง']);
});
