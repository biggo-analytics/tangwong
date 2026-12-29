import { CAR_DIRS, carSeats } from '@tangwong/protocol';
import { describe, expect, it } from 'vitest';
import { CAR_SPEED, carBox, type DriveState, drive, exitSpots, steer, turned } from '../src/world/car';

const right = CAR_DIRS.indexOf('right');
const down = CAR_DIRS.indexOf('down');
const free = () => null;
const run = (s: DriveState, want: number | null, seconds: number) => {
  for (let i = 0; i < seconds * 60; i++) s = drive('car-1', s, want, 1 / 60, free).state;
  return s;
};

describe('driving', () => {
  it('picks up to twice a walk in about a second and rolls to a stop when let go', () => {
    const fast = run({ x: 0, y: 100, turn: right, speed: 0 }, right, 1.5);
    expect(fast.speed).toBe(CAR_SPEED);
    const stopped = run(fast, null, 1);
    expect(stopped.speed).toBe(0);
    expect(stopped.x).toBeGreaterThan(fast.x);
    expect(stopped.y).toBe(100);
  });

  it('stops where something stands, and says what', () => {
    const at = { x: 0, y: 100, turn: right, speed: 100 };
    const r = drive('car-1', at, right, 1 / 60, () => 'person');
    expect(r).toEqual({ state: { ...at, speed: 0 }, hit: 'person' });
  });

  it('turns about its own middle, and not at all without room', () => {
    const at = { x: 40, y: 200, turn: right, speed: 0 };
    const [x, y, w, h] = carBox('car-1', at);
    const [x2, y2, w2, h2] = carBox('car-1', turned('car-1', at, down));
    expect(Math.abs(x + w / 2 - (x2 + w2 / 2))).toBeLessThanOrEqual(1);
    expect(Math.abs(y + h / 2 - (y2 + h2 / 2))).toBeLessThanOrEqual(1);
    expect(drive('car-1', at, down, 1 / 60, () => 'wall').state).toEqual(at);
  });

  it('takes the stronger way of the joystick, lets people out beside the body, and counts seats', () => {
    expect(steer(0, 0)).toBeNull();
    expect(steer(-0.9, 0.3)).toBe(CAR_DIRS.indexOf('left'));
    expect(steer(0.2, -0.8)).toBe(CAR_DIRS.indexOf('up'));
    const [x, , w] = carBox('car-7', { x: 0, y: 100, turn: right });
    const spots = exitSpots('car-7', { x: 0, y: 100, turn: right });
    expect(spots.every((s) => s.x < x || s.x > x + w || s.y > 100 || s.y < 80)).toBe(true);
    expect([carSeats('car-1'), carSeats('car-7'), carSeats('chair'), carSeats('car-99')]).toEqual([2, 4, 0, 0]);
  });
});
