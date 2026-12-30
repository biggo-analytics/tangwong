// What can still move on a map nobody touches. The idle frame loop (see idleDue in engine.ts) repaints for what is on the
// screen, not for what happens out of sight. Pure functions on plain numbers, no canvas. The reaches are the ones render()
// draws with: whatever it could draw of a person, the loop looks at.
import { POSE_DEFS, type Pose } from '../art/poses';
import { DOOR_H, type DoorState, widthOf } from './auto-door';

/** The part of the map on the canvas (map px). */
export interface View {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** How far a person's drawing reaches from their feet (map px): sideways, up (a carried piece rides over the head) and down. */
export const BODY_X = 48;
export const BODY_UP = 90;
export const BODY_DOWN = 16;
/** A name tag, with its badges and bubbles, is left out when it would stand this far off the canvas (canvas px). */
export const TAG_X = 200;
export const TAG_UP = 140;
export const TAG_DOWN = 80;
/** From the feet up to the foot of the name tag (map px, rounded up). */
const TAG_LIFT = 28;
/** The picture of a door reaches this far past its opening (the wall ends beside it, an open leaf; see door-art.ts). */
const DOOR_REACH = 36;

/** Could anything of this person be on the canvas? `scale` is canvas px per map px, `lift` the height of what they carry over the head. */
export function personInView(at: { x: number; y: number }, v: View, scale: number, lift = 0): boolean {
  const side = Math.max(BODY_X, TAG_X / scale);
  return (
    at.x >= v.x0 - side &&
    at.x <= v.x1 + side &&
    at.y >= v.y0 - Math.max(BODY_DOWN, TAG_UP / scale) &&
    at.y <= v.y1 + Math.max(BODY_UP, TAG_DOWN / scale + TAG_LIFT + lift)
  );
}

export const doorInView = (d: Pick<DoorState, 'px' | 'top' | 'side'>, v: View): boolean =>
  d.px + widthOf(d) + DOOR_REACH >= v.x0 &&
  d.px - DOOR_REACH <= v.x1 &&
  d.top + DOOR_H + DOOR_REACH >= v.y0 &&
  d.top - DOOR_REACH <= v.y1;

export const lightInView = (l: { x: number; y: number; r: number }, v: View): boolean =>
  l.x + l.r >= v.x0 && l.x - l.r <= v.x1 && l.y + l.r >= v.y0 && l.y - l.r <= v.y1;

/** The long poses whose picture changes only with their frames (a sleeper's z's and a bobbing rod move all the time). */
const STEPPED: ReadonlySet<Pose> = new Set<Pose>(['phone', 'read']);

/** Which picture of a held pose shows after `elapsed` ms: the same number, the same picture. null for a pose that moves all the time. */
export const poseStep = (pose: Pose, elapsed: number): number | null =>
  STEPPED.has(pose) ? Math.floor(Math.max(0, elapsed) / POSE_DEFS[pose].ms) : null;
