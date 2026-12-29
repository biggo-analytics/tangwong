// The room builder on the map: the atlas of LimeZu floors and walls, and the painting of land, floors, walls and
// doors into one small canvas per land plot (so a big estate never needs one huge canvas). The rules and the
// geometry come from @tangwong/protocol (layout.ts); this file only draws.
import {
  AREA_FLOOR_STYLES,
  AREA_PATCHES,
  type AreaPatch,
  type Derived,
  type Layout,
  type Plot,
  TILE,
  type TileRect,
  type WallTile,
} from '@tangwong/protocol';
import * as A from '../art/art.js';
import catalog from '../art/rooms.json';

export interface RoomsCatalog {
  source: string;
  atlas: string;
  floors: { id: string; name: string; x: number; y: number; flat: string }[];
  walls: { id: string; name: string; x: number; y: number; flat: string; cap: string; outline: string }[];
}
export const ROOMS_CATALOG = catalog as RoomsCatalog;
export const ROOMS_CREDIT = 'ชุดพื้นและผนัง: LimeZu · limezu.itch.io';
/** Style ids go up to 31; the catalog maps them onto what it has. */
export const floorStyle = (id: number) => ROOMS_CATALOG.floors[id % ROOMS_CATALOG.floors.length]!;
export const wallStyle = (id: number) => ROOMS_CATALOG.walls[id % ROOMS_CATALOG.walls.length]!;

let atlas: Promise<HTMLImageElement> | null = null;
/** The atlas image, loaded once. Rejects when it is missing (a build without the bought pack): flat colours then. */
export function loadRooms(): Promise<HTMLImageElement> {
  atlas ??= new Promise((ok, fail) => {
    const img = new Image();
    img.onload = () => ok(img);
    img.onerror = () => {
      atlas = null;
      fail(new Error('rooms atlas missing'));
    };
    img.src = catalog.atlas;
  });
  return atlas;
}

/** One land plot, painted. (x, y) is its top-left corner in map px. */
export interface PlotArt {
  id: number;
  x: number;
  y: number;
  cv: HTMLCanvasElement;
}

const END_X = { L: 0, M: 16, R: 32, S: 48 } as const;

/** The tiles of one of an area's ground patches (the plot of an area starts at 0, 0). */
export const patchTiles = (p: AreaPatch, plot: { w: number; h: number }): TileRect => ({
  x: Math.round(p.x * plot.w),
  y: Math.round(p.y * plot.h),
  w: Math.max(1, Math.round(p.w * plot.w)),
  h: Math.max(1, Math.round(p.h * plot.h)),
});

/** Paint every plot with its lawn, corridors, room floors, walls and door openings. */
export function paintPlots(layout: Layout, geo: Derived, img: HTMLImageElement | null): PlotArt[] {
  return layout.land.map((plot) => paintPlot(plot, layout, geo, img));
}

/**
 * What lies under a doorway when its door is open: the floor, as the tiles would look with no wall and no face over
 * them (`geo` is the geometry with the doors open). One small canvas for the tile rectangle.
 */
export function paintOpening(
  r: TileRect,
  layout: Layout,
  geo: Derived,
  img: HTMLImageElement | null,
): HTMLCanvasElement {
  return paintPlot({ id: 900 + r.x + r.y, ...r }, layout, geo, img, false).cv;
}

