import { type Derived, derive, type Layout, STYLE_MAX, TILE, type WallTile } from '@tangwong/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { floorStyle, loadRooms, paintOpening, paintPlots, ROOMS_CATALOG, wallStyle } from '../src/world/layout';
import { ctxOf, usePixelCanvas } from './pixel-canvas';

/*
 * Painting the room builder's land plots: lawn, corridor and room floors, walls and the faces under them. Without the
 * LimeZu atlas everything is flat colour (checked by pixel); with it, every tile comes from the atlas (checked by the
 * source rectangle each tile is cut from).
 */

beforeEach(() => {
  usePixelCanvas();
});
afterEach(() => vi.restoreAllMocks());

const plot = { id: 1, x: -10, y: 0, w: 10, h: 10 };
const room = { id: 7, name: 'ห้องทดลอง', x: -9, y: 1, w: 8, h: 6, floor: 2, wall: 3 };
const layout: Layout = { ver: 1, land: [plot], rooms: [room], corridors: [] };
const fakeImg = {} as HTMLImageElement;

/** The colour at a pixel of a map tile, on the canvas of its plot. */
const at = (cv: HTMLCanvasElement, tx: number, ty: number, dx = 8, dy = 8) =>
  ctxOf(cv).pixel((tx - plot.x) * TILE + dx, (ty - plot.y) * TILE + dy);

