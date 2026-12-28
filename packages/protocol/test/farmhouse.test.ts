import { describe, expect, it } from 'vitest';
import {
  checkPlan,
  derive,
  EMPTY_LAYOUT,
  type Layout,
  MAX_DECOR,
  overlaps,
  planById,
  planRoom,
  plansOf,
  spawnOf,
  TILE,
} from '../src';

const plan = planById('farmhouse', 'v2')!;
const rooms = plan.rooms.map((r) => planRoom(r)!);
const house: Layout = { ...EMPTY_LAYOUT, map: 'v2' };
const built = (): Layout => {
  let id = 0;
  return {
    ...house,
    land: plan.land.map((r) => ({ id: ++id, ...r })),
    rooms: rooms.map((q) => ({ id: ++id, name: q.name, ...q.rect, floor: q.p.floor, wall: q.p.wall })),
    corridors: plan.corridors.map((r) => ({ id: ++id, floor: plan.floor!, ...r })),
    doors: rooms.flatMap((q) => q.doors.map((d) => ({ id: ++id, ...d }))),
  };
};
const check = (layout: Layout, decor: { x: number; y: number }[] = []) =>
  checkPlan(layout, decor, { t: 'room.plan', plan: 'farmhouse' }, MAX_DECOR);

describe('the farmhouse plan', () => {
  it('is offered to map v2 houses only, with its six rooms', () => {
    expect(plansOf('v2').map((p) => p.id)).toContain('farmhouse');
    expect(planById('farmhouse')).toBeUndefined();
    expect(rooms.map((q) => q.p.id).sort()).toEqual([
      'farm-bath',
      'farm-kitchen',
      'farm-living',
      'farm-meeting',
      'farm-office',
      'farm-private',
    ]);
  });

  it('fits on a new house, alone or after the office wing is already placed', () => {
    expect(check(house)).toEqual({ ok: true });
    const wing = planById('office-wing', 'v2')!;
    let id = 0;
    const withWing: Layout = {
      ...house,
      land: wing.land.map((r) => ({ id: ++id, ...r })),
      corridors: wing.corridors.map((r) => ({ id: ++id, floor: 0, ...r })),
      rooms: wing.rooms.map((r) => {
        const q = planRoom(r)!;
        return { id: ++id, name: q.name, ...q.rect, floor: q.p.floor, wall: q.p.wall };
      }),
    };
    expect(check(withWing)).toEqual({ ok: true });
  });

  it('keeps every piece of the design within the house limit', () => {
    const pieces = rooms.reduce((n, q) => n + q.pieces.length, 0);
    // no hung piece is lost to a door of the plan
    expect(pieces).toBe(rooms.reduce((n, q) => n + q.p.pieces.length, 0));
    expect(pieces).toBe(144);
    expect(pieces).toBeLessThanOrEqual(MAX_DECOR);
    expect(
      check(
        house,
        Array.from({ length: MAX_DECOR - pieces + 1 }, () => ({ x: 0, y: 0 })),
      ),
    ).toEqual({
      ok: false,
      reason: 'decor_limit',
    });
  });

  it('cuts all eight doors once each, rooms sharing walls but no floor', () => {
    const lay = built();
    const doors = rooms.flatMap((q) => q.doors);
    expect(doors).toHaveLength(8);
    expect(new Set(doors.map((d) => `${d.x},${d.y}`)).size).toBe(8);
    // the door in the shared wall is seen from both rooms
    const cut = derive(lay).doors.filter((d) => d.manual);
    expect(new Set(cut.map((d) => `${d.x},${d.y}`)).size).toBe(8);
    for (const [i, a] of rooms.entries()) {
      for (const b of rooms.slice(i + 1)) {
        const inner = { x: a.rect.x + 1, y: a.rect.y + 1, w: a.rect.w - 2, h: a.rect.h - 2 };
        expect(overlaps(inner, b.rect)).toBe(false);
      }
    }
  });

  it('brings new arrivals to the yard in front of the house once it stands', () => {
    expect(spawnOf(built())).toEqual(plan.spawn);
    const land = plan.land[0]!;
    expect(plan.spawn!.y).toBeGreaterThan(land.y * TILE);
    expect(plan.spawn!.y).toBeLessThan((land.y + land.h) * TILE);
  });
});
