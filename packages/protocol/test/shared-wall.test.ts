import { describe, expect, it } from 'vitest';
import {
  checkPlan,
  checkRoom,
  derive,
  EMPTY_LAYOUT,
  faceOf,
  type Layout,
  MAX_DECOR,
  planById,
  planRoom,
  sharedWall,
  spawnOf,
  TILE,
  toggleDoor,
} from '../src';

const land = (w = 60, h = 60): Layout => ({
  ...EMPTY_LAYOUT,
  map: 'v2',
  land: [{ id: 1, x: 0, y: -h, w, h }],
});
const room = (id: number, x: number, y: number, w: number, h: number) => ({
  id,
  name: `r${id}`,
  x,
  y,
  w,
  h,
  floor: 0,
  wall: 0,
});
const A = { x: 10, y: -30, w: 8, h: 7 };

describe('sharedWall: rooms may overlap only along one whole wall line', () => {
  it('side by side: the last wall column of one is the first wall column of the other', () => {
    expect(sharedWall(A, { x: 17, y: -30, w: 8, h: 7 })).toMatchObject({
      dir: 'v',
      rect: { x: 17, y: -30, w: 1, h: 7 },
    });
    expect(sharedWall(A, { x: 17, y: -28, w: 8, h: 9 })).toMatchObject({
      dir: 'v',
      rect: { x: 17, y: -28, w: 1, h: 5 },
    });
    // two columns, a floor, or a shorter line than a corner and a doorway are not a shared wall
    expect(sharedWall(A, { x: 16, y: -30, w: 8, h: 7 })).toBeNull();
    expect(sharedWall(A, { x: 14, y: -30, w: 8, h: 7 })).toBeNull();
    expect(sharedWall(A, { x: 17, y: -25, w: 8, h: 7 })).toBeNull();
  });
  it('stacked: the bottom wall row of the upper room is the top wall row of the lower room', () => {
    const lower = { x: 10, y: -24, w: 8, h: 7 };
    expect(sharedWall(A, lower)).toMatchObject({ dir: 'h', up: 'a', rect: { x: 10, y: -24, w: 8, h: 1 } });
    expect(sharedWall(lower, A)).toMatchObject({ dir: 'h', up: 'b' });
    expect(sharedWall(A, { x: 10, y: -25, w: 8, h: 7 })).toBeNull();
    expect(sharedWall(A, { x: 15, y: -24, w: 8, h: 7 })).toBeNull(); // only 3 tiles in common
  });
  it('four rooms meeting: opposite corners share their one tile', () => {
    const nw = { x: 0, y: 0, w: 8, h: 7 };
    const ne = { x: 7, y: 0, w: 8, h: 7 };
    const sw = { x: 0, y: 6, w: 8, h: 7 };
    const se = { x: 7, y: 6, w: 8, h: 7 };
    expect(sharedWall(nw, se)).toMatchObject({ dir: 'c', rect: { x: 7, y: 6, w: 1, h: 1 } });
    expect(sharedWall(ne, sw)).toMatchObject({ dir: 'c' });
    for (const [a, b] of [
      [nw, ne],
      [nw, sw],
      [ne, se],
      [sw, se],
    ] as const)
      expect(sharedWall(a, b)).not.toBeNull();
    // a corner that is not the opposite corner of the other room is not allowed
    expect(sharedWall(nw, { x: 7, y: 5, w: 8, h: 7 })).toBeNull();
  });
});

describe('checkRoom with shared walls', () => {
  const base = { ...land(), rooms: [room(1, A.x, A.y, A.w, A.h)] };
  it('lets a map v2 room share a whole wall line, also when its face would fall on the neighbour', () => {
    expect(checkRoom(base, { x: 17, y: -30, w: 8, h: 7 }, [])).toEqual({ ok: true });
    expect(checkRoom(base, { x: 10, y: -24, w: 8, h: 7 }, [])).toEqual({ ok: true });
    // the same rooms the other way round: the lower one is placed first
    const lowerFirst = { ...land(), rooms: [room(1, 10, -24, 8, 7)] };
    expect(checkRoom(lowerFirst, A, [])).toEqual({ ok: true });
  });
  it('still refuses every other overlap, and an overlap in a map v1 house', () => {
    expect(checkRoom(base, { x: 16, y: -30, w: 8, h: 7 }, [])).toEqual({ ok: false, reason: 'overlap' });
    expect(checkRoom(base, { x: 12, y: -26, w: 8, h: 7 }, [])).toEqual({ ok: false, reason: 'overlap' });
    expect(checkRoom({ ...base, map: undefined }, { x: 17, y: -30, w: 8, h: 7 }, [])).toEqual({
      ok: false,
      reason: 'overlap',
    });
  });
  it('keeps the face rule where the wall is not shared: a room just below with a gap of 1 row is still blocked', () => {
    expect(checkRoom(base, { x: 10, y: -22, w: 8, h: 7 }, [])).toEqual({ ok: false, reason: 'no_face' });
  });
  it('keeps furniture and land rules', () => {
    // a piece standing in the neighbour's wall line cannot stay there
    const lamp = { x: 17 * TILE + 4, y: -27 * TILE };
    expect(checkRoom(base, { x: 17, y: -30, w: 8, h: 7 }, [lamp])).toEqual({ ok: false, reason: 'has_decor' });
    expect(
      checkRoom({ ...base, land: [{ id: 1, x: 10, y: -30, w: 8, h: 40 }] }, { x: 17, y: -30, w: 8, h: 7 }, []),
    ).toEqual({ ok: false, reason: 'no_land' });
  });
});