function paintPlot(plot: Plot, layout: Layout, geo: Derived, img: HTMLImageElement | null, faces = true): PlotArt {
  const cv = A.mk(plot.w * TILE, plot.h * TILE);
  const g = cv.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  g.translate(-plot.x * TILE, -plot.y * TILE);
  const R = A.rectFn(g);
  // a house with no first house (map v3) has no lawn: land that no room or corridor covers is plain walkway floor
  const bare = layout.map === 'v3';
  const area = layout.ground;
  if (!bare || area?.floor === 'grass')
    A.lawn(g, A.mulberry32(plot.id * 7919 + 13), plot.x * TILE, plot.y * TILE, plot.w * TILE, plot.h * TILE);
  const inPlot = (tx: number, ty: number) =>
    tx >= plot.x && tx < plot.x + plot.w && ty >= plot.y && ty < plot.y + plot.h;
  const each = (r: TileRect, fn: (tx: number, ty: number) => void) => {
    for (let ty = Math.max(r.y, plot.y); ty < Math.min(r.y + r.h, plot.y + plot.h); ty++)
      for (let tx = Math.max(r.x, plot.x); tx < Math.min(r.x + r.w, plot.x + plot.w); tx++) fn(tx, ty);
  };

  /** One floor tile. `edge`: shadow from the wall above and/or on the left (the pack bakes it into the tile). */
  const floor = (style: number, tx: number, ty: number, top: boolean, left: boolean) => {
    const f = floorStyle(style);
    if (!img) {
      R(tx * TILE, ty * TILE, TILE, TILE, f.flat);
      return;
    }
    const sx = f.x + (left ? 0 : 16);
    const sy = f.y + (top ? 0 : 16);
    g.drawImage(img, sx, sy, TILE, TILE, tx * TILE, ty * TILE, TILE, TILE);
  };
  if (area) {
    const style = area.floor === 'grass' ? null : AREA_FLOOR_STYLES[area.floor];
    if (style !== null) each(plot, (tx, ty) => floor(style, tx, ty, false, false));
    for (const p of AREA_PATCHES[area.kind] ?? [])
      each(patchTiles(p, plot), (tx, ty) => floor(p.style, tx, ty, false, false));
  } else if (bare) {
    const ground = layout.corridors[0]?.floor ?? 0;
    each(plot, (tx, ty) => floor(ground, tx, ty, false, false));
  }
  for (const c of layout.corridors) each(c, (tx, ty) => floor(c.floor, tx, ty, false, false));

  // a door opened by a corridor shows its floor; one opened by hand (minus the room id) shows the room's
  const corridorFloor = (id: number) =>
    id < 0
      ? (layout.rooms.find((r) => r.id === -id)?.floor ?? 0)
      : (layout.corridors.find((c) => c.id === id)?.floor ?? 0);
  for (const room of geo.rooms) {
    const { inner } = room;
    each(inner, (tx, ty) => {
      const top = ty === inner.y && !geo.holes.has(`${tx},${ty - 1}`);
      const left = tx === inner.x && !geo.holes.has(`${tx - 1},${ty}`);
      floor(room.floor, tx, ty, top, left);
    });
  }
  // door openings show the corridor's floor, right through the wall
  for (const [key, cid] of geo.holes) {
    const [tx, ty] = key.split(',').map(Number) as [number, number];
    if (inPlot(tx, ty)) floor(corridorFloor(cid), tx, ty, false, false);
  }

  // a doorway in a side wall shows the floor outside it (the hallway's) when a corridor is there, not the room's own
  const corridorAt = (tx: number, ty: number) =>
    layout.corridors.find((c) => tx >= c.x && tx < c.x + c.w && ty >= c.y && ty < c.y + c.h);
  // (the door itself, shut or open, is drawn by door-art.ts on top)
  for (const d of geo.doors) {
    if (d.inner || (d.side !== 'w' && d.side !== 'e')) continue;
    const out = corridorAt(d.side === 'e' ? d.x + 1 : d.x - 1, d.y);
    if (out) for (let ty = d.y; ty < d.y + d.h; ty++) if (inPlot(d.x, ty)) floor(out.floor, d.x, ty, false, false);
  }

  const wallOf = new Map(geo.rooms.map((r) => [r.id, r.wall]));
  const draw = (w: WallTile, owner = w.room) => {
    if (!inPlot(w.tx, w.ty)) return;
    const st = wallStyle(wallOf.get(owner) ?? 0);
    const dx = w.tx * TILE;
    const dy = w.ty * TILE;
    if (!img) return flatWall(R, st, w, dx, dy);
    let sx = st.x;
    let sy = st.y;
    if (w.part === 'n0') sx += END_X[w.end as keyof typeof END_X];
    else if (w.part === 'n1') {
      sx += END_X[w.end as keyof typeof END_X];
      sy += 16;
    } else if (w.part === 'bot' || w.part === 'ih') {
      // a wall drawn inside a room is the bottom wall's piece: cap on top, face below, one tile tall
      sx += END_X[w.end as keyof typeof END_X];
      sy += 32;
    } else {
      sx += w.end === 'T' || w.end === 'S' ? 80 : w.end === 'B' ? 96 : 64;
    }
    g.drawImage(img, sx, sy, TILE, TILE, dx, dy, TILE, TILE);
    // a side piece cut at both ends (a wall tile between two doors) also needs its lower outline
    if ((w.part === 'side' || w.part === 'iv') && w.end === 'S') R(dx, dy + 15, TILE, 1, st.outline);
  };
  // a wall two rooms share side by side is drawn thin, like the top of a wall: each room's floor runs up to it, one
  // outlined strip in the middle, and it runs into the cap of the wall row above and below (so every room gets its
  // own inside corner, and where it meets a shared horizontal wall the tops cross as one T or +)
  const inShared = (tx: number, ty: number) => geo.sharedCols.some((r) => tx === r.x && ty >= r.y && ty < r.y + r.h);
  const thin = new Set<string>();
  const wallAtTile = new Map(geo.walls.map((w) => [`${w.tx},${w.ty}`, w]));
  for (const w of geo.walls) {
    if (w.part !== 'side' || !inShared(w.tx, w.ty) || !inPlot(w.tx, w.ty)) continue;
    thin.add(`${w.tx},${w.ty}`);
    const left = geo.rooms.find(
      (r) =>
        r.footprint.x + r.footprint.w - 1 === w.tx && w.ty >= r.footprint.y && w.ty < r.footprint.y + r.footprint.h,
    );
    const right = geo.rooms.find(
      (r) => r.footprint.x === w.tx && w.ty >= r.footprint.y && w.ty < r.footprint.y + r.footprint.h,
    );
    const dx = w.tx * TILE;
    const dy = w.ty * TILE;
    for (const [room, half] of [
      [left, 0],
      [right, 1],
    ] as const) {
      if (!room) continue;
      g.save();
      g.beginPath();
      g.rect(dx + half * 8, dy, 8, TILE);
      g.clip();
      floor(room.floor, w.tx, w.ty, false, false);
      g.restore();
    }
    const st = wallStyle(wallOf.get(w.room) ?? 0);
    R(dx + 5, dy, 6, TILE, st.outline);
    R(dx + 6, dy, 4, TILE, st.cap);
    // an end that meets no wall row (a doorway) is closed with the outline
    const up = wallAtTile.get(`${w.tx},${w.ty - 1}`);
    const down = wallAtTile.get(`${w.tx},${w.ty + 1}`);
    if (!up || up.part === 'side') {
      if (!up) R(dx + 5, dy, 6, 1, st.outline);
    }
    if (!down) R(dx + 5, dy + TILE - 1, 6, 1, st.outline);
  }
  // sides and the south wall first, the north faces over them
  for (const w of geo.walls) {
    if (w.part === 'side' && thin.has(`${w.tx},${w.ty}`)) continue;
    if (w.part === 'side' || w.part === 'bot' || w.part === 'ih' || w.part === 'iv') draw(w);
  }
  // where the north walls of two rooms meet over a shared column the tile belongs to both: each room's wall style fills
  // its own half, so the wall of one room does not run a whole tile on into the other's (the thin wall below is centred)
  const north = (w: WallTile) => {
    const meets = (r: (typeof geo.rooms)[number]) => w.ty >= r.footprint.y && w.ty < r.footprint.y + 2;
    const left = inShared(w.tx, w.ty)
      ? geo.rooms.find((r) => r.footprint.x + r.footprint.w - 1 === w.tx && meets(r))
      : undefined;
    const right = left ? geo.rooms.find((r) => r.footprint.x === w.tx && meets(r)) : undefined;
    if (!left || !right || (wallOf.get(left.id) ?? 0) === (wallOf.get(right.id) ?? 0)) return draw(w);
    for (const [r, half] of [
      [left, 0],
      [right, 1],
    ] as const) {
      g.save();
      g.beginPath();
      g.rect(w.tx * TILE + half * 8, w.ty * TILE, 8, TILE);
      g.clip();
      draw(w, r.id);
      g.restore();
    }
  };
  for (const w of geo.walls) if (w.part === 'n0' || w.part === 'n1') north(w);
  // the tall outside face under each room's south wall, one wall with the bottom row above it: that row keeps the only
  // cap, its lower half and the first face row are the plain body of the north piece (its lower 8 px, repeated), and the
  // second face row is the lower north piece
  if (faces)
    for (const f of geo.faces) {
      const st = wallStyle(wallOf.get(f.room) ?? 0);
      // a face cut short by a neighbour's wall (shared walls) lists the tiles it keeps and how each one ends
      const cols: { tx: number; end?: keyof typeof END_X }[] =
        f.tiles ?? Array.from({ length: f.rect.w }, (_, i) => ({ tx: f.rect.x + i }));
      for (const { tx, end: shared } of cols) {
        const end = shared ?? (tx === f.rect.x ? 'L' : tx === f.rect.x + f.rect.w - 1 ? 'R' : 'M');
        const ty = f.rect.y;
        const dx = tx * TILE;
        const dy = ty * TILE;
        // (a doorway cut through the bottom row keeps its floor)
        const join = wallAtTile.get(`${tx},${ty - 1}`)?.part === 'bot';
        const body: WallTile = { tx, ty, part: 'n1', end, room: f.room };
        if (inPlot(tx, ty)) {
          if (!img) {
            if (join) flatWall(R, st, body, dx, dy - TILE / 2);
            flatWall(R, st, body, dx, dy);
          } else
            for (const up of join ? [-8, 0, 8] : [0, 8])
              g.drawImage(img, st.x + END_X[end], st.y + 8, TILE, 8, dx, dy + up, TILE, 8);
        }
        if (!inPlot(tx, ty + 1)) continue;
        if (!img) flatWall(R, st, body, dx, dy + TILE);
        else g.drawImage(img, st.x + END_X[end], st.y + TILE, TILE, TILE, dx, dy + TILE, TILE, TILE);
      }
    }
  return { id: plot.id, x: plot.x * TILE, y: plot.y * TILE, cv };
}

