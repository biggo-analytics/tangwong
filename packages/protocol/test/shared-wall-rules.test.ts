import { describe, expect, it } from 'vitest';
import { checkLandDel, derive, doorsGoingWith, EMPTY_LAYOUT, type Layout, sharedRects, toggleDoor } from '../src';

const land = (w = 60, h = 60): Layout => ({
  ...EMPTY_LAYOUT,
  map: 'v2',
  land: [{ id: 1, x: 0, y: -h, w, h }],
});
const room = (id: number, x: number, y: number, w: number, h: number) => ({
  id,
  name: `r${id}`,
  x,
  y,
  w,
  h,
  floor: 0,
  wall: 0,
});
/** Wall tiles as "tx,ty" keys (the part and end do not matter for whole or not). */
const wallKeys = (l: Layout) => new Set(derive(l).walls.map((w) => `${w.tx},${w.ty}`));

describe('deleting or moving a room that shares a wall leaves the neighbour whole', () => {
  const sideBySide = (): Layout => ({
    ...land(),
    rooms: [room(1, 10, -30, 8, 8), room(2, 17, -30, 8, 8)],
    // a door in the shared column, and the left room's own door (to the open) in its west wall
    doors: [
      { id: 1, x: 17, y: -26, w: 1, h: 2 },
      { id: 2, x: 10, y: -26, w: 1, h: 2 },
    ],
  });
  const stacked = (): Layout => ({
    ...land(),
    rooms: [room(1, 10, -30, 8, 8), room(2, 10, -23, 8, 8)],
    // the lower room's north doorway (rows -23 and -22) is in the wall the two share
    doors: [{ id: 1, x: 13, y: -23, w: 2, h: 2 }],
  });

  it('sharedRects lists the lines a room shares (a map v2 house only)', () => {
    expect(sharedRects(sideBySide(), sideBySide().rooms[1]!)).toEqual([{ x: 17, y: -30, w: 1, h: 8 }]);
    expect(sharedRects({ ...sideBySide(), map: undefined }, sideBySide().rooms[1]!)).toEqual([]);
    expect(sharedRects(sideBySide(), sideBySide().rooms[1]!, [1])).toEqual([]);
  });

  it('the doors in the shared wall go with the deleted room, the neighbour keeps its other doors', () => {
    const lay = sideBySide();
    expect(doorsGoingWith(lay, lay.rooms[1]!).map((d) => d.id)).toEqual([1]);
    expect(doorsGoingWith(lay, lay.rooms[0]!).map((d) => d.id)).toEqual([1, 2]);
  });

  it('after the right room goes, the left room has every wall tile of a room standing alone, and no doorway in the shared wall', () => {
    const lay = sideBySide();
    const gone = new Set(doorsGoingWith(lay, lay.rooms[1]!).map((d) => d.id));
    const rest: Layout = { ...lay, rooms: [lay.rooms[0]!], doors: lay.doors!.filter((d) => !gone.has(d.id)) };
    const alone: Layout = { ...lay, rooms: [lay.rooms[0]!], doors: [{ id: 2, x: 10, y: -26, w: 1, h: 2 }] };
    expect(wallKeys(rest)).toEqual(wallKeys(alone));
    expect(derive(rest).holes.has('17,-26')).toBe(false);
    // (a door that stayed would have left a hole in the wall)
    const kept: Layout = { ...lay, rooms: [lay.rooms[0]!] };
    expect(derive(kept).holes.has('17,-26')).toBe(true);
  });

  it('stacked: deleting the upper room closes the doorway in the lower room north wall, deleting the lower one the same', () => {
    const lay = stacked();
    expect(doorsGoingWith(lay, lay.rooms[0]!).map((d) => d.id)).toEqual([1]);
    expect(doorsGoingWith(lay, lay.rooms[1]!).map((d) => d.id)).toEqual([1]);
    const rest: Layout = { ...lay, rooms: [lay.rooms[1]!], doors: [] };
    expect(derive(rest).holes.size).toBe(0);
    const full = wallKeys({ ...lay, rooms: [lay.rooms[1]!], doors: [] });
    expect(wallKeys(rest)).toEqual(full);
  });

  it('a door of a plan room to a hallway stays when its neighbour goes', () => {
    const lay: Layout = {
      ...sideBySide(),
      corridors: [{ id: 1, x: 8, y: -28, w: 2, h: 4, floor: 0 }],
    };
    const gone = doorsGoingWith(lay, lay.rooms[1]!);
    expect(gone.map((d) => d.id)).toEqual([1]);
  });

  it('does not touch the doors of a map v1 house (rooms never share there)', () => {
    const lay: Layout = {
      ...land(),
      map: undefined,
      rooms: [room(1, 10, -30, 8, 8)],
      doors: [{ id: 3, x: 10, y: -26, w: 1, h: 2 }],
    };
    expect(doorsGoingWith(lay, lay.rooms[0]!).map((d) => d.id)).toEqual([3]);
  });
});

