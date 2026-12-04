import { describe, expect, it } from 'vitest';
import {
  checkLand,
  derive,
  EMPTY_LAYOUT,
  HOUSE_RECT,
  houseRect,
  type Layout,
  LEGACY,
  LEGACY_ALL,
  LEGACY_MAP2_V1,
  LEGACY_MAP2_V2,
  LEGACY_V1,
  LEGACY_V2,
  legacySet,
  MAP_LATEST,
  MAP_SPAWN,
  MAP_V1,
  mapOf,
} from '../src';

describe('map versions', () => {
  it('a house without a version has the old map, and a new house has the newest', () => {
    expect(MAP_V1).toBe('v1');
    expect(MAP_LATEST).toBe('v2');
    for (const x of [undefined, null, '', 'v1', 'v3', 2, {}]) expect(mapOf(x), String(x)).toBe('v1');
    expect(mapOf('v2')).toBe('v2');
  });

  it('v1 is exactly what shipped: the same lists and the same land', () => {
    expect(legacySet('v1').first).toBe(LEGACY_V1);
    expect(legacySet('v1').games).toBe(LEGACY_V2);
    expect(legacySet(undefined).all).toEqual(LEGACY_ALL);
    expect(legacySet('whatever').all).toEqual(LEGACY_ALL);
    expect(houseRect(EMPTY_LAYOUT)).toBe(LEGACY);
    expect(LEGACY).toEqual({ x: 0, y: 0, w: 59, h: 28 });
    expect(derive(EMPTY_LAYOUT).bounds).toEqual({ x0: 0, y0: 0, x1: 944, y1: 448 });
    expect(MAP_SPAWN.v1).toEqual({ x: 344, y: 404 });
    // the first game spots are the ones the old art.js drew
    expect(LEGACY_V2.map((p) => [p.item, p.x, p.y])).toEqual([
      ['legacy-xo-set', 299, 304],
      ['legacy-pok-set', 127, 195],
      ['legacy-dummy-set', 303, 156],
      ['legacy-fan', 237, 133],
      ['legacy-fan', 565, 105],
    ]);
  });

  it('v2 has its own two lists, with every game set and no clothes line or motorbikes', () => {
    expect(legacySet('v2').first).toBe(LEGACY_MAP2_V1);
    expect(legacySet('v2').games).toBe(LEGACY_MAP2_V2);
    expect(legacySet('v2').all).toHaveLength(LEGACY_MAP2_V1.length + LEGACY_MAP2_V2.length);
    expect(LEGACY_MAP2_V2.filter((p) => p.game).map((p) => [p.game, p.ensure ?? null])).toEqual([
      ['xo', 'xo-1'],
      ['pokdeng', null],
      ['dummy', null],
      ['spy', 'spy-1'],
      ['hos', 'hos-1'],
      ['makruk', 'mkr-1'],
      ['chess', 'chs-1'],
    ]);
    const items = LEGACY_MAP2_V1.map((p) => p.item);
    expect(items).not.toContain('legacy-clothesline');
    expect(items).not.toContain('legacy-bike-red');
    const spots = legacySet('v2').all.map((p) => `${p.x},${p.y}`);
    expect(new Set(spots).size).toBe(spots.length);
  });

  it('v2 land is the 37 x 28 tiles of the smaller house: plots may start where the meeting room was', () => {
    expect(HOUSE_RECT.v2).toEqual({ x: 0, y: 0, w: 37, h: 28 });
    const v2: Layout = { ...EMPTY_LAYOUT, map: 'v2' };
    expect(derive(v2).bounds).toEqual({ x0: 0, y0: 0, x1: 592, y1: 448 });
    expect(derive(v2).isLand(40, 10)).toBe(false);
    expect(derive(EMPTY_LAYOUT).isLand(40, 10)).toBe(true);
    const plot = { x: 37, y: 4, w: 6, h: 6 };
    expect(checkLand(v2, plot).ok).toBe(true);
    expect(checkLand(EMPTY_LAYOUT, plot)).toMatchObject({ ok: false, reason: 'overlap' });
    // a plot that touches the old house's far edge is joined in v1 only
    const far = { x: 59, y: 4, w: 6, h: 6 };
    expect(checkLand(EMPTY_LAYOUT, far).ok).toBe(true);
    expect(checkLand(v2, far)).toMatchObject({ ok: false, reason: 'not_connected' });
  });

  it('v2 people arrive inside the house, just under the entrance (x 384..432 in its back wall)', () => {
    const { x, y } = MAP_SPAWN.v2;
    expect(x).toBeGreaterThanOrEqual(384);
    expect(x).toBeLessThan(432);
    expect(y).toBeGreaterThan(64);
    expect(y).toBeLessThan(320);
  });
});
