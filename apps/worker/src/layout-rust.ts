import {
  type Anchor,
  type Check,
  chairSize,
  checkCorridorBounds,
  checkRoomBounds,
  checkWallBounds,
  checkWallDelBounds,
  doorsGoingWith as collectDoors,
  planLand as collectLand,
  DESK_REACH,
  type DeskPiece,
  doorwayProbe as deriveProbe,
  deskSurface,
  deskTopWidth,
  FACE_ROWS,
  houseRect,
  isOfficeChair,
  LAND_TOUCH_MIN,
  type Layout,
  type LayoutOp,
  type LayoutReason,
  MAX_WALLS,
  officeChairFace,
  onDeskSurface,
  overlaps,
  type Plan,
  type PlanOp,
  type PrefabOp,
  type Room,
  toggleDoor as resolveDoor,
  type SeatFace,
  SHARE_MIN,
  TILE,
  type TileRect,
  tableSize,
  checkLandDel as validateLandDel,
  checkPlan as validatePlan,
  checkPrefab as validatePrefab,
  WALL_MIN,
  type WallPlan,
} from '@tangwong/protocol';
import { containsFoot } from './spatial';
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

const rules = { checkRoom, checkCorridor, checkWall, doorwayProbe, orphanDoors };
const geometry = { connected: connectedPlots, subtract: tilesNotCovered, rules };

export function checkPrefab(layout: Layout, decor: readonly Anchor[], op: PrefabOp, maxDecor: number) {
  return validatePrefab(layout, decor, op, maxDecor, rules);
}

export function checkLandDel(layout: Layout, id: number, decor: readonly Anchor[]) {
  return validateLandDel(layout, id, decor, connectedPlots);
}

/** Scalar rule for legacy layouts outside the compact geometry format. Like the batch path, this
 * uses a single post-demolition snapshot and never mutates the input or retries a skipped plot. */
export function reclaimPlotsTS(layout: Layout, areas: readonly TileRect[], decor: readonly Anchor[]) {
  const remaining = { ...layout, land: layout.land.slice() };
  const remove: number[] = [];
  for (let i = remaining.land.length - 1; i >= 0; i--) {
    const p = remaining.land[i]!;
    if (!areas.some((a) => p.x >= a.x && p.y >= a.y && p.x + p.w <= a.x + a.w && p.y + p.h <= a.y + a.h)) continue;
    if (!validateLandDel(remaining, p.id, decor).ok) continue;
    remaining.land.splice(i, 1);
    remove.push(p.id);
  }
  return remove;
}

