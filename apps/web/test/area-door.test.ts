import { describe, expect, it } from 'vitest';
import { arrivalAt, DOOR_AGAIN, DOOR_HALF, type Door, findDoor, inDoorway, signPlace } from '../src/world/area-door';

const bounds = { x0: 0, y0: 0, x1: 320, y1: 240 };
const onMap = (x: number, y: number) => x >= 4 && y >= 4 && x <= 316 && y <= 236;
type Box = [number, number, number, number];
const inBox = (b: Box, x: number, y: number) => x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3];
/** Walls are not stood on, and no door or name goes over them. */
const world = (rooms: Box[]) => ({
  free: (x: number, y: number) => onMap(x, y) && !rooms.some((r) => inBox(r, x, y)),
  walled: (x: number, y: number) => rooms.some((r) => inBox(r, x, y)),
});

/** Every point of the opening and of the way in from it can be stood on. */
const passable = (d: { x: number; y: number }, free: (x: number, y: number) => boolean) => {
  for (let y = d.y - DOOR_AGAIN; y <= d.y; y += 2)
    for (let x = d.x - DOOR_HALF / 2; x <= d.x + DOOR_HALF / 2; x += 2) if (!free(x, y)) return false;
  return true;
};

describe('where an area door goes', () => {
  const from = { x: 160, y: 40 };
  it('is in the middle of the wanted edge when nothing is there', () => {
    const w = world([]);
    const d = findDoor(bounds, 's', from, w.free, w.walled)!;
    expect(d.x).toBe(160);
    expect(d.y).toBeGreaterThan(220);
  });

  it('moves along the edge when a room stands there, keeping the whole way through open', () => {
    const w = world([[100, 150, 220, 240]]);
    const d = findDoor(bounds, 's', from, w.free, w.walled)!;
    expect(passable(d, w.free)).toBe(true);
    expect(Math.abs(d.x - 160)).toBeGreaterThan(60);
  });

  it('takes only ground that can be walked to from where one comes in', () => {
    // a wall right across: the whole south edge is cut off
    const w = world([[0, 150, 320, 160]]);
    const d = findDoor(bounds, 's', from, w.free, w.walled)!;
    expect(d.y).toBeLessThan(150);
    expect(passable(d, w.free)).toBe(true);
  });

  it('finds a way through a corridor between two rooms', () => {
    const w = world([
      [0, 100, 130, 240],
      [190, 100, 320, 240],
    ]);
    const d = findDoor(bounds, 's', from, w.free, w.walled)!;
    expect(d.x).toBeGreaterThan(130 + DOOR_HALF - 1);
    expect(d.x).toBeLessThan(190 - DOOR_HALF + 1);
    expect(passable(d, w.free)).toBe(true);
  });

  it('fits at the end of a path two tiles wide', () => {
    const w = world([
      [0, 100, 143, 240],
      [177, 100, 320, 240],
    ]);
    const d = findDoor(bounds, 's', from, w.free, w.walled)!;
    expect(d.y).toBeGreaterThan(220);
    expect(Math.abs(d.x - 160)).toBeLessThan(12);
  });

  it('looks past a neck of land one tile wide, without putting the door in it', () => {
    // a neck 16 px wide joins the two parts; the body is 10 px wide, so the way is 6 px of free ground
    const free = (x: number, y: number) => onMap(x, y) && (y < 96 || y > 160 || (x >= 165 && x <= 171));
    const d = findDoor(bounds, 's', from, free, () => false)!;
    expect(d.y).toBeGreaterThan(200);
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
