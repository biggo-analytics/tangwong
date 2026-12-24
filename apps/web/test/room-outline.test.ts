import { derive, EMPTY_LAYOUT, type Layout, TILE } from '@tangwong/protocol';
import { describe, expect, it } from 'vitest';
import { outlineOf, SHARED_WALL_REACH } from '../src/world/layout';

// Two rooms side by side share one wall column (map v2): the column is drawn thin, so each floor shows up to it.
const land = [{ id: 1, x: 0, y: 0, w: 30, h: 14 }];
const rooms = [
  { id: 1, name: 'a', x: 0, y: 0, w: 10, h: 9, floor: 0, wall: 0 },
  { id: 2, name: 'b', x: 9, y: 0, w: 8, h: 9, floor: 0, wall: 0 },
  { id: 3, name: 'c', x: 20, y: 0, w: 8, h: 9, floor: 0, wall: 0 },
];
const layout: Layout = { ...EMPTY_LAYOUT, map: 'v2', land, rooms };
const zone = (geo: ReturnType<typeof derive>, id: number) => geo.zones.find((z) => z.room === id)!.r;

describe('the dashed outline of a room', () => {
  const geo = derive(layout);
  it('moves out to the thin wall on a shared side, on both rooms', () => {
    const a = zone(geo, 1);
    expect(outlineOf(geo, a)).toEqual([a[0], a[1], a[2] + SHARED_WALL_REACH, a[3]]);
    const b = zone(geo, 2);
    expect(outlineOf(geo, b)).toEqual([b[0] - SHARED_WALL_REACH, b[1], b[2] + SHARED_WALL_REACH, b[3]]);
  });
  it('is the floor itself where no wall is shared', () => {
    const c = zone(geo, 3);
    expect(outlineOf(geo, c)).toEqual(c);
    expect(outlineOf(derive({ ...layout, map: undefined }), zone(geo, 1))).toEqual(zone(geo, 1));
  });
  it('keeps the zone a whole number of tiles', () => {
    for (const z of geo.zones) for (const n of z.r) expect(n % TILE).toBe(0);
  });
});
