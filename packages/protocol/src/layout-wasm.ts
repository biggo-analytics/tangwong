import {
  type Anchor,
  type Check,
  checkCorridorBounds,
  checkRoomBounds,
  checkWallBounds,
  checkWallDelBounds,
  doorsGoingWith as collectDoors,
  planLand as collectLand,
  doorwayProbe as deriveProbe,
  FACE_ROWS,
  LAND_TOUCH_MIN,
  type Layout,
  type LayoutOp,
  type LayoutReason,
  MAX_WALLS,
  overlaps,
  type Plan,
  type PlanOp,
  type PrefabOp,
  type Room,
  toggleDoor as resolveDoor,
  SHARE_MIN,
  TILE,
  type TileRect,
  checkLandDel as validateLandDel,
  checkPlan as validatePlan,
  checkPrefab as validatePrefab,
  WALL_MIN,
  type WallPlan,
} from './index';
import { mapOf } from './map';
/** Both hosts provide a synchronous 64 KiB scratch area. Keep storage, loading and Wasm lifetimes in the host. */
export interface LayoutRuntime {
  bytes(): Uint8Array;
  scratchView(): DataView;
  wasm: {
    layout_connected(count: number, edge: number): number;
    layout_uncovered(count: number): number;
    layout_check(
      op: number,
      plots: number,
      rooms: number,
      walls: number,
      feet: number,
      edge: number,
      face: number,
    ): number;
    layout_doors(rooms: number, walls: number, doors: number, corridors: number, orphans: number): number;
    layout_walls(add: number, walls: number, doors: number, rooms: number, min: number): number;
  };
}

// Tile coordinates and dimensions have much smaller limits than i16. Never
// truncate an out-of-range value to a different tile. IDs stay on the host.
export function tile(n: number) {
  if (!Number.isInteger(n) || n < -32768 || n > 32767) throw new RangeError('Invalid layout coordinate');
  return n;
}

export function put(view: DataView, index: number, r: TileRect) {
  const at = index * 8;
  view.setInt16(at, tile(r.x), true);
  view.setInt16(at + 2, tile(r.y), true);
  view.setInt16(at + 4, tile(r.w), true);
  view.setInt16(at + 6, tile(r.h), true);
}

