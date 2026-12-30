import {
  AREA_FLOORS,
  AREA_KINDS,
  AREA_SIZES,
  EMPTY_LAYOUT,
  type Layout,
  legacySet,
  PLANS,
  planLand,
  planRoom,
  TILE,
} from '@tangwong/protocol';
import { areaLayout } from '@tangwong/protocol/area-ground';
import { startPieces } from '@tangwong/protocol/area-starts';
import { afterEach, describe, expect, it } from 'vitest';
import * as A from '../src/art/art.js';
import { DECOR, DECOR_BY_ID, decorFacing, decorPic, decorSize, ensurePacks } from '../src/art/decor';
import { type DoorState, OPEN_LAST } from '../src/world/auto-door';
import type { PlacedDecor } from '../src/world/engine';
import { OfficeCamera, pickOffice } from '../src/world/office-camera';
import { Geometry, SINK } from '../src/world/office-mesh';
import { buildOffice, drawOfficeDoors, floorLook, freeRuns, runsOf, WALL, wallSinks } from '../src/world/office-model';
import { seatPose } from '../src/world/seat';
import { checkMesh } from './office-check';

afterEach(() => A.useMap('v1'));

const numbered = <T>(r: T, i: number) => ({ ...r, id: i + 1 });

function house(plan: (typeof PLANS)[number]) {
  const map = plan.map ?? 'v1';
  A.useMap(map, plan.fuse);
  const rooms = plan.rooms.map((r) => planRoom(r)!);
  const base: Layout = { ...EMPTY_LAYOUT, map, fuse: plan.fuse ? true : undefined };
  const layout: Layout = {
    ...base,
    land: planLand(base, plan).map(numbered),
    rooms: rooms.map(({ rect, name, p }) => ({ ...rect, name, floor: p.floor, wall: p.wall })).map(numbered),
    corridors: plan.corridors.map((c) => ({ ...c, floor: plan.floor ?? 0 })).map(numbered),
    doors: rooms.flatMap((r) => r.doors).map(numbered),
    walls: rooms.flatMap((r) => r.walls).map(numbered),
  };
  const decor: PlacedDecor[] = [...legacySet(map).all, ...rooms.flatMap((r) => r.pieces)].map(numbered);
  return { layout, decor };
}

describe('Office geometry', () => {
  for (const plan of PLANS)
    it(`builds sound triangles and puts chairs under their sitters on ${plan.map ?? 'v1'} ${plan.id}`, () => {
      const { layout, decor } = house(plan);
      const scene = new Geometry();
      const { pools, bounds } = buildOffice(scene, layout, decor, !!plan.fuse);
      checkMesh(scene);
      // every piece can be picked, and a chair is where the person on it sits
      const picks = new Map(scene.picks.map((p) => [p.id, p]));
      expect(picks.size).toBe(decor.length);
      // … where it is: what is built after a piece (walls, gardens, the country around) is not part of it
      const stray = decor.filter((d) => {
        const { w, h } = decorSize(DECOR_BY_ID.get(d.item)!, d.turn, d.w, d.h);
        const { min, max } = picks.get(d.id)!;
        return Math.max(d.x - min[0], max[0] - d.x - w, d.y - h - min[1], max[1] - d.y) > 24;
      });
      expect(stray.map((d) => d.item)).toEqual([]);
      const camera = new OfficeCamera();
      const sinks = wallSinks(camera.yaw);
      let beside = 0,
        missed = 0;
      for (const chair of decor.filter((d) => d.item.startsWith('office-chair'))) {
        const item = DECOR_BY_ID.get(chair.item)!;
        const seat = seatPose(chair, decorPic(item, chair.turn), decorFacing(item, chair.turn ?? 0, !!chair.flip));
        const { min, max } = picks.get(chair.id)!;
        const under = min[0] < seat.x && max[0] > seat.x && min[1] < seat.y && max[1] > seat.y;
        if (!under || max[2] < 7 || max[2] > 24) beside++;
        // and someone in front of it who clicks on the seat gets that chair
        const frame = camera.frame(seat.x, seat.y, 1280, 720);
        const at = frame.project(seat.x, seat.y, 7)!;
        if (pickOffice(frame, frame.floor(at.x, at.y)!, scene.picks, sinks) !== chair.id) missed++;
      }
      expect({ beside, missed }).toEqual({ beside: 0, missed: 0 });
      // light inside the house, and nothing of the house outside its bounds
      expect(pools.length).toBeGreaterThan(0);
      for (const p of pools) {
        expect(p.x).toBeGreaterThanOrEqual(bounds.x0);
        expect(p.x).toBeLessThanOrEqual(bounds.x1);
        expect(p.power).toBeGreaterThan(0);
      }
    });

  it('builds the same house every time, and a lighter one for a weak machine', () => {
    const { layout, decor } = house(PLANS[0]!);
    const build = (detail: 0 | 1 | 2) => {
      const m = new Geometry();
      m.detail = detail;
      buildOffice(m, layout, decor, false);
      checkMesh(m);
      return m;
    };
    const full = build(2);
    expect(Buffer.from(build(2).arrays.bytes).equals(Buffer.from(full.arrays.bytes))).toBe(true);
    const some = build(1).triangles,
      few = build(0).triangles;
    expect(some).toBeLessThan(full.triangles);
    expect(few).toBeLessThan(some / 1.5);
  });

  it('has a sound shape for every piece in the catalog', () => {
    A.useMap('v1');
    const m = new Geometry();
    const decor = DECOR.map((d, i) => ({ id: i + 1, item: d.id, x: (i % 40) * 64, y: 2000 + Math.floor(i / 40) * 90 }));
    buildOffice(m, { ...EMPTY_LAYOUT, map: 'v1' }, decor, true);
    checkMesh(m);
    const empty = m.picks.filter((p) => !Number.isFinite(p.min[0])).map((p) => decor[p.id - 1]!.item);
    expect(empty).toEqual([]);
    expect(m.picks).toHaveLength(decor.length);
  });
});

