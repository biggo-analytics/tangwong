import { describe, expect, it } from 'vitest';
import {
  checkPrefab,
  defaultPrefabDoors,
  doorAim,
  doorShown,
  doorsIntoOwned,
  type Layout,
  opensIntoOwned,
  PREFABS,
  plusBuilt,
  prefabById,
  prefabPiecesFor,
  roomChanged,
  toggleDoor,
} from '../src';

const empty: Layout = { ver: 0, land: [{ id: 1, x: 60, y: 0, w: 64, h: 48 }], rooms: [], corridors: [] };
const living = prefabById('farm-living')!;
const office = prefabById('space-office')!;

describe('the door a ready-made room comes with', () => {
  it('is one door on the front wall, not a side door meant for the whole plan', () => {
    expect(defaultPrefabDoors(empty, living, 70, 10)).toEqual([{ x: 77, y: 19, w: 2, h: 1 }]);
  });

  it('is on the back wall when furniture leaves no way in at the front, without the picture behind it', () => {
    const doors = defaultPrefabDoors(empty, office, 70, 10);
    expect(doors).toEqual([{ x: 77, y: 10, w: 2, h: 2 }]);
    expect(prefabPiecesFor(office, doors, 70, 10).length).toBeLessThanOrEqual(office.pieces.length);
  });

  it('faces the nearest corridor', () => {
    const above: Layout = { ...empty, corridors: [{ id: 1, floor: 0, x: 66, y: 7, w: 24, h: 2 }] };
    expect(defaultPrefabDoors(above, prefabById('private-work')!, 70, 10)[0]).toMatchObject({ y: 10, h: 2 });
    const right: Layout = { ...empty, corridors: [{ id: 1, floor: 0, x: 87, y: 8, w: 2, h: 16 }] };
    expect(defaultPrefabDoors(right, living, 70, 10)).toEqual([{ x: 85, y: 16, w: 1, h: 2 }]);
  });

  it('is not added where a corridor already opens a doorway', () => {
    const into: Layout = { ...empty, corridors: [{ id: 1, floor: 0, x: 76, y: 18, w: 2, h: 5 }] };
    expect(defaultPrefabDoors(into, living, 70, 10)).toEqual([]);
  });

  it('is one door every template can be placed with', () => {
    for (const p of PREFABS) {
      expect(defaultPrefabDoors(empty, p, 70, 10), p.id).toHaveLength(1);
      expect(checkPrefab(empty, [], { t: 'room.prefab', prefab: p.id, x: 70, y: 10 }, 999), p.id).toEqual({
        ok: true,
      });
    }
  });
});

describe("the door beside a room that is somebody's", () => {
  const theirs = (owner?: string): Layout => ({
    ...empty,
    map: 'v3',
    rooms: [{ id: 1, name: '', x: 74, y: 4, w: 8, h: 7, floor: 0, wall: 0, ...(owner ? { owner } : {}) }],
  });

  it('is on another wall when the usual one would cut into it', () => {
    const study = prefabById('farm-office')!;
    // stacked under the room: the back wall is shared with it
    expect(defaultPrefabDoors(theirs(), study, 70, 10)).toEqual([{ x: 77, y: 10, w: 2, h: 2 }]);
    expect(defaultPrefabDoors(theirs('u1'), study, 70, 10)).toEqual([{ x: 86, y: 16, w: 1, h: 2 }]);
  });

  it('stays, for the house to judge, when no other wall has a way in', () => {
    const meeting = prefabById('farm-meeting')!;
    expect(defaultPrefabDoors(theirs('u1'), meeting, 81, 1)).toEqual([{ x: 81, y: 6, w: 1, h: 2 }]);
  });
});

