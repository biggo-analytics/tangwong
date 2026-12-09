import { describe, expect, it } from 'vitest';
import {
  checkLand,
  checkPlan,
  derive,
  EMPTY_LAYOUT,
  FACE_ROWS,
  FUSE_GAP,
  FUSED_RECT,
  faceOf,
  HOUSE_RECT,
  houseRect,
  type Layout,
  MAX_DECOR,
  PLANS,
  planById,
  planLand,
  planRoom,
  spawnOf,
  TILE,
  UNDER_NEW,
} from '../src';

// The compact-c plan is fused with the under-house into one building: a layout carries `fuse`, and the first house's map is then only
// the building (FUSED_RECT). No other plan does, and v1 never does.

const v2: Layout = { ...EMPTY_LAYOUT, map: 'v2' };
const plan = planById('compact-c', 'v2')!;
const fused: Layout = { ...v2, fuse: true };
const placed = plan.rooms.map((pr) => planRoom(pr)!);
/** The layout once the plan is placed (as the house server stores it). */
const built: Layout = {
  ...fused,
  land: planLand(fused, plan).map((r, i) => ({ id: i + 1, ...r })),
  rooms: placed.map((p, i) => ({ id: i + 1, name: p.name, ...p.rect, floor: 0, wall: 0 })),
  corridors: plan.corridors.map((c, i) => ({ id: i + 1, ...c, floor: plan.floor ?? 0 })),
  doors: placed.flatMap((p) => p.doors).map((r, i) => ({ id: i + 1, ...r })),
};
const tiles = (r: { x: number; y: number; w: number; h: number }) => {
  const out: string[] = [];
  for (let ty = r.y; ty < r.y + r.h; ty++) for (let tx = r.x; tx < r.x + r.w; tx++) out.push(`${tx},${ty}`);
  return out;
};

describe('the first house of a fused layout is only the building', () => {
  it('v1 and a v2 house without a fused plan keep their maps; fuse changes only map v2', () => {
    expect(houseRect({})).toEqual(HOUSE_RECT.v1);
    expect(houseRect({ map: 'v2' })).toEqual(HOUSE_RECT.v2);
    expect(houseRect({ map: 'v2', fuse: true })).toEqual(FUSED_RECT);
    // (a flag on a v1 layout means nothing)
    expect(houseRect({ fuse: true })).toEqual(HOUSE_RECT.v1);
  });
  it('the building is the floor (24 x 15 tiles) with a wall tile left, right and below and the back wall above', () => {
    expect(FUSED_RECT).toEqual({ x: 4, y: 2, w: 26, h: 18 });
    expect(FUSED_RECT.x * TILE + TILE).toBe(UNDER_NEW.x0);
    expect((FUSED_RECT.x + FUSED_RECT.w) * TILE - TILE).toBe(UNDER_NEW.x1);
    expect((FUSED_RECT.y + 2) * TILE).toBe(UNDER_NEW.y0);
    expect((FUSED_RECT.y + FUSED_RECT.h) * TILE - TILE).toBe(UNDER_NEW.y1);
  });
  it('the lawn, yard and stairs are not land any more, and the floor still is', () => {
    const geo = derive(fused);
    for (const [tx, ty] of [
      [10, 25], // the yard
      [31, 10], // the stairs
      [2, 10], // the lawn on the left
      [20, 0], // the strip above the back wall
      [34, 14],
    ] as const)
      expect(geo.isLand(tx, ty), `${tx},${ty}`).toBe(false);
    for (const [tx, ty] of [
      [5, 4],
      [28, 18],
      [20, 10],
      [4, 2], // the walls
      [29, 19],
    ] as const)
      expect(geo.isLand(tx, ty), `${tx},${ty}`).toBe(true);
    // the same tiles are land in a house without the plan
    expect(derive(v2).isLand(10, 25)).toBe(true);
    expect(derive(v2).isLand(31, 10)).toBe(true);
  });
});

describe("only the 'compact-c' plan is fused", () => {
  it('no other plan has the flag, so their houses stay exactly as they are', () => {
    expect(PLANS.filter((p) => p.fuse).map((p) => `${p.id}/${p.map ?? 'v1'}`)).toEqual(['compact-c/v2']);
  });
  it('a plan that is not fused is checked on the layout as it is (v2 house: the whole map)', () => {
    const wing = planById('office-wing', 'v2')!;
    expect(checkPlan(v2, [], { t: 'room.plan', plan: wing.id }, MAX_DECOR)).toEqual({ ok: true });
  });
});