/** Walls without the pack: flat colours with the same outline and cap. */
function flatWall(
  R: (x: number, y: number, w: number, h: number, c: string) => void,
  st: ReturnType<typeof wallStyle>,
  w: WallTile,
  x: number,
  y: number,
) {
  R(x, y, TILE, TILE, st.flat);
  if (w.part === 'n0') {
    R(x, y + 1, TILE, 6, st.cap);
    R(x, y, TILE, 1, st.outline);
    R(x, y + 7, TILE, 1, st.outline);
  }
  if (w.part === 'bot' || w.part === 'ih') {
    R(x, y + 1, TILE, 4, st.cap);
    R(x, y, TILE, 1, st.outline);
    R(x, y + 5, TILE, 1, st.outline);
    R(x, y + TILE - 1, TILE, 1, st.outline);
  }
  const side = w.part === 'side' || w.part === 'iv';
  if (side || w.end === 'L' || w.end === 'S') R(x, y, 1, TILE, st.outline);
  if (side || w.end === 'R' || w.end === 'S') R(x + TILE - 1, y, 1, TILE, st.outline);
}

/** A shared side wall is drawn thin (see paintPlot): its 6 px strip sits in the middle of the tile, so each room's floor shows up to 5 px past its own floor tiles. */
export const SHARED_WALL_REACH = 5;

