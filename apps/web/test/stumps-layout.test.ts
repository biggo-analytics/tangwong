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
