import { describe, expect, it } from 'vitest';
import {
  type Actor,
  CLOSE_DELAY,
  type DoorRules,
  type DoorState,
  doorRooms,
  doorSolids,
  FRAME_MS,
  liveDoors,
  nudgeX,
  stepDoors,
} from '../src/world/auto-door';

const door = (): DoorState[] => liveDoors([{ room: 1, side: 's', x: 64, y: 9, w: 2, h: 1, px: 1024, top: 160 }]);
const free: DoorRules = { locked: () => false, may: () => true };
const run = (d: DoorState[], who: Actor[], ms: number, rules: DoorRules = free) => {
  for (let t = 0; t < ms; t += 10) stepDoors(d, who, 10, rules);
};
const at = { x: 1040, y: 215 }; // right under the door
const far = { x: 1040, y: 400 };

describe('automatic doors', () => {
  it('stay shut and solid until someone is near', () => {
    const d = door();
    run(d, [far], 1000);
    expect(d[0]!.f).toBe(0);
    expect(doorSolids(d[0]!)).toEqual([[1024, 160, 32, 32]]);
  });

  it('open through the 8 frames at 60 ms each when someone comes within 16 px of the footprint', () => {
    const d = door();
    run(d, [at], FRAME_MS * 4 + 10);
    expect(Math.floor(d[0]!.f)).toBe(4);
    run(d, [at], FRAME_MS * 4);
    expect(d[0]!.f).toBe(7);
    // open: only the 16 px between the jambs (centre +-8) is walkable
    expect(doorSolids(d[0]!)).toEqual([
      [1024, 160, 8, 32],
      [1048, 160, 8, 32],
    ]);
  });

  it('includes the trigger boundary on every side and excludes the next pixel', () => {
    const opens = (x: number, y: number) => {
      const doors = door();
      stepDoors(doors, [{ x, y }], FRAME_MS, free);
      return doors[0]!.f > 0;
    };
    expect(opens(1008, 128)).toBe(true);
    expect(opens(1072, 224)).toBe(true);
    expect(opens(1007, 128)).toBe(false);
    expect(opens(1073, 224)).toBe(false);
    expect(opens(1008, 127)).toBe(false);
    expect(opens(1072, 225)).toBe(false);
  });

  it('close 500 ms after nobody is in range, never on someone standing in the doorway', () => {
    const d = door();
    run(d, [at], 1000);
    run(d, [far], CLOSE_DELAY - 50);
    expect(d[0]!.f).toBe(7);
    run(d, [far], 50 + FRAME_MS * 8 + 20);
    expect(d[0]!.f).toBe(0);
    // someone in the doorway: it opens and stays open however long they stand, even with the delay long gone
    const e = door();
    const inside = { x: 1040, y: 170 };
    run(e, [inside], 1000);
    run(e, [inside], 3000);
    expect(e[0]!.f).toBe(7);
  });

  it('never open for a locked room, and stay solid', () => {
    const d = door();
    const locked: DoorRules = { locked: () => true, may: () => false };
    run(d, [at], 2000, locked);
    expect(d[0]!.f).toBe(0);
    expect(doorSolids(d[0]!)).toEqual([[1024, 160, 32, 32]]);
  });

  it('wait for a clear doorway when the room is locked while open, then close', () => {
    const d = door();
    run(d, [at], 1000);
    const locked: DoorRules = { locked: () => true, may: () => false };
    const inside = { x: 1040, y: 170 };
    run(d, [inside], 2000, locked);
    expect(d[0]!.f).toBe(7);
    run(d, [far], FRAME_MS * 8 + 50, locked);
    expect(d[0]!.f).toBe(0);
  });

  it('open for the owner of a locked room, not for a visitor', () => {
    const d = door();
    const rules: DoorRules = { locked: () => true, may: (_r, a) => a.uid === 'owner' };
    run(d, [{ ...at, uid: 'guest' }], 1000, rules);
    expect(d[0]!.f).toBe(0);
    run(d, [{ ...at, uid: 'owner' }], 1000, rules);
    expect(d[0]!.f).toBe(7);
  });
});