/** Return eligible plot IDs newest first. Only row positions cross the Wasm boundary. */
export function reclaimPlots(layout: Layout, areas: readonly TileRect[], decor: readonly Anchor[]) {
  const { land, rooms, corridors } = layout;
  if (!land.length || !areas.length) return [];
  // A single plot cannot benefit from sharing connectivity checks across candidates.
  if (land.length === 1) return reclaimPlotsTS(layout, areas, decor);
  const view = scratchView();
  const rows = 1 + land.length + areas.length + rooms.length + corridors.length + decor.length;
  if (land.length > 64 || rows * 8 > view.byteLength) return reclaimPlotsTS(layout, areas, decor);

  try {
    put(view, 0, houseRect(layout));
    let row = 1;
    for (const group of [land, areas, rooms, corridors]) for (const r of group) put(view, row++, r);
    // Same bottom-left pixel convention as anchorIn, including negative and fractional positions.
    for (const p of decor) {
      const at = row++ * 8;
      view.setInt16(at, tile(Math.floor(p.x / TILE)), true);
      view.setInt16(at + 2, tile(Math.floor((p.y - 1) / TILE)), true);
      view.setUint32(at + 4, 0, true);
    }
  } catch (err) {
    if (err instanceof RangeError) return reclaimPlotsTS(layout, areas, decor);
    throw err;
  }
  const n = wasm.layout_reclaim(
    land.length,
    areas.length,
    rooms.length,
    corridors.length,
    decor.length,
    LAND_TOUCH_MIN,
    FACE_ROWS,
  );
  if (n < 0 || n > land.length) throw new RangeError('Invalid plot removal count');
  const out = bytes();
  const remove: number[] = [];
  let previous = land.length;
  for (let i = 0; i < n; i++) {
    const index = out[i]!;
    if (index >= previous) throw new RangeError('Invalid plot removal order');
    remove.push(land[index]!.id);
    previous = index;
  }
  return remove;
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

// Shared protocol guards own sizes and quotas. Each geometry check packs only
// the groups it needs, with the target and previous footprint in rows 0 and 1.
const ops = { room: 1, edit: 2, move: 3, corridor: 4, wall: 5 };
const refusals = [
  'overlap',
  'no_land',
  'has_decor',
  'no_face',
  'has_wall',
  'not_inside',
] as const satisfies readonly LayoutReason[];
function inspect(
  op: keyof typeof ops,
  layout: Layout,
  r: TileRect,
  decor: readonly Anchor[],
  previous?: Room,
  ignore = previous?.id,
): Check {
  const view = scratchView();
  const footprint = op === 'room' || op === 'edit' || op === 'move';
  const walls = op === 'edit' || op === 'wall' ? (layout.walls ?? []) : [];
  put(view, 0, r);
  put(view, 1, previous ?? r);
  let row = 2;
  // Plot coverage only depends on tiles inside the footprint and its south face.
  const area = footprint ? { x: r.x, y: r.y, w: r.w, h: r.h + FACE_ROWS } : r;
  if (op !== 'wall') {
    for (const p of layout.land) if (overlaps(area, p)) put(view, row++, p);
  }
  const plots = row - 2;
  let rooms = 0;
  if (footprint || op === 'wall') {
    for (const q of layout.rooms)
      if (q.id !== ignore) {
        put(view, row++, q);
        rooms++;
      }
  }
  for (const w of walls) put(view, row++, w);
  // Reject unrelated anchors before packing. Resizing must also retain
  // pieces left behind in the original room. Keep the original row order.
  const old = op === 'edit' ? previous! : area;
  const x0 = Math.min(old.x, area.x) * TILE,
    x1 = Math.max(old.x + old.w, area.x + area.w) * TILE;
  const y0 = Math.min(old.y, area.y) * TILE,
    y1 = Math.max(old.y + old.h, area.y + area.h) * TILE;
  const firstFoot = row;
  for (let i = 0; i < decor.length; i++) {
    const d = decor[i]!;
    const y = d.y - 1;
    if (y < y0 || y >= y1 || d.x < x0 || d.x >= x1) continue;
    const start = row++ * 8;
    view.setInt16(start, tile(Math.floor(d.x / TILE)), true);
    view.setInt16(start + 2, tile(Math.floor(y / TILE)), true);
    view.setUint32(start + 4, 0, true);
  }
  const edge = layout.map === 'v2' ? SHARE_MIN : 0;
  const code = wasm.layout_check(ops[op], plots, rooms, walls.length, row - firstFoot, edge, FACE_ROWS);
  if (code === 0) return { ok: true };
  const reason = refusals[code - 1];
  if (!reason) throw new RangeError('Invalid geometry result');
  return { ok: false, reason };
}

export function checkRoom(layout: Layout, r: TileRect, decor: readonly Anchor[], ignore?: number): Check {
  const bounds = checkRoomBounds(layout, r, ignore);
  return bounds.ok ? inspect('room', layout, r, decor, undefined, ignore) : bounds;
}

export function checkRoomEdit(layout: Layout, id: number, r: TileRect, decor: readonly Anchor[]): Check {
  const old = layout.rooms.find((q) => q.id === id);
  if (!old) return { ok: false, reason: 'missing' };
  const bounds = checkRoomBounds(layout, r, id);
  return bounds.ok ? inspect('edit', layout, r, decor, old) : bounds;
}

export function checkRoomMove(layout: Layout, id: number, x: number, y: number, decor: readonly Anchor[]): Check {
  const old = layout.rooms.find((q) => q.id === id);
  if (!old) return { ok: false, reason: 'missing' };
  const r = { x, y, w: old.w, h: old.h };
  const bounds = checkRoomBounds(layout, r, id);
  return bounds.ok ? inspect('move', layout, r, decor, old) : bounds;
}

export function checkCorridor(layout: Layout, r: TileRect, decor: readonly Anchor[], wide = false): Check {
  const bounds = checkCorridorBounds(layout, r, wide);
  return bounds.ok ? inspect('corridor', layout, r, decor) : bounds;
}

export function checkWall(layout: Layout, r: TileRect, decor: readonly Anchor[]): Check {
  const bounds = checkWallBounds(r);
  if (!bounds.ok) return bounds;
  const verdict = inspect('wall', layout, r, decor);
  return verdict.ok && (layout.walls ?? []).length >= MAX_WALLS ? { ok: false, reason: 'limit' } : verdict;
}

/** Use the cut itself as the hit test, so validation never repacks the same walls. */
export function checkedWalls(
  layout: Layout,
  op: Extract<LayoutOp, { t: 'wall.del' | 'wall.add' }>,
  decor: readonly Anchor[],
) {
  const check = op.t === 'wall.add' ? checkWall(layout, op, decor) : checkWallDelBounds(op);
  if (!check.ok) return check;
  const plan = planWalls(layout, op);
  if (op.t === 'wall.del' && !plan.remove.length) return { ok: false, reason: 'missing' } as const;
  return { ok: true, plan } as const;
}

function doorQuery(layout: Layout, tx: number, ty: number, orphans: boolean) {
  const view = scratchView();
  put(view, 0, { x: tx, y: ty, w: 1, h: 1 });
  const rooms = layout.rooms;
  const walls = layout.walls ?? [];
  const doors = layout.doors ?? [];
  const corridors = orphans ? [] : layout.corridors;
  let row = 1;
  for (const group of [rooms, walls, doors, corridors]) for (const r of group) put(view, row++, r);
  const result = wasm.layout_doors(rooms.length, walls.length, doors.length, corridors.length, Number(orphans));
  if (result < 0) throw new RangeError('Invalid door layout');
  return result;
}

export function orphanDoors(layout: Layout) {
  const doors = layout.doors ?? [];
  if (!doors.length) return [];
  const count = doorQuery(layout, 0, 0, true);
  if (count !== doors.length) throw new RangeError('Invalid door count');
  const flags = bytes();
  return doors.filter((_, i) => !!flags[i]);
}

export function doorsGoingWith(layout: Layout, room: Room, also: readonly number[] = []) {
  return collectDoors(layout, room, also, orphanDoors);
}

// Manual doors use a nonpositive marker. Positive corridor IDs always win
// where a door and corridor coincide. The mask is a value, never a Wasm view.
function doorwayProbe(layout: Layout, tx: number, ty: number) {
  if (layout.corridors.some((c) => c.id <= 0) || layout.rooms.some((r) => r.id < 0)) return deriveProbe(layout, tx, ty);
  const mask = doorQuery(layout, tx, ty, false);
  return (x: number, y: number) => {
    const code = (mask >> (2 * (3 * (y - ty + 1) + (x - tx + 1)))) & 3;
    return code === 2 ? 1 : code === 1 ? -1 : undefined;
  };
}

export function toggleDoor(layout: Layout, tx: number, ty: number) {
  return resolveDoor(layout, tx, ty, doorwayProbe);
}

/** An unassigned piece can belong to several overlapping desks. Pick the
 * first chair in the original order, without rescanning every desk's contents. */
export function looseDeskChair<T extends DeskPiece>(piece: T, rows: readonly T[]): T | undefined {
  if (piece.desk !== undefined || deskTopWidth(piece.item) === undefined) return undefined;
  for (const [chair, table] of deskTables(rows)) {
    if (piece !== chair && piece !== table && onDeskSurface(piece, deskSurface(table))) return chair;
  }
  return undefined;
}

/** Classify a single furniture snapshot. Preserve placement order, including
 * both copies of a piece on a shared wall. Ownership remains on the host. */
export function groupDecor<T extends Anchor>(areas: readonly TileRect[], pieces: readonly T[]): T[][] {
  const view = scratchView();
  const start = areas.length * 8;
  if (!areas.length || !pieces.length) return areas.map(() => []);
  // Legacy out-of-range geometry and tiny lookups use the existing scalar rule.
  if (
    areas.length === 1 ||
    areas.length > 64 ||
    start + pieces.length * 16 > view.byteLength ||
    areas.some((r) => ![r.x, r.y, r.w, r.h].every((n) => Number.isInteger(n) && n >= -32768 && n <= 32767))
  ) {
    return areas.map((r) => pieces.filter((p) => containsFoot(r, p.x, p.y)));
  }
  for (let i = 0; i < areas.length; i++) put(view, i, areas[i]!);
  for (let i = 0; i < pieces.length; i++) {
    const offset = start + i * 16;
    view.setFloat64(offset, pieces[i]!.x, true);
    view.setFloat64(offset + 8, pieces[i]!.y, true);
  }
  if (wasm.layout_groups(areas.length, pieces.length, TILE) !== pieces.length)
    throw new RangeError('Invalid layout membership count');
  const out = scratchView();
  const groups = areas.map((): T[] => []);
  for (let i = 0; i < pieces.length; i++) {
    for (let base = 0; base < areas.length; base += 32) {
      let bits = out.getUint32(start + i * 16 + base / 8, true);
      while (bits) {
        const index = 31 - Math.clz32(bits & -bits);
        groups[base + index]!.push(pieces[i]!);
        bits &= bits - 1;
      }
    }
  }
  return groups;
}
