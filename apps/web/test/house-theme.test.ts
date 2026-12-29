import { HOUSE_THEMES, type HouseTheme } from '@tangwong/protocol';
import { afterEach, describe, expect, it, vi } from 'vitest';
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

  it('lays the pack grass and its tufts under the default theme only, once its pictures are in', () => {
    const sheet = {} as HTMLImageElement;
    const draw = (id: HouseTheme) => {
      const drawImage = vi.fn();
      const fillRect = vi.fn();
      const g = { drawImage, fillRect } as unknown as CanvasRenderingContext2D;
      A.lawn(g, A.mulberry32(1), 0, 0, 320, 320, FINISHES[id], sheet);
      return { drawImage, fillRect };
    };
    for (const id of HOUSE_THEMES) {
      const { drawImage, fillRect } = draw(id);
      if (id !== 'classic') {
        expect(drawImage).not.toHaveBeenCalled();
        expect(fillRect.mock.calls.length).toBeGreaterThan(1);
        continue;
      }
      // one flat fill, then 16 px cells of the sheet on the tile grid: the tufted tile and several tufts
      expect(fillRect).toHaveBeenCalledTimes(1);
      const cells = drawImage.mock.calls.map((c) => c[1] / 16);
      expect(cells.filter((c) => c === 0).length).toBeGreaterThan(50);
      expect(new Set(cells.filter((c) => c > 0)).size).toBeGreaterThan(5);
      expect(Math.max(...cells)).toBeLessThan(12);
      for (const c of drawImage.mock.calls) expect([c[5] % 16, c[6] % 16]).toEqual([0, 0]);
      // the same tile always looks the same
      expect(draw(id).drawImage.mock.calls).toEqual(drawImage.mock.calls);
    }
  });

  it('draws the lawn in code while the pack pictures are not loaded', () => {
    const drawImage = vi.fn();
    const fillRect = vi.fn();
    A.lawn({ drawImage, fillRect } as unknown as CanvasRenderingContext2D, A.mulberry32(1), 0, 0, 64, 64);
    expect(drawImage).not.toHaveBeenCalled();
    expect(fillRect).toHaveBeenCalled();
    expect(A.lawnColor()).toBe(FINISHES.classic.grass.base);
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
