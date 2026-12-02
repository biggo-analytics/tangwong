import { describe, expect, it } from 'vitest';
import {
  type Actor,
  CLOSE_DELAY,
  type DoorRules,
  type DoorState,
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