describe('an area of the house in 3D', () => {
  it('has its own ground and pieces for every way to start one, and a gate on any side', async () => {
    A.useMap('v3');
    const [w, h] = AREA_SIZES.s;
    const gates = [
      { side: 'n', x: (w * TILE) / 2, y: 12 },
      { side: 's', x: (w * TILE) / 2, y: h * TILE - 12 },
      { side: 'w', x: 12, y: (h * TILE) / 2 },
      { side: 'e', x: w * TILE - 12, y: (h * TILE) / 2 },
    ].map((g) => ({ ...g, side: g.side as 'n' | 's' | 'w' | 'e', area: 0 }));
    for (const [i, kind] of AREA_KINDS.entries()) {
      const pieces = startPieces(kind, 's', 0);
      await ensurePacks(pieces.map((p) => p.item));
      const layout = areaLayout({ size: 's', floor: AREA_FLOORS[i % AREA_FLOORS.length]!, kind });
      const build = (doors: typeof gates) => {
        const m = new Geometry();
        const { pools, bounds } = buildOffice(m, layout, pieces.map(numbered), true, null, doors);
        checkMesh(m);
        // every piece has a shape of its own
        expect(m.picks.filter((p) => !Number.isFinite(p.min[0]))).toEqual([]);
        expect(m.picks).toHaveLength(pieces.length);
        // nobody walks further than this
        expect(bounds).toMatchObject({ x1: expect.any(Number), y1: expect.any(Number) });
        expect(bounds.x1 - bounds.x0).toBeGreaterThan(w * TILE * 0.8);
        return { size: m.triangles, lamps: pools.length };
      };
      const bare = build([]);
      const open = build(gates);
      expect(open.size).toBeGreaterThan(bare.size);
      // light falls on each gate at night
      expect(open.lamps).toBe(bare.lamps + gates.length);
    }
  });
});

describe('the walls of the 3D office', () => {
  it('sink where the camera stands behind them, and what hangs there goes with them', () => {
    // from the front: the near (south) wall is down, the far one up
    const front = wallSinks(0);
    expect(front[SINK.s]).toBeGreaterThan(20);
    expect(front[SINK.s]).toBeLessThan(WALL);
    expect(front[SINK.s + 6]).toBeGreaterThan(WALL);
    for (const up of [0, SINK.n, SINK.n + 6, SINK.w, SINK.e, SINK.v]) expect(front[up]).toBe(0);
    // from behind it is the other way round
    const behind = wallSinks(Math.PI);
    expect([behind[SINK.n], behind[SINK.s]]).toEqual([front[SINK.s], 0]);
    // a wall between two rooms is in the way from both sides
    expect(behind[SINK.h]).toBe(front[SINK.h]);
    // to the right of the house the eastern wall is near
    const right = wallSinks(Math.PI / 2);
    expect(right[SINK.e]).toBeGreaterThan(20);
    expect([right[SINK.w], right[SINK.n], right[SINK.s]]).toEqual([0, 0, 0]);
  });
  it('move smoothly while the camera turns, in an array that is used again', () => {
    const out = new Float32Array(13);
    let last = Float32Array.from(wallSinks(0));
    for (let yaw = 0; yaw < 6.3; yaw += 0.02) {
      const now = wallSinks(yaw, out);
      expect(now).toBe(out);
      expect(Math.max(...now.map((v, i) => Math.abs(v - last[i]!)))).toBeLessThan(5);
      last = Float32Array.from(now);
    }
  });
  it('leaves room for windows only where nothing else hangs', () => {
    expect(freeRuns(0, 100, [], 20)).toEqual([[0, 100]]);
    expect(
      freeRuns(
        0,
        100,
        [
          [60, 70],
          [10, 30],
          [25, 35],
        ],
        20,
      ),
    ).toEqual([
      [35, 60],
      [70, 100],
    ]);
    expect(freeRuns(0, 100, [[-20, 130]], 20)).toEqual([]);
    expect(freeRuns(0, 100, [[90, 130]], 95)).toEqual([]);
  });
  it('joins tiles into runs', () => {
    expect(runsOf([4, 2, 3, 9, 3])).toEqual([
      [2, 4],
      [9, 9],
    ]);
    expect(runsOf([])).toEqual([]);
  });
  it('knows a look for every floor, and falls back to the first', () => {
    expect(floorLook(0)).not.toEqual(floorLook(5));
    expect(floorLook(999)).toEqual(floorLook(0));
  });
});

it('slides both leaves of a door into the wall', () => {
  const door = { room: 1, side: 's', x: 4, y: 10, w: 2, h: 1, empty: 0 } as const;
  /** How close the leaves come to the middle of the opening. */
  const gap = (f: number) => {
    const m = new Geometry();
    drawOfficeDoors(m, [{ ...door, f } as DoorState]);
    checkMesh(m);
    let least = Number.POSITIVE_INFINITY;
    for (let i = 0; i < m.count; i++) least = Math.min(least, Math.abs(m.arrays.floats[i * 6]! - 5 * TILE));
    return least;
  };
  expect(gap(0)).toBeLessThan(0.5);
  expect(gap(3)).toBeGreaterThan(gap(1));
  expect(gap(OPEN_LAST)).toBeGreaterThan(9);
});