describe('derive of rooms that share a wall', () => {
  const two = (): Layout => ({ ...land(), rooms: [room(1, 10, -30, 8, 7), room(2, 17, -30, 8, 7)] });
  const stacked = (): Layout => ({ ...land(), rooms: [room(1, 10, -30, 8, 7), room(2, 10, -24, 8, 7)] });
  const at = (d: ReturnType<typeof derive>, tx: number, ty: number) =>
    d.walls.filter((w) => w.tx === tx && w.ty === ty);

  it('draws a shared wall tile once, and runs the wall on across the room line', () => {
    const d = derive(two());
    for (const ty of [-30, -29, -24]) {
      expect(at(d, 17, ty)).toHaveLength(1);
      expect(at(d, 17, ty)[0]).toMatchObject({ end: 'M' });
    }
    for (let ty = -28; ty <= -25; ty++) expect(at(d, 17, ty)).toHaveLength(1);
    // the outer corners keep their ends
    expect(at(d, 10, -30)[0]).toMatchObject({ end: 'L' });
    expect(at(d, 24, -30)[0]).toMatchObject({ end: 'R' });
  });
  it("stacked: the lower room's north wall is the one wall, and the upper room's face is not drawn or solid there", () => {
    const d = derive(stacked());
    expect(at(d, 12, -24).map((w) => w.part)).toEqual(['n0']);
    expect(at(d, 12, -23).map((w) => w.part)).toEqual(['n1']);
    const f = d.faces.find((q) => q.room === 1)!;
    expect(f.rect).toEqual(faceOf(room(1, 10, -30, 8, 7)));
    expect(f.tiles).toEqual([]);
    // no solid under the lower room's wall except its own north wall (2 rows from -24), and its floor is free
    const solidAt = (tx: number, ty: number) =>
      d.solids.some(
        ([x, y, w, h]) => tx * TILE < x + w && (tx + 1) * TILE > x && ty * TILE < y + h && (ty + 1) * TILE > y,
      );
    expect(solidAt(12, -24)).toBe(true);
    expect(solidAt(12, -23)).toBe(true);
    expect(solidAt(12, -22)).toBe(false);
  });
  it('a doorway cut in the shared wall opens both rooms', () => {
    const lay = { ...stacked(), doors: [{ id: 9, x: 13, y: -24, w: 2, h: 2 }] };
    const d = derive(lay);
    expect(at(d, 13, -24)).toHaveLength(0);
    expect(at(d, 14, -23)).toHaveLength(0);
    expect(d.holes.has('13,-24') && d.holes.has('14,-23')).toBe(true);
    // the door belongs to the lower room (its north door); the upper room adds none of its own
    expect(d.doors.filter((q) => q.x === 13)).toHaveLength(1);
    expect(d.autoDoors).toHaveLength(1);
    // the tool opens it from either side of the wall (the lower room's rectangle)
    const t = toggleDoor(stacked(), 13, -24);
    expect(t).toMatchObject({ ok: true, action: 'add', room: 2, rect: { x: 13, y: -24, w: 2, h: 2 } });
  });
  it('a house whose rooms keep apart is derived as before (no shared tiles, plain face lists)', () => {
    const lay: Layout = { ...land(), rooms: [room(1, 10, -30, 8, 7), room(2, 18, -30, 8, 7)] };
    const d = derive(lay);
    expect(d.faces).toEqual([
      { room: 1, rect: { x: 10, y: -23, w: 8, h: 2 } },
      { room: 2, rect: { x: 18, y: -23, w: 8, h: 2 } },
    ]);
    expect(at(d, 17, -30)[0]).toMatchObject({ end: 'R' });
    expect(at(d, 18, -30)[0]).toMatchObject({ end: 'L' });
  });
});

describe("the 'compact-c' plan (mockup)", () => {
  const plan = planById('compact-c', 'v2')!;
  it('places on a bare v2 house', () => {
    expect(checkPlan({ ...EMPTY_LAYOUT, map: 'v2' }, [], { t: 'room.plan', plan: 'compact-c' }, MAX_DECOR)).toEqual({
      ok: true,
    });
    expect(plan.rooms).toHaveLength(12);
  });
  it('has its own spawn once its office stands', () => {
    const office = planRoom(plan.rooms[0]!)!.rect;
    const lay: Layout = { ...EMPTY_LAYOUT, map: 'v2', rooms: [{ id: 1, name: 'o', ...office, floor: 5, wall: 1 }] };
    expect(spawnOf(lay)).toEqual(plan.spawn);
  });
});
