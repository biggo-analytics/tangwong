// Automatic doors of the room builder: when one opens, when it closes, where it can be walked through, and the small
// corner correction beside an open doorway. Pure functions on plain numbers (map px), no DOM; the drawing is in
// door-art.ts and the wiring in engine.ts. The rules are the ones approved in tall-wall-pilot.html.
import type { AutoDoor } from '@tangwong/protocol';

/** Frame 0 is closed and frame 7 is open; one frame lasts 60 ms. */
export const OPEN_LAST = 7;
export const FRAME_MS = 60;
/** Someone within this many px of the door's footprint opens it. */
export const TRIGGER = 16;
/** It closes this long after nobody is in range. */
export const CLOSE_DELAY = 500;
/** The face is 2 tiles tall; so is the door's footprint (32 × 32). */
export const DOOR_W = 32;
export const DOOR_H = 32;
/** The walkable gap between the jambs: the doorway's centre line, 8 px each side. */
export const GAP_HALF = 8;
/** The corner correction reaches this far from the centre line. */
export const NUDGE = 14;
/** From this frame on the door is open enough to walk through. */
export const WALK_FRAME = 6;

/** A side (west or east) door is one tile wide in a vertical wall, with the same 2 tile height. */
export const SIDE_W = 16;
/** The jamb at each end of an open side doorway (the wall ends above and below the opening). */
export const SIDE_JAMB = 4;
/** The footprint's width: 32 for a north or south door, 16 for a side door. */
export const widthOf = (d: Pick<AutoDoor, 'side'>) => (d.side === 'w' || d.side === 'e' ? SIDE_W : DOOR_W);

export type Rect = [number, number, number, number];
export interface Actor {
  x: number;
  y: number;
  uid?: string;
}
export interface DoorState extends AutoDoor {
  /** The frame, fractional while it moves (0 to 7). */
  f: number;
  /** How long nobody has been in range (ms). */
  empty: number;
}

/** Every room whose wall this door is in: one, or two for a door in a wall two rooms share (each one's lock applies to it). */
export const doorRooms = (d: Pick<AutoDoor, 'room' | 'also'>): number[] => [d.room, ...(d.also ?? [])];

export const doorKey = (d: Pick<AutoDoor, 'room' | 'side' | 'x' | 'y'>) => `${d.room}:${d.side}:${d.x},${d.y}`;

/** The doors of a layout as live state, keeping the frame of any door that was already there. */
export function liveDoors(auto: readonly AutoDoor[], old: readonly DoorState[] = []): DoorState[] {
  const was = new Map(old.map((d) => [doorKey(d), d]));
  return auto.map((a) => {
    const o = was.get(doorKey(a));
    return { ...a, f: o?.f ?? 0, empty: o?.empty ?? 1e9 };
  });
}

/** In range of the door: within TRIGGER px of its footprint (the actor's feet are at (x, y); the body stands above them). */
export const near = (d: DoorState, x: number, y: number) =>
  x >= d.px - TRIGGER &&
  x <= d.px + widthOf(d) + TRIGGER &&
  y >= d.top - TRIGGER - 16 &&
  y <= d.top + DOOR_H + TRIGGER + 16;

/** Standing in the doorway itself. */
export const inDoorway = (d: DoorState, x: number, y: number) =>
  x >= d.px && x <= d.px + widthOf(d) && y >= d.top - 18 && y <= d.top + DOOR_H + 6;

export const isOpen = (d: DoorState) => Math.floor(d.f) >= WALK_FRAME;

export interface DoorRules {
  /** Is the room locked (for everyone who is not allowed in)? Asked for each room of a door in a shared wall. */
  locked(room: number): boolean;
  /** May this actor go through this room's door when it is locked (its owner, or someone with a pass)? */
  may(room: number, a: Actor): boolean;
}

/**
 * One tick. A door opens (frame 0 to 7) while someone who may use it is in range, and closes 500 ms after the last one
 * left. It never closes on someone standing in the doorway. A locked room's door does not open for anyone who may not
 * use it; if it is locked while open it waits until the doorway is clear, then closes.
 */
export function stepDoors(doors: DoorState[], actors: readonly Actor[], dt: number, rules: DoorRules) {
  const rate = dt / FRAME_MS;
  for (const d of doors) {
    // Check locks once per tick, including both sides of a shared wall. A single actor
    // must hold all required passes. People without a pass can still block closing.
    const locked = rules.locked(d.room);
    const sharedLock = d.also?.some((room) => rules.locked(room));
    const left = d.px - TRIGGER;
    const right = d.px + widthOf(d) + TRIGGER;
    const top = d.top - TRIGGER - 16;
    const bottom = d.top + DOOR_H + TRIGGER + 16;
    let nearOk = false;
    for (const a of actors) {
      if (!(a.x >= left && a.x <= right && a.y >= top && a.y <= bottom)) continue;
      if (locked && !rules.may(d.room, a)) continue;
      if (sharedLock && d.also?.some((room) => rules.locked(room) && !rules.may(room, a))) continue;
      nearOk = true;
      break;
    }
    d.empty = nearOk ? 0 : d.empty + dt;
    let want = nearOk || (!locked && !sharedLock && d.empty < CLOSE_DELAY) ? OPEN_LAST : 0;
    if (d.f > 0 && !want && actors.some((a) => inDoorway(d, a.x, a.y))) want = d.f;
    d.f = d.f < want ? Math.min(want, d.f + rate) : Math.max(want, d.f - rate);
  }
}

/**
 * Where a door is solid, in map px: all of it while it is shut (or still opening), and only the wall strips beside the
 * 16 px gap between the jambs once it is open. (The wall above the doorway is not a door matter: a south door stands
 * in the tall face, a north door in the room's own wall, and the thin band is walkable only through the gap.) A side
 * door is solid in the same way, shut, and once open only its two jambs (4 px each) at the ends of the opening are.
 */
export function doorSolids(d: DoorState): Rect[] {
  if (!isOpen(d)) return [[d.px, d.top, widthOf(d), DOOR_H]];
  if (widthOf(d) === SIDE_W)
    return [
      [d.px, d.top, SIDE_W, SIDE_JAMB],
      [d.px, d.top + DOOR_H - SIDE_JAMB, SIDE_W, SIDE_JAMB],
    ];
  const half = DOOR_W / 2 - GAP_HALF;
  return [
    [d.px, d.top, half, DOOR_H],
    [d.px + DOOR_W - half, d.top, half, DOOR_H],
  ];
}

/**
 * The corner correction. Only for a walker who is blocked going up or down (not sideways) beside an open doorway that
 * he may use: he slides toward the doorway's centre line, at walking speed, from within NUDGE px of it. Returns the new
 * x, or null when nothing applies. Never anywhere else, and never when the door is shut or locked.
 */
export function nudgeX(
  doors: readonly DoorState[],
  x: number,
  y: number,
  dir: -1 | 1,
  step: number,
  usable: (d: DoorState) => boolean,
): number | null {
  for (const d of doors) {
    const c = d.px + DOOR_W / 2;
    const cy = d.top + DOOR_H / 2;
    if (widthOf(d) === SIDE_W || !isOpen(d) || !usable(d)) continue;
    if (Math.abs(x - c) > NUDGE || Math.abs(y - cy) > 40) continue;
    if (dir < 0 ? !(cy < y) : !(cy > y)) continue;
    const dx = c - x;
    const s = Math.min(Math.abs(dx), step);
    if (s > 0) return x + Math.sign(dx) * s;
  }
  return null;
}