/**
 * The dashed outline of a room's zone (map px): the floor as it is drawn. Where a neighbour shares the wall on a side,
 * the floor runs on to the thin wall, so the line moves out by that much; the zone itself (who is inside) is unchanged.
 */
export function outlineOf(
  geo: Pick<Derived, 'sharedCols'>,
  zone: [number, number, number, number],
): [number, number, number, number] {
  const [x, y, w, h] = zone;
  const rows = (tx: number) => geo.sharedCols.some((c) => tx === c.x && c.y < (y + h) / TILE && c.y + c.h > y / TILE);
  const right = rows((x + w) / TILE) ? SHARED_WALL_REACH : 0;
  const left = rows(x / TILE - 1) ? SHARED_WALL_REACH : 0;
  return [x - left, y, w + left + right, h];
}

/**
 * The areas lit evenly at night (map px rects): the ones the map already has (the space under the house, the meeting
 * room) plus every built room's floor and every corridor, so every indoor space is as bright as the space under the house.
 */
export function litAreas(
  base: [number, number, number, number][],
  rooms: readonly { inner: TileRect }[],
  corridors: readonly TileRect[],
): [number, number, number, number][] {
  const tiles = [...rooms.map((r) => r.inner), ...corridors];
  return [
    ...base,
    ...tiles.map((t): [number, number, number, number] => [t.x * TILE, t.y * TILE, t.w * TILE, t.h * TILE]),
  ];
}
