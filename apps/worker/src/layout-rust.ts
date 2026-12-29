import {
  type Anchor,
  chairSize,
  DESK_REACH,
  type DeskPiece,
  deskSurface,
  deskTopWidth,
  FACE_ROWS,
  houseRect,
  isOfficeChair,
  LAND_TOUCH_MIN,
  type Layout,
  officeChairFace,
  onDeskSurface,
  type SeatFace,
  TILE,
  type TileRect,
  tableSize,
  checkLandDel as validateLandDel,
} from '@tangwong/protocol';
import { layoutRules, put, tile } from '@tangwong/protocol/layout-wasm';
import { containsFoot } from './spatial';
import { bytes, scratchView, wasm } from './wasm';

export const {
  connectedPlots,
  tilesNotCovered,
  checkPrefab,
  checkLandDel,
  planLand,
  checkPlan,
  planWalls,
  checkRoom,
  checkRoomEdit,
  checkRoomMove,
  checkCorridor,
  checkWall,
  checkedWalls,
  orphanDoors,
  doorsGoingWith,
  toggleDoor,
} = layoutRules({ bytes, scratchView, wasm });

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
  // A single plot cannot benefit from sharing connectivity checks across candidates; a map v3 house has no first house to seed the
  // Wasm check with (its first plot is the seed), which only the scalar rule knows.
  if (land.length === 1 || layout.map === 'v3') return reclaimPlotsTS(layout, areas, decor);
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
