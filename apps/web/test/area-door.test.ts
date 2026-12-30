import { describe, expect, it } from 'vitest';
import {
  arrivalAt,
  DOOR_AGAIN,
  DOOR_HALF,
  type Door,
  findDoor,
  type Ground,
  inDoorway,
  signPlace,
} from '../src/world/area-door';

const bounds = { x0: 0, y0: 0, x1: 320, y1: 240 };
type Rect = readonly [x: number, y: number, w: number, h: number];
const onMap = (x: number, y: number) => x >= 4 && y >= 4 && x <= 316 && y <= 236;
/** A map with these rooms on it: they are not stood on, and no door or name goes over them. */
const world = (...rooms: Rect[]): Ground => ({
  bounds,
  land: onMap,
  solids: rooms,
  walled: (px, py) => rooms.some(([x, y, w, h]) => px >= x && px <= x + w && py >= y && py <= y + h),
});
/** Feet, 10 px wide and 4 deep, stand here. */
const free = (w: Ground, x: number, y: number) =>
  w.land(x, y) && !w.solids.some((s) => x - 5 < s[0] + s[2] && x + 5 > s[0] && y - 4 < s[1] + s[3] && y > s[1]);

/** Every point of the opening and of the way in from it can be stood on. */
const passable = (d: { x: number; y: number }, w: Ground) => {
  for (let y = d.y - DOOR_AGAIN; y <= d.y; y += 2)
    for (let x = d.x - DOOR_HALF / 2; x <= d.x + DOOR_HALF / 2; x += 2) if (!free(w, x, y)) return false;
  return true;
};

describe('where an area door goes', () => {
  const from = { x: 160, y: 40 };
  it('is in the middle of the wanted edge when nothing is there', () => {
    const d = findDoor(world(), 's', from)!;
    expect(d.x).toBe(160);
    expect(d.y).toBeGreaterThan(220);
    expect(findDoor(world(), 'w', from)).toMatchObject({ y: 120 });
    expect(findDoor(world(), 'e', from)!.x).toBeGreaterThan(300);
  });

  it('moves along the edge when a room stands there, keeping the whole way through open', () => {
    const w = world([100, 150, 120, 90]);
    const d = findDoor(w, 's', from)!;
    expect(passable(d, w)).toBe(true);
    expect(Math.abs(d.x - 160)).toBeGreaterThan(60);
  });

  it('takes only ground that can be walked to from where one comes in', () => {
    // a wall right across: the whole south edge is cut off
    const w = world([0, 150, 320, 10]);
    const d = findDoor(w, 's', from)!;
    expect(d.y).toBeLessThan(150);
    expect(passable(d, w)).toBe(true);
    // nowhere to stand at all
    expect(findDoor(world([0, 0, 320, 240]), 's', from)).toBeNull();
  });

  it('finds a way through a corridor between two rooms', () => {
    const w = world([0, 100, 130, 140], [190, 100, 130, 140]);
    const d = findDoor(w, 's', from)!;
    expect(d.x).toBeGreaterThan(130 + DOOR_HALF - 1);
    expect(d.x).toBeLessThan(190 - DOOR_HALF + 1);
    expect(passable(d, w)).toBe(true);
  });

  it('fits at the end of a path two tiles wide', () => {
    const w = world([0, 100, 142, 140], [178, 100, 142, 140]);
    const d = findDoor(w, 's', from)!;
    expect(d.y).toBeGreaterThan(220);
    expect(Math.abs(d.x - 160)).toBeLessThan(12);
  });

  it('looks past a neck of land one tile wide, without putting the door in it', () => {
    // a neck 16 px wide joins the two parts; the body is 10 px wide, so the way is 6 px of free ground
    const land = (x: number, y: number) => onMap(x, y) && (y < 96 || y > 160 || (x >= 165 && x <= 171));
    const d = findDoor({ ...world(), land }, 's', from)!;
    expect(d.y).toBeGreaterThan(200);
  });

  it('is where one can walk to, whatever stands on the map', () => {
    // the same maps every run
    let seed = 7;
    const random = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    let found = 0;
    for (let n = 0; n < 60; n++) {
      const things = Array.from({ length: 24 }, (): Rect => {
        const [w, h] = [8 + random() * 60, 4 + random() * 40];
        return [random() * (320 - w), 60 + random() * (180 - h), w, h];
      });
      const w = world(...things);
      const side = (['s', 'w', 'e', 'n'] as const)[n % 4]!;
      const d = findDoor(w, side, from);
      if (!d) continue;
      found++;
      // walk there in the same steps, one grid point after the other
      const seen = new Set<string>();
      const next = [];
      for (let y = from.y - 16; y <= from.y + 16; y += 8)
        for (let x = from.x - 16; x <= from.x + 16; x += 8) next.push([x, y]);
      for (const [x, y] of next as [number, number][]) {
        const key = `${x},${y}`;
        if (seen.has(key) || !free(w, x, y)) continue;
        seen.add(key);
        next.push([x + 8, y], [x - 8, y], [x, y + 8], [x, y - 8]);
      }
      expect(seen.has(`${d.x},${d.y}`)).toBe(true);
      if (side === 's') expect(passable(d, w)).toBe(true);
    }
    expect(found).toBeGreaterThan(40);
  });

  it('is walked through anywhere across its opening, and one arrives clear of it', () => {
    const d: Door = { x: 160, y: 232, side: 's', area: 1 };
    expect(inDoorway(d, 160 + DOOR_HALF, 232)).toBe(true);
    expect(inDoorway(d, 160, 232 - DOOR_AGAIN)).toBe(false);
    const at = arrivalAt(d);
    expect(inDoorway(d, at.x, at.y)).toBe(false);
  });
});

describe('where the sign of a door goes', () => {
  const view = { x0: 0, y0: 0, x1: 320, y1: 240 };
  const nowhere = () => false;
  /** The sign's box, clear of the way through the gate and wholly in view. */
  const fits = (d: Door, w: number, h: number, at: { x: number; y: number }) => {
    const inView = at.x - w / 2 >= 0 && at.x + w / 2 <= 320 && at.y - h / 2 >= 0 && at.y + h / 2 <= 240;
    const onWay = Math.abs(at.x - d.x) < w / 2 + DOOR_HALF && Math.abs(at.y - d.y) < h / 2 + DOOR_HALF;
    return inView && !onWay;
  };

  for (const [side, x, y] of [
    ['n', 160, 8],
    ['s', 160, 232],
    ['w', 8, 120],
    ['e', 312, 120],
  ] as const)
    it(`is beside a door on the ${side} side, in view and off the way through`, () => {
      const d: Door = { x, y, side, area: 1 };
      expect(fits(d, 90, 14, signPlace(d, 90, 14, view, nowhere)!)).toBe(true);
    });

  it('goes to the other side of the gate when the first one is out of view or over a room', () => {
    const nearEdge: Door = { x: 270, y: 232, side: 's', area: 1 };
    expect(signPlace(nearEdge, 90, 14, view, nowhere)!.x).toBeLessThan(270 - DOOR_HALF);
    const d: Door = { x: 160, y: 232, side: 's', area: 1 };
    expect(signPlace(d, 90, 14, view, (px) => px > 200)!.x).toBeLessThan(160 - DOOR_HALF);
  });

  it('is not drawn for a door out of view', () => {
    expect(signPlace({ x: 160, y: 400, side: 's', area: 1 }, 90, 14, view, nowhere)).toBeNull();
  });
});
