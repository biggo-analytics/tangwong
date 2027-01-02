// Nobody cuts a doorway into somebody else's room: its lock would be worth nothing. A doorway comes from a door (by
// hand, with a ready-made room or a plan) or from a corridor that meets a wall, and a wall two rooms share belongs to
// both. The house refuses such a step and the page's preview says so, with these rules; who may overrule an owner is the
// caller's question.
import { derive, type Layout, overlaps, sharedRects, type TileRect, wallsOfRoom } from './layout';

const theirRooms = (layout: Layout, uid: string) => layout.rooms.filter((q) => q.owner && q.owner !== uid);

/** Is one of these doors in the wall of a room that is somebody else's? */
export const doorsIntoOwned = (layout: Layout, doors: readonly TileRect[], uid: string): boolean =>
  theirRooms(layout, uid).some((q) => doors.some((d) => overlaps(d, q)));

/** Would the step from `before` to `after` open a tile of somebody else's room that was closed? */
export function opensIntoOwned(before: Layout, after: Layout, uid: string): boolean {
  const theirs = theirRooms(after, uid);
  if (!theirs.length) return false;
  const open = (layout: Layout) => {
    const out = new Set<string>();
    for (const d of derive(layout).doors)
      for (let x = d.x; x < d.x + d.w; x++)
        for (let y = d.y; y < d.y + d.h; y++)
          if (theirs.some((q) => overlaps({ x, y, w: 1, h: 1 }, q))) out.add(`${x},${y}`);
    return out;
  };
  const was = open(before);
  return [...open(after)].some((t) => !was.has(t));
}

/** The layout with these things built too (their ids are made up: only the openings are asked about). */
export function plusBuilt(
  layout: Layout,
  add: { rooms?: TileRect[]; corridors?: TileRect[]; walls?: TileRect[]; doors?: TileRect[] },
): Layout {
  let id = 2_000_000_000;
  const numbered = (list: TileRect[] = []) => list.map(({ x, y, w, h }) => ({ id: ++id, x, y, w, h }));
  return {
    ...layout,
    rooms: [...layout.rooms, ...numbered(add.rooms).map((r) => ({ ...r, name: '', floor: 0, wall: 0 }))],
    corridors: [...layout.corridors, ...numbered(add.corridors).map((c) => ({ ...c, floor: 0 }))],
    walls: [...(layout.walls ?? []), ...numbered(add.walls)],
    doors: [...(layout.doors ?? []), ...numbered(add.doors)],
  };
}

/**
 * The layout after one room is resized (ปรับห้อง) or moved (ย้ายห้อง). A moved room takes its partitions and the doors
 * inside it along; a door on a line it shared with a neighbour closes, as the house does it.
 */
export function roomChanged(layout: Layout, id: number, to: TileRect, moved: boolean): Layout {
  const old = layout.rooms.find((q) => q.id === id);
  if (!old) return layout;
  const rooms = layout.rooms.map((q) => (q.id === id ? { ...q, x: to.x, y: to.y, w: to.w, h: to.h } : q));
  if (!moved) return { ...layout, rooms };
  const shift = <T extends TileRect>(r: T): T => ({ ...r, x: r.x + to.x - old.x, y: r.y + to.y - old.y });
  const inside = (d: TileRect) =>
    d.x >= old.x && d.y >= old.y && d.x + d.w <= old.x + old.w && d.y + d.h <= old.y + old.h;
  const lines = sharedRects(layout, old);
  const mine = new Set(wallsOfRoom(layout, old).map((s) => s.id));
  return {
    ...layout,
    rooms,
    walls: (layout.walls ?? []).map((s) => (mine.has(s.id) ? shift(s) : s)),
    doors: (layout.doors ?? []).flatMap((d) => (inside(d) ? [shift(d)] : lines.some((l) => overlaps(d, l)) ? [] : [d])),
  };
}