describe('the hand door tool on a wall two rooms share', () => {
  it('opens a doorway that is a side-wall doorway of both rooms', () => {
    const lay: Layout = { ...land(), rooms: [room(1, 10, -30, 8, 8), room(2, 17, -30, 8, 8)] };
    expect(toggleDoor(lay, 17, -27)).toMatchObject({ ok: true, action: 'add', rect: { x: 17, w: 1, h: 2 } });
  });
  it('refuses (or shifts) a doorway that would cut the neighbour corner or north wall rows', () => {
    // the right room starts 3 rows lower: the shared column is only wall of its own from row -27 on (rows -27, -26 are its
    // north wall, and -25 its first row of side wall), and ends where the left room's floor ends
    const lay: Layout = { ...land(), rooms: [room(1, 10, -30, 8, 8), room(2, 17, -27, 8, 8)] };
    // tapping the left room's wall at the top of the shared column (-26) would cut the right room's north wall
    const top = toggleDoor(lay, 17, -26);
    expect(top).toMatchObject({ ok: false, reason: 'not_wall' });
    // lower down both rooms have side wall there
    const mid = toggleDoor(lay, 17, -24);
    expect(mid).toMatchObject({ ok: true, action: 'add' });
    if (mid.ok && mid.action === 'add') {
      expect(mid.rect.y).toBeGreaterThanOrEqual(-27 + 2);
      expect(mid.rect.y + mid.rect.h - 1).toBeLessThanOrEqual(-27 + 8 - 2);
    }
  });
  it('closes a doorway in the shared wall again from either side', () => {
    const lay: Layout = {
      ...land(),
      rooms: [room(1, 10, -30, 8, 8), room(2, 17, -30, 8, 8)],
      doors: [{ id: 4, x: 17, y: -26, w: 1, h: 2 }],
    };
    expect(toggleDoor(lay, 17, -25)).toMatchObject({ ok: true, action: 'remove', id: 4 });
  });
});

describe('checkLandDel with rooms that share walls', () => {
  it('a plot stays while any room or its face stands on it, and goes once the last room is gone', () => {
    const lay: Layout = { ...land(), rooms: [room(1, 10, -30, 8, 8), room(2, 17, -30, 8, 8)] };
    expect(checkLandDel(lay, 1, [])).toEqual({ ok: false, reason: 'plot_busy' });
    expect(checkLandDel({ ...lay, rooms: [lay.rooms[1]!] }, 1, [])).toEqual({ ok: false, reason: 'plot_busy' });
    expect(checkLandDel({ ...lay, rooms: [] }, 1, [])).toEqual({ ok: true });
  });
  it('a stacked pair keeps the plot under the upper room face busy even after the lower room goes', () => {
    const lay: Layout = { ...land(), rooms: [room(1, 10, -30, 8, 8), room(2, 10, -23, 8, 8)] };
    expect(checkLandDel({ ...lay, rooms: [lay.rooms[0]!] }, 1, [])).toEqual({ ok: false, reason: 'plot_busy' });
  });
});
