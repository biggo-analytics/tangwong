import {
  boxOnLand,
  derive,
  EMPTY_LAYOUT,
  HOUSE_RECT,
  type Layout,
  MAP_SPAWN,
  TILE,
  UNDER_GAP,
  UNDER_KEEP_OUT,
  UNDER_NEW,
  UNDER_OLD,
} from '@tangwong/protocol';
import { afterEach, describe, expect, it } from 'vitest';
import * as A from '../src/art/art.js';

// The migration of an existing v2 house (packages/protocol/src/under-house.ts) judges where furniture may stand by numbers of its own;
// they must be the map's (art.js MAPS.v2), or a piece could be moved onto a wall.

afterEach(() => A.useMap('v1'));

const inside = (r: readonly number[], q: readonly number[]) =>
  r[0]! >= q[0]! && r[1]! >= q[1]! && r[0]! + r[2]! <= q[0]! + q[2]! && r[1]! + r[3]! <= q[1]! + q[3]!;

describe('the migration knows the new under-house of map v2', () => {
  it('its floor, entrance and spawn are the map numbers', () => {
    A.useMap('v2');
    expect([A.FX0, A.FY0, A.FX1, A.FY1]).toEqual([UNDER_NEW.x0, UNDER_NEW.y0, UNDER_NEW.x1, UNDER_NEW.y1]);
    expect(A.MAP.gap).toEqual([...UNDER_GAP]);
    expect(A.MAP.spawn).toEqual(MAP_SPAWN.v2);
    expect(UNDER_OLD.x1).toBeGreaterThan(UNDER_NEW.x1);
  });

  it('keeps pieces out of the whisper room (its solids and its knock spot), the stairs landing and the way in from the entrance', () => {
    A.useMap('v2');
    const [room, knock, stairs, entry] = UNDER_KEEP_OUT;
    // every solid of the whisper room's enclosure lies inside the first keep-out
    const enclosure = A.SOLIDS.filter((s) => s[0] >= 396 && s[0] < 464 && s[1] > 66 && s[1] < 170);
    expect(enclosure.length).toBeGreaterThanOrEqual(5);
    for (const s of enclosure) expect(inside(s, room!), `solid ${s}`).toBe(true);
    // the knock spot is the whisper door's zone, the stairs landing the part of the stairs zone on the floor
    expect(A.ZONES.find((z) => z.id === 'wdoor')!.r).toEqual([...knock!]);
    const st = A.ZONES.find((z) => z.id === 'stairs')!.r;
    expect([st[0], st[1], A.FX1 - st[0], st[3]]).toEqual([...stairs!]);
    // the spawn stands in the keep-out in front of the entrance, which spans the gap
    expect(entry![0]).toBeLessThanOrEqual(UNDER_GAP[0]);
    expect(entry![0] + entry![2]).toBeGreaterThanOrEqual(UNDER_GAP[1]);
    const sp = MAP_SPAWN.v2;
    expect(sp.x >= entry![0] && sp.x < entry![0] + entry![2] && sp.y >= entry![1] && sp.y < entry![1] + entry![3]).toBe(
      true,
    );
  });
});

describe('land beside a v2 house stays reachable now that the right part of the old floor is grass', () => {
  const foot = (x: number, y: number): A.Rect => [x - 5, y - 4, 10, 4];
  const overlap = (a: A.Rect, b: A.Rect) =>
    a[0] < b[0] + b[2] && a[0] + a[2] > b[0] && a[1] < b[1] + b[3] && a[1] + a[3] > b[1];
  /** Walk by 4 px steps from the spawn: the places a person can reach (the same rules as the engine's hits()). */
  function reach(layout: Layout) {
    const geo = derive(layout);
    const free = (x: number, y: number) => {
      const f = foot(x, y);
      return (
        boxOnLand(geo, f[0], f[1], f[2], f[3]) &&
        !A.SOLIDS.some((s) => overlap(f, s)) &&
        !geo.solids.some((s) => overlap(f, s))
      );
    };
    const seen = new Set<string>();
    const start = MAP_SPAWN.v2;
    const todo: [number, number][] = [[start.x, start.y]];
    seen.add(`${start.x},${start.y}`);
    while (todo.length) {
      const [x, y] = todo.pop()!;
      for (const [dx, dy] of [
        [4, 0],
        [-4, 0],
        [0, 4],
        [0, -4],
      ] as const) {
        const nx = x + dx;
        const ny = y + dy;
        const k = `${nx},${ny}`;
        if (!seen.has(k) && free(nx, ny)) {
          seen.add(k);
          todo.push([nx, ny]);
        }
      }
    }
    return (x: number, y: number) => seen.has(`${x},${y}`);
  }

  it('a plot on the east edge, on the south edge and above the house can be walked to from the entrance', () => {
    A.useMap('v2');
    const h = HOUSE_RECT.v2;
    const layout: Layout = {
      ...EMPTY_LAYOUT,
      map: 'v2',
      land: [
        { id: 1, x: h.w, y: 4, w: 8, h: 10 },
        { id: 2, x: h.w, y: 14, w: 8, h: 14 },
        { id: 3, x: 0, y: -10, w: 37, h: 10 },
      ],
    };
    const can = reach(layout);
    // inside the east plot, at its edge next to the house and further in
    expect(can(h.w * TILE + 8, 100)).toBe(true);
    expect(can((h.w + 6) * TILE, 148)).toBe(true);
    // the south part of the east edge, level with the stairs' lower half and below the old floor's bottom
    expect(can(h.w * TILE + 8, 380)).toBe(true);
    // the new lawn where the floor's right part was (and the old whisper room), behind the stairs, and the yard
    expect(can(500, 300)).toBe(true);
    expect(can(560, 148)).toBe(true);
    expect(can(300, 380)).toBe(true);
    // the plot above the house, through the entrance
    expect(can(360, -40)).toBe(true);
  });
});
