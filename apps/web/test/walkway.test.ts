import { describe, expect, it } from 'vitest';
import type { Rect } from '../src/world/auto-door';
import { checkWalkway, nearestOpenSpot, type WalkMap, type WalkPiece } from '../src/world/walkway';

/** A room 12 x 10 tiles (192 x 160 px) under a 16 px wall with a doorway at x 16..48; people arrive above it. */
const DOOR: Rect = [16, 64, 32, 16];
const MAP: WalkMap = {
  bounds: { x0: 0, y0: 0, x1: 192, y1: 240 },
  isLand: (tx, ty) => tx >= 0 && tx < 12 && ty >= 0 && ty < 15,
  walls: [
    [0, 64, 16, 16],
    [48, 64, 144, 16],
  ],
  doors: [{ id: 'd', rect: DOOR, axis: 'ns' }],
  start: { x: 100, y: 30 },
};

const block = (x: number, y: number, w: number, h: number): WalkPiece => ({ solids: [[x, y, w, h]], seats: [] });
const chair = (id: string, x: number, y: number): WalkPiece => ({
  solids: [[x, y, 16, 6]],
  seats: [{ id, rect: [x, y, 16, 6] }],
});
/** Four walls of furniture close around the chair at (100, 150). */
const BOX = [block(80, 124, 56, 10), block(80, 172, 56, 10), block(80, 124, 10, 58), block(126, 124, 10, 58)];
const ids = (r: { lost: { id: string }[] }) => r.lost.map((l) => l.id);

describe('walkway', () => {
  it('says nothing about an open room', () => {
    const seat = chair('c', 100, 150);
    const result = checkWalkway(MAP, [seat], [seat, block(20, 180, 32, 16)]);
    expect(result).toEqual({ lost: [], floor: [], path: [] });
  });

  it('warns when a table seals the doorway, with the floor and the way that are gone', () => {
    const result = checkWalkway(MAP, [chair('c', 100, 150)], [chair('c', 100, 150), block(8, 82, 48, 24)]);
    expect(ids(result)).toContain('d');
    expect(result.path.length).toBeGreaterThan(1);
  });

  it('warns when the table leaves only a pocket behind the door', () => {
    // 20 px inside the door, closed at both ends: one can walk through the door, and no further
    const pocket = [block(0, 100, 64, 12), block(58, 80, 8, 32)];
    const result = checkWalkway(MAP, [], pocket);
    expect(ids(result)).toEqual(['d']);
    expect(result.floor.length).toBeGreaterThan(0);
  });

  it('warns when a chair is boxed in', () => {
    const seat = chair('c', 100, 150);
    const result = checkWalkway(MAP, [seat, ...BOX.slice(0, 3)], [seat, ...BOX]);
    expect(result.lost).toEqual([{ kind: 'seat', id: 'c', n: 1, x: 108, y: 153 }]);
  });

  it('warns about a new seat dropped where nobody can get to it', () => {
    expect(ids(checkWalkway(MAP, BOX, [...BOX, chair('new', 100, 150)]))).toEqual(['new']);
  });

  it('does not report what was already closed before the drop', () => {
    const old = [chair('c', 100, 150), ...BOX];
    expect(checkWalkway(MAP, old, [...old, block(20, 200, 32, 16)]).lost).toEqual([]);
  });

  it('still starts somewhere when a piece stands on the arrival point', () => {
    const seat = chair('c', 100, 150);
    expect(checkWalkway(MAP, [seat], [seat, block(90, 20, 24, 16)]).lost).toEqual([]);
  });

  it('finds the nearest spot that closes nothing', () => {
    const seat = chair('c', 100, 150);
    const table = (x: number, y: number) => block(x, y, 48, 24);
    const may = (x: number, y: number) => (x >= 0 && y >= 82 && x <= 144 && y <= 216 ? table(x, y) : null);
    const spot = nearestOpenSpot(MAP, [seat], [seat], { x: 8, y: 82 }, may)!;
    expect(spot).not.toBeNull();
    expect(checkWalkway(MAP, [seat], [seat, table(spot.x, spot.y)]).lost).toEqual([]);
    expect(Math.hypot(spot.x - 8, spot.y - 82)).toBeLessThanOrEqual(40);
    expect(nearestOpenSpot(MAP, [seat], [seat], { x: 8, y: 82 }, () => null)).toBeNull();
  });
});
