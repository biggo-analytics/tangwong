import { derive, type Layout, TILE } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import { litAreas } from '../src/world/layout';

const layout: Layout = {
  ver: 1,
  land: [{ id: 1, x: -10, y: 0, w: 20, h: 12 }],
  rooms: [
    { id: 7, name: 'ห้องหนึ่ง', x: -9, y: 1, w: 8, h: 6, floor: 2, wall: 3 },
    { id: 8, name: 'ห้องสอง', x: 1, y: 1, w: 8, h: 6, floor: 2, wall: 3 },
  ],
  corridors: [{ id: 1, x: -1, y: 8, w: 2, h: 3, floor: 1 }],
};

it('every built room and corridor is lit at night like the space under the house', () => {
  const base: [number, number, number, number][] = [[0, 0, 100, 100]];
  const geo = derive(layout);
  const lit = litAreas(base, geo.rooms, layout.corridors);
  // the map's own spaces stay, and each built room's floor and each corridor is added in map pixels
  expect(lit[0]).toEqual([0, 0, 100, 100]);
  for (const r of geo.rooms)
    expect(lit).toContainEqual([r.inner.x * TILE, r.inner.y * TILE, r.inner.w * TILE, r.inner.h * TILE]);
  expect(lit).toContainEqual([-1 * TILE, 8 * TILE, 2 * TILE, 3 * TILE]);
  expect(lit).toHaveLength(1 + geo.rooms.length + 1);
});