describe('the corner correction', () => {
  const open = () => {
    const d = door();
    run(d, [at], 1000);
    return d;
  };
  const yes = () => true;

  it('slides toward the centre line only beside an open doorway, within 14 px, going up or down', () => {
    const d = open();
    expect(nudgeX(d, 1050, 200, -1, 1.2, yes)).toBeCloseTo(1048.8);
    expect(nudgeX(d, 1030, 200, -1, 1.2, yes)).toBeCloseTo(1031.2);
    // never past the centre
    expect(nudgeX(d, 1040.5, 200, -1, 5, yes)).toBe(1040);
    // too far from the centre line
    expect(nudgeX(d, 1060, 200, -1, 1.2, yes)).toBeNull();
    // the door is behind the walker (walking away from it)
    expect(nudgeX(d, 1050, 100, -1, 1.2, yes)).toBeNull();
  });

  it('never at a shut door, a locked one, or far away', () => {
    expect(nudgeX(door(), 1050, 200, -1, 1.2, yes)).toBeNull();
    expect(nudgeX(open(), 1050, 200, -1, 1.2, () => false)).toBeNull();
    expect(nudgeX(open(), 1050, 400, -1, 1.2, yes)).toBeNull();
  });
});

describe('side doors (one tile wide, in a vertical wall)', () => {
  // a 1 x 2 tile doorway in an east wall at tile (7, 4): the door area is 16 x 32 at (112, 64)
  const side = (): DoorState[] => liveDoors([{ room: 2, side: 'e', x: 7, y: 4, w: 1, h: 2, px: 112, top: 64 }]);
  const hall = { x: 136, y: 84 }; // in the hallway beside it, within 16 px of the footprint
  const away = { x: 200, y: 84 };

  it('are shut and solid over their whole footprint until someone is near', () => {
    const d = side();
    run(d, [away], 1000);
    expect(d[0]!.f).toBe(0);
    expect(doorSolids(d[0]!)).toEqual([[112, 64, 16, 32]]);
  });

  it('open for someone who comes right up (the same 16 px as the others), leaving only the two 4 px jambs solid', () => {
    const d = side();
    run(d, [hall], FRAME_MS * 4 + 10);
    expect(Math.floor(d[0]!.f)).toBe(4);
    // not open enough to walk through yet: still solid
    expect(doorSolids(d[0]!)).toEqual([[112, 64, 16, 32]]);
    run(d, [hall], FRAME_MS * 4);
    expect(d[0]!.f).toBe(7);
    expect(doorSolids(d[0]!)).toEqual([
      [112, 64, 16, 4],
      [112, 92, 16, 4],
    ]);
    // a 10 x 4 foot box walks through the 24 px gap between the jambs
    const through = (y: number) =>
      doorSolids(d[0]!).every((s) => !(115 < s[0] + s[2] && 125 > s[0] && y - 4 < s[1] + s[3] && y > s[1]));
    expect(through(84)).toBe(true);
    expect(through(66)).toBe(false);
  });

  it('shut again 500 ms after the last one left, and never on someone standing in the doorway', () => {
    const d = side();
    run(d, [hall], 1000);
    run(d, [away], CLOSE_DELAY - 50);
    expect(d[0]!.f).toBe(7);
    run(d, [away], 50 + FRAME_MS * 8 + 20);
    expect(d[0]!.f).toBe(0);
    const e = side();
    const inside = { x: 120, y: 80 };
    run(e, [inside], 1000);
    run(e, [inside], 3000);
    expect(e[0]!.f).toBe(7);
  });

  it('stay shut and solid for a locked room, whoever is near, unless they may use it', () => {
    const d = side();
    run(d, [hall], 2000, { locked: () => true, may: () => false });
    expect(d[0]!.f).toBe(0);
    expect(doorSolids(d[0]!)).toEqual([[112, 64, 16, 32]]);
    // the owner, or someone let in, opens it
    run(d, [{ ...hall, uid: 'owner' }], 1000, { locked: () => true, may: (_r, a) => a.uid === 'owner' });
    expect(d[0]!.f).toBe(7);
  });

  it('have no corner correction (it is for walkers going up or down beside a north or south door)', () => {
    const d = side();
    run(d, [hall], 1000);
    expect(nudgeX(d, 120, 70, -1, 1.2, () => true)).toBeNull();
  });
});