describe('the compact-c plan fused with the under-house', () => {
  it('places on a bare v2 house, and is refused when something of the house stands in its block', () => {
    expect(checkPlan(v2, [], { t: 'room.plan', plan: 'compact-c' }, MAX_DECOR)).toEqual({ ok: true });
    const r = checkPlan(v2, [{ x: 100, y: -30 }], { t: 'room.plan', plan: 'compact-c' }, MAX_DECOR);
    expect(r).toMatchObject({ ok: false });
  });
  it('its land is the block and nothing else: every land tile lies under a room, a room face or a hallway (no empty corner, no walkway)', () => {
    const covered = new Set<string>();
    for (const r of built.rooms) for (const t of [...tiles(r), ...tiles(faceOf(r))]) covered.add(t);
    for (const c of built.corridors) for (const t of tiles(c)) covered.add(t);
    const landTiles = built.land.flatMap(tiles);
    expect(new Set(landTiles).size).toBe(landTiles.length);
    expect(landTiles.filter((t) => !covered.has(t))).toEqual([]);
    // the top right corner of the old bounding box is not land
    expect(landTiles).not.toContain('33,-24');
    expect(landTiles).toContain('33,-18');
  });
  it('its land ends where the under-house wall begins: the lowest faces rest on the back wall, nothing between', () => {
    const bottom = Math.max(...built.land.map((p) => p.y + p.h));
    expect(bottom).toBe(FUSED_RECT.y);
    const lowest = Math.max(...built.rooms.map((r) => r.y + r.h));
    expect(lowest + FACE_ROWS).toBe(FUSED_RECT.y);
    // and the land touches the building along its whole top (so nothing is cut off)
    expect(checkLand({ ...fused, land: [] }, planLand(fused, plan)[0]!)).toEqual({ ok: true });
  });
  it("the office's south door stands over the under-house's entrance, and the hallways reach the wall", () => {
    const office = built.rooms[0]!;
    const door = derive(built).autoDoors.find((d) => d.room === office.id && d.side === 's')!;
    expect(door).toBeTruthy();
    expect(door.px).toBeGreaterThanOrEqual(FUSE_GAP[0]);
    expect(door.px + door.w * TILE).toBeLessThanOrEqual(FUSE_GAP[1]);
    expect(FUSE_GAP[0] % TILE === 0 && FUSE_GAP[1] % TILE === 0).toBe(true);
    for (const c of built.corridors) expect(c.y + c.h).toBe(FUSED_RECT.y);
  });
  it('the office also has an east door, so the right hallway is joined without the walkway', () => {
    const office = built.rooms[0]!;
    const sides = derive(built)
      .autoDoors.filter((d) => d.room === office.id)
      .map((d) => d.side)
      .sort();
    expect(sides).toEqual(['e', 's', 'w']);
  });
  it('new arrivals stand inside the building, on its floor and in front of the entrance', () => {
    const lay: Layout = { ...built, rooms: built.rooms };
    const sp = spawnOf(lay);
    expect(sp).toEqual(plan.spawn);
    expect(sp.x).toBeGreaterThanOrEqual(UNDER_NEW.x0);
    expect(sp.x).toBeLessThan(UNDER_NEW.x1);
    expect(sp.y).toBeGreaterThan(UNDER_NEW.y0);
    expect(sp.y).toBeLessThan(UNDER_NEW.y1);
    expect(derive(lay).isLand(Math.floor(sp.x / TILE), Math.floor(sp.y / TILE))).toBe(true);
  });
});

describe('land someone bought is never cut off by a fused plan', () => {
  const plan = 'compact-c';
  it("a plot on the old map's east edge (not touching the building) would hang in the air: the plan is refused with land_cut", () => {
    const lay: Layout = { ...v2, land: [{ id: 1, x: 37, y: 4, w: 8, h: 10 }] };
    expect(checkPlan(lay, [], { t: 'room.plan', plan }, MAX_DECOR)).toEqual({ ok: false, reason: 'land_cut' });
  });
  it('a plot on the south edge or the west edge too', () => {
    for (const land of [
      { id: 1, x: 5, y: 28, w: 10, h: 6 },
      { id: 1, x: -8, y: 5, w: 8, h: 10 },
    ])
      expect(checkPlan({ ...v2, land: [land] }, [], { t: 'room.plan', plan }, MAX_DECOR)).toEqual({
        ok: false,
        reason: 'land_cut',
      });
  });
  it('a plot that is already cut off stays no reason to refuse; a plot that hangs on the block or on the building is fine', () => {
    // above the house top edge, where the block will be: the plan adds its land around it
    const above: Layout = { ...v2, land: [{ id: 1, x: 0, y: -30, w: 37, h: 30 }] };
    expect(checkPlan(above, [], { t: 'room.plan', plan }, MAX_DECOR)).toEqual({ ok: true });
  });
});
