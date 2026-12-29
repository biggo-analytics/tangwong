// Driving, as arithmetic only: the engine says what stands in the way, this says where the car goes (tested on its own).
import { CAR_DIRS, type CarDir, carBodyDepth } from '@tangwong/protocol';
import { DECOR_BY_ID, decorSize } from '../art/decor';

/** Full speed (px/s): twice a walk. */
export const CAR_SPEED = 148;
const ACCEL = 160;
const BRAKE = 320;
/** How far (px) the car may be shifted to find room for turning. */
const NUDGES = [0, 8, -8, 16, -16, 26, -26, 38, -38];

export interface CarPose {
  /** The piece's place: the bottom-left corner of the picture of the view `turn` shows. */
  x: number;
  y: number;
  turn: number;
}
export interface DriveState extends CarPose {
  speed: number;
}
export type Blocker = 'wall' | 'person';
export type Box = [number, number, number, number];

const UNIT: Record<CarDir, [number, number]> = { right: [1, 0], down: [0, 1], left: [-1, 0], up: [0, -1] };

/**
 * A car's picture size on one view, from the catalog the screen already has. The house's ITEM_SIZES table holds the same
 * numbers (test/item-sizes.test.ts), but reading it here would put the whole table into the first page's script.
 */
export const carPicture = (item: string, turn: number) => decorSize(DECOR_BY_ID.get(item)!, turn);

/** The part of the car that stands on the ground: what blocks, and what it is blocked by. */
export function carBox(item: string, p: CarPose): Box {
  const { w, h } = carPicture(item, p.turn);
  const depth = carBodyDepth(h);
  return [p.x, p.y - depth, w, depth];
}

/** The same car turned where it stands, its body kept around the same middle. */
export function turned(item: string, p: CarPose, turn: number): CarPose {
  const [x, y, w, h] = carBox(item, p);
  const size = carPicture(item, turn);
  return {
    x: Math.round(x + w / 2 - size.w / 2),
    y: Math.round(y + h / 2 + carBodyDepth(size.h) / 2),
    turn,
  };
}

/** The way the walking input points, as one of the four a car takes; null for none. */
export function steer(vx: number, vy: number): number | null {
  if (!vx && !vy) return null;
  const dir: CarDir = Math.abs(vx) >= Math.abs(vy) ? (vx < 0 ? 'left' : 'right') : vy < 0 ? 'up' : 'down';
  return CAR_DIRS.indexOf(dir);
}

/** One frame of driving. `want` is the steering (null = let go); `blocked` says what stands where the car would be. */
export function drive(
  item: string,
  from: DriveState,
  want: number | null,
  dt: number,
  blocked: (p: CarPose) => Blocker | null,
): { state: DriveState; hit: Blocker | null } {
  let s = { ...from };
  let hit: Blocker | null = null;
  if (want !== null && want !== s.turn) {
    const base = turned(item, s, want);
    const along = CAR_DIRS[want] === 'left' || CAR_DIRS[want] === 'right';
    let found: CarPose | null = null;
    for (const n of NUDGES) {
      const p = along ? { ...base, x: base.x + n } : { ...base, y: base.y + n };
      const why = blocked(p);
      if (!why) {
        found = p;
        break;
      }
      hit = why;
    }
    if (!found) return { state: { ...s, speed: 0 }, hit };
    hit = null;
    s = { ...found, speed: s.speed * 0.4 };
  }
  s.speed = want === null ? Math.max(0, s.speed - BRAKE * dt) : Math.min(CAR_SPEED, s.speed + ACCEL * dt);
  if (!s.speed) return { state: s, hit };
  const [ux, uy] = UNIT[CAR_DIRS[s.turn]!];
  // whole pixels are kept by the caller's rounding when it reports; the state itself keeps fractions
  const next = { x: s.x + ux * s.speed * dt, y: s.y + uy * s.speed * dt, turn: s.turn };
  const why = blocked(next);
  if (why) return { state: { ...s, speed: 0 }, hit: why };
  return { state: { ...s, x: next.x, y: next.y }, hit };
}

/** Where one can stand after getting out: beside the body, on the left first. */
export function exitSpots(item: string, p: CarPose): { x: number; y: number }[] {
  const [x, y, w, h] = carBox(item, p);
  const cx = x + w / 2;
  const cy = y + h / 2 + 2;
  return [
    { x: x - 8, y: cy },
    { x: x + w + 8, y: cy },
    { x: cx, y: y + h + 7 },
    { x: cx, y: y - 3 },
    { x: x - 8, y: y + h },
    { x: x + w + 8, y: y + h },
  ];
}