describe('a side door in a wall two rooms share obeys the lock of both', () => {
  // room 1 owns the door in the data; room 2 is the room on its other side
  const shared = (): DoorState[] =>
    liveDoors([{ room: 1, also: [2], side: 'e', x: 7, y: 4, w: 1, h: 2, px: 112, top: 64 }]);
  const hall = { x: 136, y: 84 };
  const locks = (set: number[], owners: Record<number, string> = {}): DoorRules => ({
    locked: (r) => set.includes(r),
    may: (r, a) => owners[r] === a.uid,
  });

  it('lists both rooms', () => {
    expect(doorRooms(shared()[0]!)).toEqual([1, 2]);
    expect(doorRooms(liveDoors([{ room: 3, side: 's', x: 0, y: 0, w: 2, h: 1, px: 0, top: 0 }])[0]!)).toEqual([3]);
  });

  it('stays shut and solid when only the room it is not filed under is locked (the case that used to open)', () => {
    const d = shared();
    run(d, [{ ...hall, uid: 'guest' }], 2000, locks([2], { 2: 'owner2' }));
    expect(d[0]!.f).toBe(0);
    expect(doorSolids(d[0]!)).toEqual([[112, 64, 16, 32]]);
  });

  it('stays shut when only the room it is filed under is locked', () => {
    const d = shared();
    run(d, [{ ...hall, uid: 'guest' }], 2000, locks([1], { 1: 'owner1' }));
    expect(d[0]!.f).toBe(0);
  });

  it('opens for the owner of the one locked room, not for the owner of the other (unlocked) one passing as a guest', () => {
    const d = shared();
    const rules = locks([2], { 2: 'owner2' });
    run(d, [{ ...hall, uid: 'owner1' }], 1000, rules);
    expect(d[0]!.f).toBe(0);
    run(d, [{ ...hall, uid: 'owner2' }], 1000, rules);
    expect(d[0]!.f).toBe(7);
  });

  it('with both locked it needs the right to both, and with neither locked it opens for anyone', () => {
    const d = shared();
    const both = locks([1, 2], { 1: 'a', 2: 'b' });
    run(d, [{ ...hall, uid: 'a' }], 1000, both);
    expect(d[0]!.f).toBe(0);
    const open = shared();
    run(open, [{ ...hall, uid: 'guest' }], 1000, locks([]));
    expect(open[0]!.f).toBe(7);
  });

  it('never combines two passes held by different actors and rechecks both locks on the next tick', () => {
    const d = shared();
    const a = { x: 96, y: 32, uid: 'a' };
    const b = { x: 144, y: 128, uid: 'b' };
    const both = locks([1, 2], { 1: 'a', 2: 'b' });
    stepDoors(d, [a, b], 500, both);
    expect(d[0]!.f).toBe(0);
    stepDoors(d, [a, b], 500, locks([2], { 2: 'b' }));
    expect(d[0]!.f).toBe(7);
    stepDoors(d, [{ x: 112, y: 46, uid: 'guest' }], 500, both);
    expect(d[0]!.f).toBe(7);
    stepDoors(d, [{ x: 112, y: 45.99, uid: 'guest' }], FRAME_MS / 2, both);
    expect(d[0]!.f).toBe(6.5);
  });

  it('is shut for a guest even while open, once either room is locked and the doorway is clear', () => {
    const d = shared();
    run(d, [hall], 1000);
    expect(d[0]!.f).toBe(7);
    run(d, [{ x: 400, y: 84 }], FRAME_MS * 8 + 50, locks([2]));
    expect(d[0]!.f).toBe(0);
  });
});
