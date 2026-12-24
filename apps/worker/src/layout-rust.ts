import {
  type Anchor,
  chairSize,
  planLand as collectLand,
  DESK_REACH,
  type DeskPiece,
  isOfficeChair,
  LAND_TOUCH_MIN,
  type Layout,
  type LayoutOp,
  officeChairFace,
  type Plan,
  type PlanOp,
  type SeatFace,
  type TileRect,
  tableSize,
  checkLandDel as validateLandDel,
  checkPlan as validatePlan,
  WALL_MIN,
  type WallPlan,
} from '@tangwong/protocol';
import { bytes, scratchView, wasm } from './wasm';

// Tile coordinates and dimensions have much smaller limits than i16. Never
// truncate an out-of-range value to a different tile. IDs stay on the host.
function tile(n: number) {
  if (!Number.isInteger(n) || n < -32768 || n > 32767) throw new RangeError('Invalid layout coordinate');
  return n;
}

function put(view: DataView, index: number, r: TileRect) {
  const at = index * 8;
  view.setInt16(at, tile(r.x), true);
  view.setInt16(at + 2, tile(r.y), true);
  view.setInt16(at + 4, tile(r.w), true);
  view.setInt16(at + 6, tile(r.h), true);
}

function read(at: number, count: number): TileRect[] {
  const view = scratchView();
  if (count < 0 || at + count * 8 > view.byteLength) throw new RangeError('Invalid layout result');
  const rows: TileRect[] = [];
  for (let i = 0; i < count; i++, at += 8) {
    rows.push({
      x: view.getInt16(at, true),
      y: view.getInt16(at + 2, true),
      w: view.getInt16(at + 4, true),
      h: view.getInt16(at + 6, true),
    });
  }
  return rows;
}

// The protocol passes the current house as the first row, including after fusion.
export function connectedPlots(rows: readonly TileRect[]) {
  const view = scratchView();
  for (let i = 0; i < rows.length; i++) put(view, i, rows[i]!);
  const written = wasm.layout_connected(rows.length, LAND_TOUCH_MIN);
  if (written !== rows.length) throw new RangeError('Invalid plot count');
  const flags = bytes();
  const seen = new Set<number>();
  for (let i = 0; i < written; i++) if (flags[i]) seen.add(i);
  return seen;
}

export function tilesNotCovered(target: TileRect, covered: readonly TileRect[]) {
  const view = scratchView();
  put(view, 0, target);
  for (let i = 0; i < covered.length; i++) put(view, i + 1, covered[i]!);
  return read(0, wasm.layout_uncovered(1 + covered.length));
}

const geometry = { connected: connectedPlots, subtract: tilesNotCovered };

export function checkLandDel(layout: Layout, id: number, decor: readonly Anchor[]) {
  return validateLandDel(layout, id, decor, connectedPlots);
}

export function planLand(layout: Layout, plan: Plan) {
  return collectLand(layout, plan, tilesNotCovered);
}

export function checkPlan(layout: Layout, decor: readonly Anchor[], op: PlanOp, maxDecor: number) {
  return validatePlan(layout, decor, op, maxDecor, geometry);
}

export function planWalls(layout: Layout, op: Extract<LayoutOp, { t: 'wall.add' | 'wall.del' }>): WallPlan {
  const add = op.t === 'wall.add';
  const walls = layout.walls ?? [];
  // Adding a wall cannot remove doors. Only cuts need their room floor geometry.
  const doors = add ? [] : (layout.doors ?? []);
  const rooms = doors.length ? layout.rooms : [];
  const view = scratchView();
  put(view, 0, op);
  let row = 1;
  for (const group of [walls, doors, rooms]) for (const r of group) put(view, row++, r);
  const count = wasm.layout_walls(Number(add), walls.length, doors.length, rooms.length, WALL_MIN);
  const insert = read(walls.length + doors.length, count);
  const flags = bytes();
  const remove: number[] = [];
  const dropDoors: number[] = [];
  for (let i = 0; i < walls.length; i++) if (flags[i]) remove.push(walls[i]!.id);
  for (let i = 0; i < doors.length; i++) if (flags[walls.length + i]) dropDoors.push(doors[i]!.id);
  return { remove, insert, dropDoors };
}

const faces: Record<SeatFace, number> = { down: 0, up: 1, left: 2, right: 3 };

/** Match a whole furniture snapshot once. Preserve the first table in placement order, using the same
 * catalog dimensions as deskTable (stretched dimensions only apply to deskSurface). */
export function deskTables<T extends DeskPiece>(pieces: readonly T[]): Map<T, T> {
  const result = new Map<T, T>();
  const seats: T[] = [];
  const tables: T[] = [];
  const view = scratchView();
  let offset = 0;
  function write(index: number, size: { w: number; h: number }, face: number) {
    const p = pieces[index]!;
    view.setFloat64(offset, p.x, true);
    view.setFloat64(offset + 8, p.y, true);
    view.setUint8(offset + 16, size.w);
    view.setUint8(offset + 17, size.h);
    view.setUint8(offset + 18, face);
    view.setUint16(offset + 19, index, true);
    offset += 21;
  }
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i]!;
    if (!isOfficeChair(p.item)) continue;
    const face = officeChairFace(p.item, p.turn, p.flip);
    write(i, chairSize(face), faces[face]);
    seats.push(p);
  }
  if (!seats.length) return result;
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i]!;
    const size = tableSize(p.item);
    if (size) {
      write(i, size, 0);
      tables.push(p);
    }
  }
  if (!tables.length) return result;
  const n = wasm.layout_desks(seats.length, tables.length, DESK_REACH);
  if (n !== seats.length) throw new RangeError('Invalid chair count');
  const out = scratchView();
  for (let i = 0; i < n; i++) {
    const table = out.getUint16(i * 2, true);
    if (table) result.set(seats[i]!, tables[table - 1]!);
  }
  return result;
}