describe('room styles', () => {
  it('maps any style id onto the catalog, wrapping round', () => {
    const nf = ROOMS_CATALOG.floors.length;
    const nw = ROOMS_CATALOG.walls.length;
    expect(floorStyle(0)).toBe(ROOMS_CATALOG.floors[0]);
    expect(floorStyle(nf + 1)).toBe(ROOMS_CATALOG.floors[1]);
    expect(wallStyle(nw)).toBe(ROOMS_CATALOG.walls[0]);
    for (const w of ROOMS_CATALOG.walls)
      expect([w.flat, w.cap, w.outline].every((c) => /^#[0-9a-f]{6}$/i.test(c))).toBe(true);
  });
});

describe('the floor choices', () => {
  it('all fit in the style number a room is saved with, each under its own name', () => {
    expect(ROOMS_CATALOG.floors.length).toBeLessThanOrEqual(STYLE_MAX + 1);
    for (const key of ['id', 'name'] as const)
      expect(new Set(ROOMS_CATALOG.floors.map((f) => f[key])).size).toBe(ROOMS_CATALOG.floors.length);
    for (const f of ROOMS_CATALOG.floors) expect(f.flat).toMatch(/^#[0-9a-f]{6}$/);
  });

  it('keeps the floors that rooms already saved at the same numbers and places', () => {
    expect(ROOMS_CATALOG.floors.slice(0, 12).map((f) => f.id)).toEqual(
      'wood-gold wood-brown cream tile-white herringbone stone sand wood-red brick tile-yellow check-pink tile-blue'.split(
        ' ',
      ),
    );
    expect(ROOMS_CATALOG.walls[0]).toMatchObject({ x: 0, y: 96 });
  });
});

describe('painting plots in flat colours (no atlas)', () => {
  const geo = derive(layout);
  let art: ReturnType<typeof paintPlots>[number];
  let cv: HTMLCanvasElement;
  beforeEach(() => {
    [art] = paintPlots(layout, geo, null) as [typeof art];
    cv = art.cv;
  });

  it('makes one canvas per plot, placed at the plot in map px', () => {
    expect(art).toMatchObject({ id: 1, x: -160, y: 0 });
    expect([cv.width, cv.height]).toEqual([160, 160]);
    // the lawn under everything: every pixel is painted
    expect(ctxOf(cv).painted()).toBe(160 * 160);
  });

  it("fills a corridor's tiles inside the plot with the corridor's floor colour, and ignores the part outside", () => {
    // the plot's left column, which the room does not reach, running on past the bottom of the plot
    const corridor = { id: 3, x: -10, y: 0, w: 1, h: 14, floor: 4 };
    const withCorridor: Layout = { ...layout, corridors: [corridor] };
    const [painted] = paintPlots(withCorridor, derive(withCorridor), null);
    for (let ty = 0; ty < plot.h; ty++) expect(at(painted!.cv, -10, ty)).toBe(floorStyle(4).flat);
    expect([painted!.cv.width, painted!.cv.height]).toEqual([160, 160]);
    // without the corridor that column is lawn
    const [lawn] = paintPlots(layout, derive(layout), null);
    expect(at(lawn!.cv, -10, 0)).not.toBe(floorStyle(4).flat);
  });

  it("fills every floor tile of the room with the room's floor colour", () => {
    const inner = geo.rooms[0]!.inner;
    for (let ty = inner.y; ty < inner.y + inner.h; ty++)
      for (let tx = inner.x; tx < inner.x + inner.w; tx++) expect(at(cv, tx, ty)).toBe(floorStyle(2).flat);
  });

  it('draws the north wall with its cap and outlines, and the side walls with their outline', () => {
    const st = wallStyle(3);
    const n0 = geo.walls.find((w) => w.part === 'n0' && w.end === 'M')!;
    expect(at(cv, n0.tx, n0.ty, 8, 0)).toBe(st.outline);
    expect(at(cv, n0.tx, n0.ty, 8, 3)).toBe(st.cap);
    expect(at(cv, n0.tx, n0.ty, 8, 7)).toBe(st.outline);
    expect(at(cv, n0.tx, n0.ty, 8, 12)).toBe(st.flat);
    const side = geo.walls.find((w) => w.part === 'side')!;
    expect(at(cv, side.tx, side.ty, 0, 8)).toBe(st.outline);
    expect(at(cv, side.tx, side.ty, 8, 8)).toBe(st.flat);
    expect(at(cv, side.tx, side.ty, 15, 8)).toBe(st.outline);
  });

  it('draws the face under the south wall as one wall with the bottom row, with one cap', () => {
    const face = geo.faces.find((f) => f.room === 7)!;
    expect(face).toBeDefined();
    const st = wallStyle(3);
    const tx = face.rect.x + 1;
    // plain wall from the lower half of the bottom row down through the face: no second cap, no line in between
    for (const dy of [-8, -1, 0, 3, 7, 15]) expect(at(cv, tx, face.rect.y, 8, dy)).toBe(st.flat);
    // the one cap is the bottom row's
    expect(at(cv, tx, face.rect.y - 1, 8, 3)).toBe(st.cap);
    expect(at(cv, face.rect.x + 1, face.rect.y + 1, 8, 8)).toBe(st.flat);
  });

  it('paints a doorway opening as plain floor without the face', () => {
    const inner = geo.rooms[0]!.inner;
    const r = { x: inner.x, y: inner.y, w: 2, h: 1 };
    const c = paintOpening(r, layout, geo, null);
    expect([c.width, c.height]).toEqual([32, 16]);
    expect(ctxOf(c).pixel(8, 8)).toBe(floorStyle(2).flat);
  });
});

describe('painting plots from the atlas', () => {
  const st = wallStyle(0);
  const fl = floorStyle(1);
  /** One room with a 3 x 2 floor and one wall tile of every kind, by hand. */
  const walls: WallTile[] = [
    { tx: -9, ty: 1, part: 'n0', end: 'L', room: 1 },
    { tx: -8, ty: 1, part: 'n0', end: 'M', room: 1 },
    { tx: -7, ty: 1, part: 'n1', end: 'R', room: 1 },
    { tx: -6, ty: 1, part: 'n1', end: 'S', room: 1 },
    { tx: -9, ty: 5, part: 'bot', end: 'M', room: 1 },
    { tx: -8, ty: 5, part: 'ih', end: 'L', room: 1 },
    { tx: -9, ty: 2, part: 'side', end: 'T', room: 1 },
    { tx: -9, ty: 3, part: 'side', end: 'M', room: 1 },
    { tx: -9, ty: 4, part: 'side', end: 'B', room: 1 },
    { tx: -5, ty: 3, part: 'iv', end: 'S', room: 1 },
    // outside the plot: never drawn
    { tx: 3, ty: 3, part: 'side', end: 'M', room: 1 },
  ];
  const geo = {
    rooms: [
      {
        id: 1,
        name: 'x',
        floor: 1,
        wall: 0,
        footprint: { x: -9, y: 1, w: 5, h: 5 },
        inner: { x: -8, y: 3, w: 3, h: 2 },
      },
    ],
    walls,
    doors: [],
    sharedCols: [],
    holes: new Map([['-5,4', -1]]),
    faces: [{ room: 1, rect: { x: -9, y: 6, w: 3, h: 2 } }],
  } as unknown as Derived;
  const lay: Layout = { ver: 1, land: [plot], rooms: [{ ...room, id: 1, floor: 1, wall: 0 }], corridors: [] };
  const draws = () => {
    const [art] = paintPlots(lay, geo, fakeImg);
    return ctxOf(art!.cv)
      .calls.filter((c) => c.op === 'drawImage')
      .map((c) => c.args.slice(1) as number[]);
  };
  /** The atlas rectangle drawn at a map tile. */
  const src = (list: number[][], tx: number, ty: number) =>
    list.filter((a) => a[4] === tx * TILE && a[5] === ty * TILE).map((a) => [a[0], a[1], a[2], a[3]]);

  it('cuts floor tiles with the wall shadow from the top and left edge of the room', () => {
    const d = draws();
    // the top-left corner has both shadows, the rest of the top row only the top one, the row below none
    expect(src(d, -8, 3)).toEqual([[fl.x, fl.y, 16, 16]]);
    expect(src(d, -7, 3)).toEqual([[fl.x + 16, fl.y, 16, 16]]);
    expect(src(d, -8, 4)).toEqual([[fl.x, fl.y + 16, 16, 16]]);
    expect(src(d, -7, 4)).toEqual([[fl.x + 16, fl.y + 16, 16, 16]]);
  });

  it('cuts each wall piece from its place in the wall set', () => {
    const d = draws();
    expect(src(d, -9, 1)).toEqual([[st.x, st.y, 16, 16]]);
    expect(src(d, -8, 1)).toEqual([[st.x + 16, st.y, 16, 16]]);
    expect(src(d, -7, 1)).toEqual([[st.x + 32, st.y + 16, 16, 16]]);
    expect(src(d, -6, 1)).toEqual([[st.x + 48, st.y + 16, 16, 16]]);
    expect(src(d, -9, 5)).toEqual([[st.x + 16, st.y + 32, 16, 16]]);
    expect(src(d, -8, 5)).toEqual([[st.x, st.y + 32, 16, 16]]);
    expect(src(d, -9, 2)).toEqual([[st.x + 80, st.y, 16, 16]]);
    expect(src(d, -9, 3)).toEqual([[st.x + 64, st.y, 16, 16]]);
    expect(src(d, -9, 4)).toEqual([[st.x + 96, st.y, 16, 16]]);
    expect(src(d, -5, 3)).toEqual([[st.x + 80, st.y, 16, 16]]);
    expect(d.some((a) => a[4] === 3 * TILE)).toBe(false);
  });

  it('gives a wall tile between two doors its lower outline too', () => {
    const [art] = paintPlots(lay, geo, fakeImg);
    const rects = ctxOf(art!.cv).calls.filter((c) => c.op === 'fillRect' && c.fill === st.outline);
    expect(rects.map((c) => c.args)).toContainEqual([-5 * TILE, 3 * TILE + 15, TILE, 1]);
  });

  it('draws the north walls over the side walls', () => {
    const d = draws();
    const order = (tx: number, ty: number) => d.findIndex((a) => a[4] === tx * TILE && a[5] === ty * TILE);
    expect(order(-9, 1)).toBeGreaterThan(order(-9, 2));
    expect(order(-9, 1)).toBeGreaterThan(order(-9, 5));
  });

  it('paints no doorway outside the plot it is painting', () => {
    const outside = { ...geo, holes: new Map([...geo.holes, ['5,5', -1]]) } as Derived;
    const [art] = paintPlots(lay, outside, fakeImg);
    const at55 = ctxOf(art!.cv).calls.filter(
      (c) => c.op === 'drawImage' && c.args[5] === 5 * TILE && c.args[6] === 5 * TILE,
    );
    expect(at55).toEqual([]);
  });

  it("shows a door opened by hand with the room's floor, and the face under the room from its north wall pieces", () => {
    const d = draws();
    expect(src(d, -5, 4)).toEqual([[fl.x + 16, fl.y + 16, 16, 16]]);
    // the face: left end, middle, right end; the first row is the plain lower half of the top piece, twice
    const half = (tx: number, y: number) =>
      d.filter((a) => a[4] === tx * TILE && a[5] === y).map((a) => [a[0], a[1], a[2], a[3]]);
    expect(half(-9, 6 * TILE)).toEqual([[st.x, st.y + 8, 16, 8]]);
    expect(half(-9, 6 * TILE + 8)).toEqual([[st.x, st.y + 8, 16, 8]]);
    expect(half(-7, 6 * TILE)).toEqual([[st.x + 32, st.y + 8, 16, 8]]);
    expect(src(d, -8, 7)).toEqual([[st.x + 16, st.y + 16, 16, 16]]);
    // and it runs up over the lower half of the bottom wall, only where there is one
    expect(half(-9, 6 * TILE - 8)).toEqual([[st.x, st.y + 8, 16, 8]]);
    expect(half(-8, 6 * TILE - 8)).toEqual([]);
  });
});

describe('the rooms atlas', () => {
  it('loads the image once, and lets a missing one be tried again', async () => {
    const made: { src: string; onload?: () => void; onerror?: () => void }[] = [];
    vi.stubGlobal(
      'Image',
      class {
        src = '';
        onload?: () => void;
        onerror?: () => void;
        constructor() {
          made.push(this);
        }
      },
    );
    const a = loadRooms();
    expect(loadRooms()).toBe(a);
    expect(made).toHaveLength(1);
    made[0]!.onerror!();
    await expect(a).rejects.toThrow('rooms atlas missing');
    const b = loadRooms();
    expect(made).toHaveLength(2);
    expect(made[1]!.src).toBe(ROOMS_CATALOG.atlas);
    made[1]!.onload!();
    await expect(b).resolves.toBe(made[1]);
    vi.unstubAllGlobals();
  });
});

describe('the north wall over a shared column', () => {
  // two rooms side by side with different walls: the tile they share is painted once for each room (each clipped to its half)
  const rooms = [
    { id: 1, name: 'a', x: -10, y: 0, w: 5, h: 8, floor: 0, wall: 0 },
    { id: 2, name: 'b', x: -6, y: 0, w: 5, h: 8, floor: 0, wall: 1 },
  ];
  const shared: Layout = { ver: 1, map: 'v2', land: [plot], rooms, corridors: [] };
  const flatAt = (l: Layout, tx: number, ty: number) => {
    const art = paintPlots(l, derive(l), null)[0]!;
    return ctxOf(art.cv)
      .calls.filter((c) => c.op === 'fillRect' && c.args[0] === tx * TILE && c.args[1] === ty * TILE)
      .map((c) => c.fill);
  };
  it('is drawn in both rooms wall styles at the shared tile, and in one style elsewhere', () => {
    expect(flatAt(shared, -6, 0)).toEqual(expect.arrayContaining([wallStyle(0).flat, wallStyle(1).flat]));
    expect(flatAt(shared, -8, 0)).not.toContain(wallStyle(1).flat);
  });
  it('is one style when both rooms have the same wall', () => {
    const same: Layout = { ...shared, rooms: rooms.map((r) => ({ ...r, wall: 0 })) };
    expect(flatAt(same, -6, 0)).not.toContain(wallStyle(1).flat);
  });
});
