import { HOUSE_THEMES, type HouseTheme } from '@tangwong/protocol';
import { afterEach, describe, expect, it } from 'vitest';
import * as A from '../src/art/art.js';
import { FINISHES } from '../src/art/themes';

afterEach(() => {
  A.useTheme('classic');
  A.useMap('v1');
});

function lawn(sample?: HouseTheme) {
  const pixels: string[] = [];
  A.grass((_x, _y, _w, _h, c) => pixels.push(c), A.mulberry32(12), 0, 0, 128, 128, sample && FINISHES[sample].grass);
  return pixels;
}

describe('house finishes', () => {
  it('uses real tiles and a separate preview palette without changing the live map', () => {
    const original = lawn();
    for (const id of HOUSE_THEMES) {
      const { floor, wall, grass } = FINISHES[id];
      expect(floor.flat).toMatch(/^#[0-9a-f]{6}$/i);
      expect(wall.flat).toMatch(/^#[0-9a-f]{6}$/i);
      expect(lawn(id)[0]).toBe(grass.base);
      expect(lawn()).toEqual(original);
    }
  });

  it('changes only the cached picture and restores the original across map versions', () => {
    const original = lawn();
    for (const [version, fused] of [
      ['v1', false],
      ['v2', false],
      ['v2', true],
    ] as const) {
      A.useMap(version, fused);
      const solids = structuredClone(A.SOLIDS);
      const spots = structuredClone(A.SPOTS);
      const picture = A.STATIC;
      for (const id of ['forest', 'coast', 'blossom', 'classic'] as const) {
        expect(A.useTheme(id)).toBe(true);
        expect(A.useTheme(id)).toBe(false);
        expect(A.finish).toBe(FINISHES[id]);
        expect(lawn()).toEqual(lawn(id));
        expect(A.STATIC).toBe(picture);
        expect(A.SOLIDS).toEqual(solids);
        expect(A.SPOTS).toEqual(spots);
      }
      expect(lawn()).toEqual(original);
    }
  });
});
