import { describe, expect, it } from 'vitest';
import {
  checkLand,
  checkLandDel,
  derive,
  EMPTY_LAYOUT,
  HOUSE_RECT,
  houseRect,
  type Layout,
  landRows,
  legacySet,
  MAP_LATEST,
  mapOf,
  PLANS,
  plansOf,
  plotsJoined,
  STARTERS,
  spawnOf,
  starterPlan,
  TILE,
} from '../src';

const v3: Layout = { ...EMPTY_LAYOUT, map: 'v3' };
const plot = (id: number, x: number, y: number, w: number, h: number) => ({ id, x, y, w, h });

describe('map v3: a house with no first house (ADR 0048)', () => {
  it('is a map version of its own, and old values still mean what they did', () => {
    expect(mapOf('v3')).toBe('v3');
    expect(mapOf('v2')).toBe('v2');
    expect(mapOf('v1')).toBe('v1');
    expect(mapOf('v4')).toBe('v1');
    // the house a migration makes first is still v2: create() turns it into v3 once it has the owner's choice
    expect(MAP_LATEST).toBe('v2');
  });

  it('has no first house: an empty rectangle, no furniture, and bounds that are only its land', () => {
    expect(HOUSE_RECT.v3).toEqual({ x: 0, y: 0, w: 0, h: 0 });
    expect(houseRect(v3)).toEqual(HOUSE_RECT.v3);
    expect(legacySet('v3')).toEqual({ first: [], games: [], all: [] });
    const land = { ...v3, land: [plot(1, 10, 30, 8, 6)] };
    const d = derive(land);
    expect(d.bounds).toEqual({ x0: 10 * TILE, y0: 30 * TILE, x1: 18 * TILE, y1: 36 * TILE });
    expect(d.isLand(0, 0)).toBe(false);
    expect(d.isLand(10, 30)).toBe(true);
    expect(derive(v3).bounds).toEqual({ x0: 0, y0: 0, x1: 0, y1: 0 });
    // the same land on a v2 house still has the under-house
    expect(derive({ ...land, map: 'v2' }).isLand(0, 0)).toBe(true);
  });

  it('lets a plot cross the origin unless it overlaps actual land', () => {
    const across = { x: -2, y: -2, w: 4, h: 4 };
    expect(checkLand(v3, across)).toEqual({ ok: true });
    expect(checkLand({ ...v3, land: [plot(1, 2, -2, 4, 4)] }, across)).toEqual({ ok: true });
    expect(checkLand({ ...v3, land: [plot(1, 1, -2, 4, 4)] }, across)).toEqual({ ok: false, reason: 'overlap' });
    expect(checkLand({ ...v3, map: 'v2' }, across)).toEqual({ ok: false, reason: 'overlap' });
  });

  it('lets the first plot go anywhere, and every other one must touch land that is there', () => {
    expect(checkLand(v3, { x: 40, y: -20, w: 4, h: 4 })).toEqual({ ok: true });
    const one = { ...v3, land: [plot(1, 40, -20, 4, 4)] };
    expect(checkLand(one, { x: 44, y: -20, w: 4, h: 4 })).toEqual({ ok: true });
    expect(checkLand(one, { x: 0, y: 0, w: 4, h: 4 })).toEqual({ ok: false, reason: 'not_connected' });
    // a v2 house still needs its first plot to touch the under-house
    expect(checkLand({ ...v3, map: 'v2' }, { x: 40, y: -20, w: 4, h: 4 })).toEqual({
      ok: false,
      reason: 'not_connected',
    });
  });

  it('holds together by its plots alone: the land that is left must still touch', () => {
    const l: Layout = { ...v3, land: [plot(1, 0, 0, 4, 4), plot(2, 4, 0, 4, 4), plot(3, 8, 0, 4, 4)] };
    expect(landRows(l)).toHaveLength(3);
    expect(landRows({ ...l, map: 'v2' })).toHaveLength(4);
    expect([...plotsJoined(l)]).toEqual([1, 2, 3]);
    expect(checkLandDel(l, 3, [])).toEqual({ ok: true });
    expect(checkLandDel(l, 2, [])).toEqual({ ok: false, reason: 'would_split' });
    expect(checkLandDel(l, 1, [])).toEqual({ ok: true });
  });

  it('has its own list of plans: the same five, none fused, each on land of its own', () => {
    expect(plansOf('v3').map((p) => p.id)).toEqual(plansOf('v2').map((p) => p.id));
    for (const id of STARTERS) {
      const plan = starterPlan(id);
      expect(plan.map).toBe('v3');
      expect(plan.fuse).toBeFalsy();
      expect(plan.spawn).toBeDefined();
    }
    // the v1 plan and the v2 ones are as they were
    expect(PLANS.filter((p) => !p.map).map((p) => p.id)).toEqual(['office-wing']);
    expect(starterPlan('compact-c', 'v2').fuse).toBe(true);
  });

  it('puts people on the middle of the first plot when its plan is gone, and in the old place for the other maps', () => {
    const l: Layout = { ...v3, land: [plot(1, 10, 20, 4, 6)] };
    expect(spawnOf(l)).toEqual({ x: 12 * TILE, y: 23 * TILE });
    expect(spawnOf(v3)).toEqual({ x: 0, y: 0 });
    expect(spawnOf({ ...EMPTY_LAYOUT, rooms: [] })).toEqual({ x: 344, y: 404 });
  });
});
