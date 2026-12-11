import {
  boxOnLand,
  derive,
  EMPTY_LAYOUT,
  FUSE_GAP,
  FUSED_RECT,
  itemSolids,
  type Layout,
  legacySet,
  planById,
  planLand,
  planRoom,
  spawnOf,
  TILE,
  UNDER_NEW,
} from '@tangwong/protocol';
import { afterEach, describe, expect, it } from 'vitest';
import * as A from '../src/art/art.js';

// The compact-c plan fuses the under-house with the room block into one building (packages/protocol/src/layout.ts FUSED_RECT). The map
// follows: art.js MAPS.v2f has the floor, walls and furniture spots of v2 and nothing round them.

afterEach(() => A.useMap('v1'));

const plan = planById('compact-c', 'v2')!;
const placed = plan.rooms.map((pr) => planRoom(pr)!);
const fusedLayout = (): Layout => {
  const base: Layout = { ...EMPTY_LAYOUT, map: 'v2', fuse: true };
  return {
    ...base,
    land: planLand(base, plan).map((r, i) => ({ id: i + 1, ...r })),
    rooms: placed.map((p, i) => ({ id: i + 1, name: p.name, ...p.rect, floor: 0, wall: 0 })),
    corridors: plan.corridors.map((c, i) => ({ id: i + 1, ...c, floor: plan.floor ?? 0 })),
    doors: placed.flatMap((p) => p.doors).map((r, i) => ({ id: i + 1, ...r })),
  };
};

describe('the fused map', () => {
  it('is the building only: v2 numbers, a picture as big as the building, no stairs, no yard, no trees', () => {
    A.useMap('v2', true);
    expect(A.MAP).toMatchObject({ ver: 'v2', fused: true, spawn: { x: 380, y: 100 } });
    expect([A.FX0, A.FY0, A.FX1, A.FY1]).toEqual([UNDER_NEW.x0, UNDER_NEW.y0, UNDER_NEW.x1, UNDER_NEW.y1]);
    expect([A.WW, A.WH]).toEqual([(FUSED_RECT.x + FUSED_RECT.w) * TILE, (FUSED_RECT.y + FUSED_RECT.h) * TILE - 0]);
    expect(A.STATIC.width).toBe(A.WW);
    expect(A.STATIC.height).toBe(A.WH);
    expect(A.ZONES.some((z) => z.id === 'stairs')).toBe(false);
    expect(A.LABELS.map((l) => l[2])).not.toContain('บันไดขึ้นบ้าน');
    expect(A.LABELS.map((l) => l[2])).not.toContain('ลานหน้าบ้าน');
    expect(A.PROMPTS.stairs).toBeUndefined();
    // what is drawn every frame: the 4 pillars and the TV (no 7 trees, no stairs)
    expect(A.PROPS).toHaveLength(5);
    // the entrance is the 2 tiles of the block's south door
    expect(A.MAP.gap).toEqual([...FUSE_GAP]);
    // the whisper room, the TV corner, the kitchen and the notice board are all still there
    for (const id of ['whisper', 'wdoor', 'board', 'tv', 'kitchen'])
      expect(
        A.ZONES.some((z) => z.id === id),
        id,
      ).toBe(true);
  });
  it('map v2 without the plan, and v1, keep the yard, the stairs, the trees and the lawn', () => {
    A.useMap('v2');
    expect(A.MAP.fused).toBe(false);
    expect(A.ZONES.some((z) => z.id === 'stairs')).toBe(true);
    expect(A.LABELS.map((l) => l[2])).toContain('ลานหน้าบ้าน');
    expect(A.PROPS.length).toBe(4 + 1 + 1 + 7);
    A.useMap('v1', true);
    expect(A.MAP).toMatchObject({ ver: 'v1', fused: false });
    expect([A.WW, A.WH]).toEqual([944, 448]);
  });
  it('switching back and forth gives the same map each time', () => {
    A.useMap('v2', true);
    const solids = JSON.stringify(A.SOLIDS);
    A.useMap('v2');
    A.useMap('v2', true);
    expect(JSON.stringify(A.SOLIDS)).toBe(solids);
  });
});

