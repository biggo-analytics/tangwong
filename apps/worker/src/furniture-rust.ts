import {
  DESK_SLACK,
  type DeskPiece,
  deskSurface,
  deskTable,
  deskTopWidth,
  isDeskItem,
  MAX_DECOR,
  onDeskSurface,
  ridersOf,
  tableSize,
} from '@tangwong/protocol';
import { deskTables } from './layout-rust';
import { bytes, scratchView, wasm } from './wasm';

type Piece = DeskPiece & { id: number };

/** Classify an id-ordered snapshot once. A loose monitor can ride on two
 * overlapping tables, but it belongs to the first matching chair only. */
export function furnitureLinks<T extends Piece>(rows: readonly T[]) {
  const byId = new Map<number, T>();
  for (const p of rows) byId.set(p.id, p);
  const tables: T[] = [];
  const things: T[] = [];
  const chairs = new Map<number, T>();
  const contents = new Map<number, number[]>();
  for (const p of rows) {
    if (tableSize(p.item)) tables.push(p);
    if (deskTopWidth(p.item) !== undefined) things.push(p);
    if (p.desk !== undefined) {
      const chair = byId.get(p.desk);
      if (chair) chairs.set(p.id, chair);
      if (!chair || !isDeskItem(chair.item)) continue;
      const items = contents.get(p.desk) ?? [];
      items.push(p.id);
      contents.set(p.desk, items);
    }
  }
  const result = { byId, chairs, contents };
  if (!things.length || !tables.length) return result;
  // Larger legacy snapshots must not overflow the fixed-size numeric interface.
  if (rows.length > MAX_DECOR || things.length * tables.length < 8) {
    const desks = new Set<T>();
    for (const c of rows) {
      if (!isDeskItem(c.item)) continue;
      const t = deskTable(c, rows);
      if (!t) continue;
      desks.add(t);
      const surface = deskSurface(t);
      for (const p of things)
        if (p.desk === undefined && !chairs.has(p.id) && onDeskSurface(p, surface)) chairs.set(p.id, c);
    }
    for (const t of tables) {
      // A legacy catalog id can match both predicates. A chair takes only its assigned pieces.
      if (isDeskItem(t.item)) continue;
      contents.set(
        t.id,
        ridersOf(t, rows, desks.has(t)).map((p) => p.id),
      );
    }
    return result;
  }
  const matched = deskTables(rows);
  const first = new Map<T, number>();
  for (let i = 0; i < rows.length; i++) {
    const table = matched.get(rows[i]!);
    if (table && !first.has(table)) first.set(table, i + 1);
  }
  const data = scratchView();
  let offset = 0;
  for (const t of tables) {
    const s = deskSurface(t);
    data.setFloat64(offset, s.x0 - DESK_SLACK, true);
    data.setFloat64(offset + 8, s.x1 + DESK_SLACK, true);
    data.setFloat64(offset + 16, s.baseMin - 2, true);
    data.setFloat64(offset + 24, s.baseMax + 2, true);
    data.setUint16(offset + 32, first.get(t) ?? 0, true);
    offset += 34;
  }
  for (const p of things) {
    data.setFloat64(offset, p.x, true);
    data.setFloat64(offset + 8, p.y, true);
    data.setUint8(offset + 16, deskTopWidth(p.item)!);
    data.setUint8(offset + 17, Number(p.desk !== undefined));
    offset += 18;
  }
  const stride = Math.ceil(things.length / 8);
  if (wasm.furniture_links(tables.length, things.length) !== things.length * 2 + tables.length * stride)
    throw new RangeError('Invalid furniture snapshot');
  const out = scratchView();
  for (let i = 0; i < things.length; i++) {
    const chair = out.getUint16(2 * i, true);
    if (chair) chairs.set(things[i]!.id, rows[chair - 1]!);
  }
  for (let j = 0; j < tables.length; j++) {
    if (isDeskItem(tables[j]!.item)) continue;
    const start = 2 * things.length + j * stride;
    const items: number[] = [];
    // Most surfaces have very few riders. Consume only the set bits in
    // ascending order, preserving the original snapshot order within a byte.
    for (let byte = 0; byte < stride; byte++) {
      for (let bits = out.getUint8(start + byte); bits; bits &= bits - 1) {
        const bit = 31 - Math.clz32(bits & -bits);
        items.push(things[byte * 8 + bit]!.id);
      }
    }
    contents.set(tables[j]!.id, items);
  }
  return result;
}

type Spot = Pick<Piece, 'item' | 'x' | 'y' | 'id'>;

/** Keep SQL order and consume a spot only for an available, permitted item. */
export function restoreSpots(live: readonly Piece[], candidates: readonly Spot[]) {
  const chosen = new Set<number>();
  const free = MAX_DECOR - live.length;
  if (free <= 0 || !candidates.length) return chosen;
  const spots: Spot[] = live.filter((p) => p.desk === undefined);
  if (candidates.length < 8 || candidates.length > MAX_DECOR) {
    for (const item of candidates) {
      if (chosen.size === free) break;
      if (spots.some((p) => p.x === item.x && p.y === item.y && p.item === item.item)) continue;
      spots.push(item);
      chosen.add(item.id);
    }
    return chosen;
  }
  const keys = new Map<string, number>();
  const view = scratchView();
  let offset = 0;
  function write(p: Spot) {
    if (!keys.has(p.item)) keys.set(p.item, keys.size);
    view.setFloat64(offset, p.x, true);
    view.setFloat64(offset + 8, p.y, true);
    view.setUint16(offset + 16, keys.get(p.item)!, true);
    offset += 18;
  }
  for (const p of spots) write(p);
  for (const p of candidates) write(p);
  if (wasm.furniture_restore(spots.length, candidates.length, free) !== candidates.length)
    throw new RangeError('Invalid restoration plan');
  const out = bytes();
  for (let i = 0; i < candidates.length; i++) if (out[i]) chosen.add(candidates[i]!.id);
  return chosen;
}