export function layoutRules({ bytes, scratchView, wasm }: LayoutRuntime) {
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
  function connectedPlots(rows: readonly TileRect[]) {
    const view = scratchView();
    for (let i = 0; i < rows.length; i++) put(view, i, rows[i]!);
    const written = wasm.layout_connected(rows.length, LAND_TOUCH_MIN);
    if (written !== rows.length) throw new RangeError('Invalid plot count');
    const flags = bytes();
    const seen = new Set<number>();
    for (let i = 0; i < written; i++) if (flags[i]) seen.add(i);
    return seen;
  }

  function tilesNotCovered(target: TileRect, covered: readonly TileRect[]) {
    const view = scratchView();
    put(view, 0, target);
    for (let i = 0; i < covered.length; i++) put(view, i + 1, covered[i]!);
    return read(0, wasm.layout_uncovered(1 + covered.length));
  }

  const rules = { checkRoom, checkCorridor, checkWall, doorwayProbe, orphanDoors };
  const geometry = { connected: connectedPlots, subtract: tilesNotCovered, rules };

  function checkPrefab(layout: Layout, decor: readonly Anchor[], op: PrefabOp, maxDecor: number) {
    return validatePrefab(layout, decor, op, maxDecor, rules);
  }

  function checkLandDel(layout: Layout, id: number, decor: readonly Anchor[]) {
    return validateLandDel(layout, id, decor, connectedPlots);
  }

  function planLand(layout: Layout, plan: Plan) {
    return collectLand(layout, plan, tilesNotCovered);
  }

  function checkPlan(layout: Layout, decor: readonly Anchor[], op: PlanOp, maxDecor: number) {
    return validatePlan(layout, decor, op, maxDecor, geometry);
  }

  function planWalls(layout: Layout, op: Extract<LayoutOp, { t: 'wall.add' | 'wall.del' }>): WallPlan {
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
    const edge = mapOf(layout.map) !== 'v1' ? SHARE_MIN : 0;
    const code = wasm.layout_check(ops[op], plots, rooms, walls.length, row - firstFoot, edge, FACE_ROWS);
    if (code === 0) return { ok: true };
    const reason = refusals[code - 1];
    if (!reason) throw new RangeError('Invalid geometry result');
    return { ok: false, reason };
  }

  function checkRoom(layout: Layout, r: TileRect, decor: readonly Anchor[], ignore?: number): Check {
    const bounds = checkRoomBounds(layout, r, ignore);
    return bounds.ok ? inspect('room', layout, r, decor, undefined, ignore) : bounds;
  }

  function checkRoomEdit(layout: Layout, id: number, r: TileRect, decor: readonly Anchor[]): Check {
    const old = layout.rooms.find((q) => q.id === id);
    if (!old) return { ok: false, reason: 'missing' };
    const bounds = checkRoomBounds(layout, r, id);
    return bounds.ok ? inspect('edit', layout, r, decor, old) : bounds;
  }

  function checkRoomMove(layout: Layout, id: number, x: number, y: number, decor: readonly Anchor[]): Check {
    const old = layout.rooms.find((q) => q.id === id);
    if (!old) return { ok: false, reason: 'missing' };
    const r = { x, y, w: old.w, h: old.h };
    const bounds = checkRoomBounds(layout, r, id);
    return bounds.ok ? inspect('move', layout, r, decor, old) : bounds;
  }

  function checkCorridor(layout: Layout, r: TileRect, decor: readonly Anchor[], wide = false): Check {
    const bounds = checkCorridorBounds(layout, r, wide);
    return bounds.ok ? inspect('corridor', layout, r, decor) : bounds;
  }

  function checkWall(layout: Layout, r: TileRect, decor: readonly Anchor[]): Check {
    const bounds = checkWallBounds(r);
    if (!bounds.ok) return bounds;
    const verdict = inspect('wall', layout, r, decor);
    return verdict.ok && (layout.walls ?? []).length >= MAX_WALLS ? { ok: false, reason: 'limit' } : verdict;
  }

  /** Use the cut itself as the hit test, so validation never repacks the same walls. */
  function checkedWalls(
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

  function orphanDoors(layout: Layout) {
    const doors = layout.doors ?? [];
    if (!doors.length) return [];
    const count = doorQuery(layout, 0, 0, true);
    if (count !== doors.length) throw new RangeError('Invalid door count');
    const flags = bytes();
    return doors.filter((_, i) => !!flags[i]);
  }

  function doorsGoingWith(layout: Layout, room: Room, also: readonly number[] = []) {
    return collectDoors(layout, room, also, orphanDoors);
  }

  // Manual doors use a nonpositive marker. Positive corridor IDs always win
  // where a door and corridor coincide. The mask is a value, never a Wasm view.
  function doorwayProbe(layout: Layout, tx: number, ty: number) {
    if (layout.corridors.some((c) => c.id <= 0) || layout.rooms.some((r) => r.id < 0))
      return deriveProbe(layout, tx, ty);
    const mask = doorQuery(layout, tx, ty, false);
    return (x: number, y: number) => {
      const code = (mask >> (2 * (3 * (y - ty + 1) + (x - tx + 1)))) & 3;
      return code === 2 ? 1 : code === 1 ? -1 : undefined;
    };
  }

  function toggleDoor(layout: Layout, tx: number, ty: number) {
    return resolveDoor(layout, tx, ty, doorwayProbe);
  }

  function checkWallDel(layout: Layout, rect: TileRect): Check {
    const result = checkedWalls(layout, { ...rect, t: 'wall.del' }, []);
    return result.ok ? { ok: true } : result;
  }
  return {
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
    checkWallDel,
  };
}