describe('walking in the fused building', () => {
  const foot = (x: number, y: number): A.Rect => [x - 5, y - 4, 10, 4];
  const overlap = (a: A.Rect, b: A.Rect) =>
    a[0] < b[0] + b[2] && a[0] + a[2] > b[0] && a[1] < b[1] + b[3] && a[1] + a[3] > b[1];
  /** Walk by 4 px steps from the spawn (the same rules as the engine's hits(), doors open): the places a person can reach. */
  function reach(layout: Layout) {
    const geo = derive(layout);
    // the furniture people find there: the house's own pieces (the first-house set) and the plan's rooms' (desks, chairs, tables)
    const feet = [...legacySet('v2').all, ...placed.flatMap((p) => p.pieces)].flatMap((q) =>
      itemSolids(q.item, q.x, q.y, q.turn ?? 0).map((b): A.Rect => [b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0]),
    );
    const free = (x: number, y: number) => {
      const f = foot(x, y);
      return (
        boxOnLand(geo, f[0], f[1], f[2], f[3]) &&
        !A.SOLIDS.some((s) => overlap(f, s)) &&
        !geo.solids.some((s) => overlap(f, s)) &&
        !feet.some((s) => overlap(f, s))
      );
    };
    const sp = spawnOf(layout);
    expect(free(sp.x, sp.y), 'the spawn is a free spot').toBe(true);
    const seen = new Set<string>([`${sp.x},${sp.y}`]);
    const todo: [number, number][] = [[sp.x, sp.y]];
    while (todo.length) {
      const [x, y] = todo.pop()!;
      for (const [dx, dy] of [
        [4, 0],
        [-4, 0],
        [0, 4],
        [0, -4],
      ] as const) {
        const k = `${x + dx},${y + dy}`;
        if (!seen.has(k) && free(x + dx, y + dy)) {
          seen.add(k);
          todo.push([x + dx, y + dy]);
        }
      }
    }
    const pts = [...seen].map((k) => k.split(',').map(Number) as [number, number]);
    return {
      can: (x: number, y: number) => seen.has(`${x},${y}`),
      /** Is there a place inside this rectangle (x, y, w, h) that a person can walk to? */
      anyIn: (r: readonly number[]) =>
        pts.some(([x, y]) => x >= r[0]! && x < r[0]! + r[2]! && y >= r[1]! && y < r[1]! + r[3]!),
    };
  }

  it('from the spawn a person reaches the under-house, the block hallways and every room around the furniture, and nothing outside the building', () => {
    A.useMap('v2', true);
    const { can, anyIn } = reach(fusedLayout());
    // the under-house: every corner and game area of its map can be walked to (the whisper room, the TV corner, the kitchen, the board, the
    // three game areas), and so can the corners of the floor
    for (const z of [...A.ZONES, ...A.GAME_AREAS]) expect(anyIn(z.r), `zone ${z.id}`).toBe(true);
    for (const [x, y] of [
      [80 + 8, 64 + 8],
      [464 - 8, 304 - 4],
    ] as const)
      expect(anyIn([x - 8, y - 8, 16, 16]), `corner ${x},${y}`).toBe(true);
    // up through the entrance and the office's south door: the office floor, then both hallways
    expect(can(384, 40)).toBe(true);
    expect(can(384, 24)).toBe(true);
    expect(can(300, -60)).toBe(true);
    expect(can(144, -100)).toBe(true);
    expect(can(144, 16)).toBe(true);
    expect(can(448, -100)).toBe(true);
    expect(can(448, 16)).toBe(true);
    // every room of the plan: private rooms on each side, the meeting room, the pantry and the bath
    for (const p of placed) {
      const r = p.rect;
      expect(anyIn([(r.x + 1) * TILE, (r.y + 2) * TILE, (r.w - 2) * TILE, (r.h - 3) * TILE]), `${p.name}`).toBe(true);
    }
    // outside the building: the old yard, the stairs, the lawn, and the strip beside the back wall
    for (const [x, y] of [
      [300, 380],
      [500, 200],
      [40, 150],
      [330, 10 + 4],
    ] as const)
      expect(can(x, y), `outside ${x},${y}`).toBe(false);
    // the notice board's wall and the walls left, right and below
    expect(can(200, 48)).toBe(false);
    expect(can(72, 200)).toBe(false);
    expect(can(472, 200)).toBe(false);
    expect(can(200, 312)).toBe(false);
  });
});
