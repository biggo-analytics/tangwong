import { describe, expect, it } from 'vitest';
import { derive, EMPTY_LAYOUT, type Layout, planById, planLand, planRoom, TILE } from '../src';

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
/** Wall tiles as "tx,ty" keys. */
const wallKeys = (l: Layout) => new Set(derive(l).walls.map((w) => `${w.tx},${w.ty}`));

describe('side doors are automatic doors', () => {
  const two = (): Layout => ({
    ...land(),
    rooms: [room(1, 10, -30, 8, 8), room(2, 17, -30, 8, 8)],
    doors: [{ id: 9, x: 17, y: -26, w: 1, h: 2 }],
  });
  it('a doorway in a wall column two rooms share is one door of 1 x 2 tiles, whichever room owns it', () => {
    const d = derive(two());
    const side = d.autoDoors.filter((q) => q.side === 'w' || q.side === 'e');
    expect(side).toHaveLength(1);
    expect(side[0]).toMatchObject({ x: 17, y: -26, w: 1, h: 2, px: 17 * TILE, top: -26 * TILE });
  });
  it('that one door belongs to both rooms (so the lock of either applies), listed once, whichever room is first', () => {
    for (const rooms of [two().rooms, [...two().rooms].reverse()]) {
      const d = derive({ ...two(), rooms }).autoDoors.filter((q) => q.side === 'w' || q.side === 'e');
      expect(d).toHaveLength(1);
      expect([d[0]!.room, ...(d[0]!.also ?? [])].sort()).toEqual([1, 2]);
    }
  });
  it('a door of one room has no other', () => {
    const lay: Layout = { ...land(), rooms: [room(1, 10, -30, 8, 8)], doors: [{ id: 9, x: 17, y: -26, w: 1, h: 2 }] };
    const d = derive(lay).autoDoors.filter((q) => q.side === 'w' || q.side === 'e');
    expect(d.map((q) => q.also)).toEqual([undefined]);
  });
  it('the closed picture shows the doorway as wall; the open geometry leaves it a hole', () => {
    const lay = two();
    expect(derive(lay).holes.has('17,-26')).toBe(true);
    expect(derive(lay, { closed: true }).holes.has('17,-26')).toBe(false);
    expect(wallKeys(lay).has('17,-26')).toBe(false);
    expect(derive(lay, { closed: true }).walls.some((w) => w.tx === 17 && w.ty === -26)).toBe(true);
  });
  it('a doorway a corridor cuts into the side wall of a room is a side door too, in 2-tile units', () => {
    const lay: Layout = {
      ...land(),
      rooms: [room(1, 10, -30, 8, 12)],
      corridors: [
        { id: 1, x: 18, y: -26, w: 4, h: 2, floor: 0 },
        { id: 2, x: 18, y: -24, w: 4, h: 2, floor: 0 },
      ],
    };
    // (two corridors one above the other across the wall: a doorway 4 tall, two 1 x 2 units, none twice)
    const side = derive(lay).autoDoors.filter((q) => q.side === 'w' || q.side === 'e');
    expect(side.map((q) => [q.x, q.y, q.side, q.w, q.h])).toEqual([
      [17, -26, 'e', 1, 2],
      [17, -24, 'e', 1, 2],
    ]);
  });
  it('the compact-c plan has a door for every side doorway of its private rooms, and the shared pantry and bath door once', () => {
    const plan = planById('compact-c', 'v2')!;
    const placed = plan.rooms.map((pr) => planRoom(pr)!);
    const lay: Layout = {
      ...land(80, 80),
      land: planLand({ ...EMPTY_LAYOUT, map: 'v2' }, plan).map((r, i) => ({ id: i + 1, ...r })),
      rooms: placed.map((p, i) => ({ id: i + 1, name: p.name, ...p.rect, floor: 0, wall: 0 })),
      corridors: plan.corridors.map((c, i) => ({ id: i + 1, ...c, floor: 0 })),
      doors: placed.flatMap((p) => p.doors).map((r, i) => ({ id: i + 1, ...r })),
    };
    const d = derive(lay);
    const side = d.autoDoors.filter((q) => q.side === 'w' || q.side === 'e');
    const keys = side.map((q) => `${q.x},${q.y}`);
    expect(new Set(keys).size).toBe(keys.length);
    // seven private rooms and the private room 8, the office, the meeting room, the pantry and the bath: each a side door,
    // and the pantry's door in the wall it shares with the bath is one more, once
    const sideDoorways = d.doors.filter((q) => !q.inner && (q.side === 'w' || q.side === 'e'));
    const unique = new Set(sideDoorways.map((q) => `${q.x},${q.y}`));
    expect(side).toHaveLength(unique.size);
    expect(unique.size).toBeGreaterThanOrEqual(12);
  });
});