describe('where the door tool points', () => {
  const house: Layout = { ...empty, rooms: [{ id: 1, name: '', x: 70, y: 10, w: 10, h: 8, floor: 0, wall: 0 }] };
  const open = (px: number, py: number) => {
    const at = doorAim(house, px, py);
    const r = toggleDoor(house, at.x, at.y);
    return r.ok ? r.rect : r.reason;
  };

  it('takes the pair nearest the pointer', () => {
    expect(open(74.2, 10.5)).toEqual({ x: 73, y: 10, w: 2, h: 2 });
    expect(open(74.8, 10.5)).toEqual({ x: 74, y: 10, w: 2, h: 2 });
    expect(open(70.5, 14.2)).toEqual({ x: 70, y: 13, w: 1, h: 2 });
    expect(open(70.5, 14.8)).toEqual({ x: 70, y: 14, w: 1, h: 2 });
  });

  it('takes the south wall when the pointer is on the tall face drawn under it', () => {
    for (const py of [17.5, 18.5, 19.5]) expect(open(74.8, py)).toEqual({ x: 74, y: 17, w: 2, h: 1 });
    expect(doorShown(house, { x: 74, y: 17, w: 2, h: 1 })).toEqual({ x: 74, y: 17, w: 2, h: 3 });
    expect(doorShown(house, { x: 74, y: 10, w: 2, h: 2 })).toEqual({ x: 74, y: 10, w: 2, h: 2 });
  });

  it('stays inside the wall next to a corner and snaps from just outside', () => {
    expect(open(71.1, 10.5)).toEqual({ x: 71, y: 10, w: 2, h: 2 });
    expect(open(78.9, 10.5)).toEqual({ x: 77, y: 10, w: 2, h: 2 });
    expect(open(74.8, 9.7)).toEqual({ x: 74, y: 10, w: 2, h: 2 });
    expect(open(74.8, 14.5)).toBe('not_wall');
  });

  it('closes the door under the pointer', () => {
    const made: Layout = { ...house, doors: [{ id: 5, x: 74, y: 17, w: 2, h: 1 }] };
    const at = doorAim(made, 75.5, 18.6);
    expect(toggleDoor(made, at.x, at.y)).toMatchObject({ ok: true, action: 'remove', id: 5 });
  });
});

describe("a door in the wall of somebody's room", () => {
  const room = { id: 1, name: '', x: 70, y: 10, w: 8, h: 7, floor: 0, wall: 0, owner: 'u1' };
  const house: Layout = { ...empty, map: 'v3', rooms: [room] };

  it('counts for everybody but the owner, from either side of the wall', () => {
    const shared = [{ x: 77, y: 12, w: 1, h: 2 }];
    expect(doorsIntoOwned(house, shared, 'u2')).toBe(true);
    expect(doorsIntoOwned(house, shared, 'u1')).toBe(false);
    expect(doorsIntoOwned(house, [{ x: 78, y: 12, w: 1, h: 2 }], 'u2')).toBe(false);
  });
});

describe('a doorway a corridor would make', () => {
  const room = { id: 1, name: '', x: 70, y: 4, w: 8, h: 7, floor: 0, wall: 0, owner: 'u1' };
  const house: Layout = { ...empty, map: 'v3', rooms: [room] };

  it('counts when it is new and in somebody else’s wall', () => {
    const into = plusBuilt(house, { corridors: [{ x: 77, y: 6, w: 6, h: 2 }] });
    expect(opensIntoOwned(house, into, 'u2')).toBe(true);
    expect(opensIntoOwned(house, into, 'u1')).toBe(false);
    expect(opensIntoOwned(into, into, 'u2')).toBe(false);
    expect(opensIntoOwned(house, plusBuilt(house, { corridors: [{ x: 90, y: 6, w: 6, h: 2 }] }), 'u2')).toBe(false);
  });

  it('is seen in a room built, moved or resized between a corridor and the wall', () => {
    const corridor = plusBuilt(house, { corridors: [{ x: 72, y: 12, w: 2, h: 8 }] });
    expect(opensIntoOwned(house, corridor, 'u2')).toBe(false);
    const between = { x: 70, y: 10, w: 8, h: 10 };
    expect(opensIntoOwned(corridor, plusBuilt(corridor, { rooms: [between] }), 'u2')).toBe(true);
    const away = plusBuilt(corridor, { rooms: [{ ...between, x: 90 }] });
    const id = away.rooms.at(-1)!.id;
    for (const moved of [true, false])
      expect(opensIntoOwned(away, roomChanged(away, id, between, moved), 'u2')).toBe(true);
  });
});
