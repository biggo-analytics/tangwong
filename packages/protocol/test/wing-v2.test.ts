import { describe, expect, it } from 'vitest';
import {
  checkPlan,
  derive,
  EMPTY_LAYOUT,
  hasWing,
  houseRect,
  type Layout,
  MAP_SPAWN,
  MAX_DECOR,
  overlaps,
  PLANS,
  planById,
  planLand,
  planRoom,
  plansOf,
  spawnOf,
  TILE,
  WING_SPAWN,
} from '../src';

const v2 = planById('office-wing', 'v2')!;
const v1 = planById('office-wing')!;
const empty2: Layout = { ...EMPTY_LAYOUT, map: 'v2' };
const rooms = v2.rooms.map((r) => planRoom(r)!);
const built = (): Layout => {
  let id = 0;
  return {
    ...empty2,
    ver: 1,
    land: v2.land.map((r) => ({ id: ++id, ...r })),
    rooms: rooms.map((q) => ({
      id: ++id,
      name: q.name,
      ...q.rect,
      floor: q.p.floor,
      wall: q.p.wall,
      ...(q.p.meeting ? { meet: true } : {}),
    })),
    corridors: v2.corridors.map((r) => ({ id: ++id, floor: 0, ...r })),
    doors: rooms.flatMap((q) => q.doors.map((d) => ({ id: ++id, ...d }))),
    walls: rooms.flatMap((q) => q.walls.map((w) => ({ id: ++id, ...w }))),
  };
};

describe('the office wing on a map v2 house (layout4)', () => {
  it('is its own plan under the same id: v1 keeps the plan it had, each map lists one', () => {
    // (the compact-* plans are mockups beside the two real ones; the farmhouse and space plans are themes of their own)
    expect(
      PLANS.filter((p) => !p.id.startsWith('compact') && p.id !== 'farmhouse' && p.id !== 'space' && p.map !== 'v3'),
    ).toHaveLength(2);
    expect(v1).not.toBe(v2);
    expect(v1.map).toBeUndefined();
    expect(plansOf('v1')).toEqual([v1]);
    expect(
      plansOf('v2').filter((p) => !p.id.startsWith('compact') && p.id !== 'farmhouse' && p.id !== 'space'),
    ).toEqual([v2]);
    expect(v1.rooms[0]).toMatchObject({ prefab: 'office-8', x: 61, y: 8 });
  });

  it('puts the rooms at the approved positions', () => {
    const at = (id: string) => v2.rooms.filter((r) => r.prefab === id).map((r) => [r.x, r.y]);
    expect(at('office-8')).toEqual([[1, -18]]);
    expect(at('meeting')).toEqual([[22, -18]]);
    expect(at('pantry')).toEqual([[-18, 2]]);
    expect(at('bath')).toEqual([[41, 2]]);
    expect(v2.rooms.filter((r) => r.prefab === 'private-work').map((r) => [r.x, r.y])).toEqual([
      [-15, -32],
      [-4, -32],
      [7, -32],
      [18, -32],
      [29, -32],
      [40, -32],
      [-15, -18],
      [41, -18],
    ]);
    // pantry door on its east wall, bath door on its west wall
    const pantry = rooms.find((q) => q.p.id === 'pantry')!;
    const bath = rooms.find((q) => q.p.id === 'bath')!;
    expect(pantry.doors[0]!.x).toBe(pantry.rect.x + pantry.rect.w - 1);
    expect(bath.doors[0]!.x).toBe(bath.rect.x);
    // the corridor on the house's top edge
    expect(v2.corridors.filter((c) => c.y === -4 && c.h === 4).map((c) => c.x + c.w)).toContain(37);
  });

  it('is placed on a bare v2 house, never over the house, and the meeting room is a meeting room', () => {
    expect(checkPlan(empty2, [], { t: 'room.plan', plan: 'office-wing' }, MAX_DECOR)).toEqual({ ok: true });
    for (const r of [...v2.land, ...v2.corridors, ...rooms.map((q) => q.rect)])
      expect(overlaps(r, houseRect(empty2))).toBe(false);
    expect(planLand(empty2, v2)).toHaveLength(v2.land.length);
    expect(rooms.find((q) => q.p.id === 'meeting')!.p.meeting).toBe(true);
  });

  it('opens every room onto a corridor: each door is cut and its outside tile is a corridor', () => {
    const lay = built();
    const d = derive(lay);
    for (const q of rooms) {
      const door = q.doors[0]!;
      expect(d.doors.some((o) => o.room === lay.rooms.find((r) => r.x === q.rect.x && r.y === q.rect.y)!.id)).toBe(
        true,
      );
      const outside =
        door.x === q.rect.x
          ? { x: door.x - 1, y: door.y, w: 1, h: door.h }
          : door.x + door.w === q.rect.x + q.rect.w
            ? { x: door.x + door.w, y: door.y, w: 1, h: door.h }
            : door.y === q.rect.y
              ? { x: door.x, y: door.y - 1, w: door.w, h: 1 }
              : { x: door.x, y: door.y + door.h, w: door.w, h: 1 };
      expect(v2.corridors.some((c) => overlaps(outside, c))).toBe(true);
    }
  });

  it('can be placed again after its rooms were deleted and their doors were left behind', () => {
    const b = built();
    const left: Layout = { ...b, rooms: [], corridors: [], walls: [] };
    expect(checkPlan(left, [], { t: 'room.plan', plan: 'office-wing' }, MAX_DECOR)).toEqual({ ok: true });
  });

  it('refuses a v1 plan id lookup for a v1 layout that has no map field (v1 stays the old plan)', () => {
    // a v1 layout (no map) places the old plan, which sits east of the 59-wide house
    expect(checkPlan(EMPTY_LAYOUT, [], { t: 'room.plan', plan: 'office-wing' }, MAX_DECOR)).toEqual({ ok: true });
    expect(planLand(EMPTY_LAYOUT, v1)[0]).toMatchObject({ x: 59 });
  });
});

describe('where new arrivals stand in a v2 house', () => {
  it('is the wing junction (336, -24) once the wing is placed, and the map spawn without it', () => {
    expect(WING_SPAWN).toEqual({ x: 336, y: -24 });
    expect(hasWing(empty2)).toBe(false);
    expect(spawnOf(empty2)).toEqual(MAP_SPAWN.v2);
    expect(hasWing(built())).toBe(true);
    expect(spawnOf(built())).toEqual({ x: 336, y: -24 });
    // a v1 house is never moved, even with the same rooms
    expect(spawnOf({ ...built(), map: undefined })).toEqual(MAP_SPAWN.v1);
  });

  it('stands on open ground: land, a corridor, no room or wall', () => {
    const lay = built();
    const tx = Math.floor(WING_SPAWN.x / TILE);
    const ty = Math.floor(WING_SPAWN.y / TILE);
    const tile = { x: tx, y: ty, w: 1, h: 1 };
    expect(lay.land.some((r) => overlaps(tile, r))).toBe(true);
    expect(lay.corridors.some((c) => overlaps(tile, c))).toBe(true);
    expect(lay.rooms.some((r) => overlaps(tile, r))).toBe(false);
    // the whole 10 x 4 px box of a person there is free of the derived solids
    const d = derive(lay);
    const box = { l: WING_SPAWN.x - 5, t: WING_SPAWN.y - 4, w: 10, h: 4 };
    expect(
      d.solids.some((s) => box.l < s[0] + s[2] && box.l + box.w > s[0] && box.t < s[1] + s[3] && box.t + box.h > s[1]),
    ).toBe(false);
  });
});
