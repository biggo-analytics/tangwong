import { describe, expect, it } from 'vitest';
import {
  AREA_DECOR_MAX,
  AREA_FLOORS,
  AREA_ICONS,
  AREA_KINDS,
  AREA_PATCHES,
  AREA_SIZES,
  type AreaSize,
  areaLayout,
  areaOfZone,
  areaZone,
  type Box,
  carZone,
  derive,
  GARDEN_SIZE,
  isPrivateZone,
  itemPicture,
  itemSize,
  itemSolids,
  patchTiles,
  roomZone,
  TILE,
} from '../src';
import { AREA_STARTS, startPieces } from '../src/area-starts';
import { ITEM_SIZES } from '../src/item-sizes';
import '../src/pack-sizes';

const DAY = 86_400_000;
const meet = (a: Box, b: Box) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
const box = (x: number, y: number, w: number, h: number): Box => ({ x0: x, y0: y, x1: x + w, y1: y + h });

describe('areas of a house', () => {
  it('tells from a zone which map somebody is on', () => {
    expect(areaOfZone(areaZone(1))).toBe(1);
    expect(areaOfZone(areaZone(37))).toBe(37);
    for (const zone of ['yard', 'whisper', 'meet', roomZone(7), roomZone(500_000_000), carZone(1), 'rm50000000x', ''])
      expect(areaOfZone(zone), zone).toBe(0);
    // a page from before areas takes it for a private room, and hears nobody in it
    expect(isPrivateZone(areaZone(1))).toBe(true);
  });

  it('is bare land of its size with its own ground', () => {
    for (const size of Object.keys(AREA_SIZES) as AreaSize[]) {
      const [w, h] = AREA_SIZES[size];
      const layout = areaLayout({ size, floor: 'sand', kind: 'park' });
      expect(layout).toMatchObject({ map: 'v3', rooms: [], corridors: [], ground: { floor: 'sand', kind: 'park' } });
      const geo = derive(layout);
      expect(geo.solids).toEqual([]);
      expect([geo.isLand(0, 0), geo.isLand(w - 1, h - 1), geo.isLand(w, 0), geo.isLand(0, h)]).toEqual([
        true,
        true,
        false,
        false,
      ]);
    }
  });

  it('covers whole tiles of the land with each patch, at least one', () => {
    expect(patchTiles({ style: 1, x: 0.46, y: 0, w: 0.08, h: 1 }, { w: 48, h: 36 })).toEqual({
      x: 22,
      y: 0,
      w: 4,
      h: 36,
    });
    expect(patchTiles({ style: 1, x: 0.5, y: 0.5, w: 0.001, h: 0.001 }, { w: 32, h: 24 })).toMatchObject({
      w: 1,
      h: 1,
    });
  });
});

describe('the ways to start an area', () => {
  for (const kind of AREA_KINDS)
    for (const size of Object.keys(AREA_SIZES) as AreaSize[])
      it(`${kind}, ${size}: known pieces on the land, clear of the doors and the water`, () => {
        const [w, h] = AREA_SIZES[size].map((n) => n * TILE) as [number, number];
        const land = box(0, 0, w, h);
        // a door may be in the middle of any edge: its opening and the first steps in from it
        const doors = [box(w / 2 - 24, 0, 48, 56), box(w / 2 - 24, h - 56, 48, 56), box(0, h / 2 - 24, 56, 48)];
        doors.push(box(w - 56, h / 2 - 24, 56, 48));
        const water = (AREA_PATCHES[kind] ?? [])
          .filter((p) => p.solid)
          .map((p) => patchTiles(p, { w: w / TILE, h: h / TILE }))
          .map((r) => box(r.x * TILE, r.y * TILE, r.w * TILE, r.h * TILE));
        const pieces = startPieces(kind, size, 5 * DAY);
        expect(pieces.length).toBeLessThanOrEqual(AREA_DECOR_MAX);
        const wrong: string[] = [];
        for (const p of pieces) {
          const at = `${p.item} at ${p.x},${p.y}`;
          if (!ITEM_SIZES[p.item]) wrong.push(`unknown ${at}`);
          const pic = itemPicture(p.item, p.x, p.y);
          if (pic.x0 < land.x0 || pic.x1 > land.x1 || p.y > land.y1 || pic.y0 < land.y0)
            wrong.push(`off the land: ${at}`);
          for (const solid of itemSolids(p.item, p.x, p.y))
            if (doors.some((d) => meet(solid, d))) wrong.push(`in a doorway: ${at}`);
          if (water.some((r) => meet(r, box(p.x, p.y - 4, itemSize(p.item).w, 4)))) wrong.push(`in the water: ${at}`);
        }
        expect(wrong).toEqual([]);
        const { name, icon, floor } = AREA_STARTS[kind];
        expect(AREA_ICONS).toContain(icon);
        expect(AREA_FLOORS).toContain(floor);
        expect(name === '').toBe(kind === 'empty');
      });

  it('gives the vegetable garden its own bare plots first, and beds that were planted days ago', () => {
    const now = 100 * DAY;
    const pieces = startPieces('veg', 'm', now);
    const soil = pieces.filter((p) => p.item.startsWith('fm-soil'));
    const crops = pieces.filter((p) => p.item.startsWith('tree-crop'));
    const planted = (s: (typeof pieces)[number]) => crops.some((c) => c.x === s.x && c.y === s.y);
    // the house takes the soil in the order it was put down: these are the ones people plant, water and pick
    expect(soil.slice(0, GARDEN_SIZE).filter(planted)).toEqual([]);
    expect(soil.slice(GARDEN_SIZE).every(planted)).toBe(true);
    expect(crops).toHaveLength(24);
    expect([...new Set(crops.map((c) => (now - c.at) / DAY))].sort()).toEqual([1, 2, 3]);
    expect(soil.every((s) => s.at === now)).toBe(true);
  });
});
