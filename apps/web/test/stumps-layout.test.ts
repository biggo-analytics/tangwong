import { expect, it } from 'vitest';
import { LAYOUTS, SCENE_W, sceneScale } from '../src/games/stumps/layout';
import { stumpsLines, stumpsSummary } from '../src/games/stumps/rules';

it('stumps: the scene scales by whole numbers from 360 px and fits the width below that', () => {
  expect(sceneScale(380)).toBe(2);
  expect(sceneScale(540)).toBe(3);
  expect(sceneScale(720)).toBe(4);
  expect(sceneScale(1400)).toBe(4);
  expect(sceneScale(270)).toBeCloseTo(1.5);
  expect(sceneScale(SCENE_W * 2 - 1)).toBeLessThan(2);
});

it('stumps: the scene never grows taller than the share of the screen it is given', () => {
  // a phone 380 x 700 gives it 420 px: 264 px tall scene fits at 1.5x, not 2x, so the bottom seat stays on screen
  expect(sceneScale(380, 264, 420)).toBe(1.5);
  expect(sceneScale(380, 248, 420)).toBe(1.5);
  expect(sceneScale(1280, 264, 4000)).toBe(4);
  expect(sceneScale(380, 264, 200)).toBeCloseTo(200 / 264);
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
import { beforeStump, flightsOf, TOKEN, tokenSpots } from '../src/games/stumps/Cards';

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
