// Which frame of the character sheet a fighter shows: the pack's own fight rows (throw, hit, punch, stab, grab gun, gun
// idle, shoot, hurt) of the full sheet. No canvas here, so it is easy to test; art/pose-sprite.ts draws the frame.
import { type FightItemId, facingVector } from '@tangwong/protocol';
import { DIR_INDEX, type Dir } from '../art/poses';

/** Rows of the full sheet (see Spritesheet_animations_GUIDE) and how many frames each direction has. */
export const FIGHT_ROWS = {
  throw: { row: 12, per: 14 },
  hit: { row: 13, per: 6 },
  punch: { row: 14, per: 6 },
  stab: { row: 15, per: 6 },
  grab: { row: 16, per: 4 },
  gun: { row: 17, per: 6 },
  shoot: { row: 18, per: 3 },
  hurt: { row: 19, per: 3 },
  lift: { row: 11, per: 14 },
  /** Drinking: the phone row (one strip, facing the camera); the phone in its picture is covered by the bottle. */
  drink: { row: 6, per: 12 },
  pick: { row: 9, per: 12 },
} as const;
/** The stab row keeps its knife and slash on a second set of cells this many columns to the right. */
export const STAB_EFFECT = 24;

export type FightMove = keyof typeof FIGHT_ROWS;
const GUNS: ReadonlySet<FightItemId> = new Set(['gun', 'wgun', 'popper']);
export const isGunItem = (id: FightItemId): boolean => GUNS.has(id);

/** The move a swing of this item plays, and how long it lasts (ms). */
export function swingMove(item: FightItemId): { move: FightMove; ms: number } | null {
  if (item === 'hand') return { move: 'punch', ms: 360 };
  if (item === 'knife') return { move: 'stab', ms: 420 };
  if (GUNS.has(item)) return { move: 'shoot', ms: 300 };
  if (item === 'balloon' || item === 'flour') return { move: 'throw', ms: 640 };
  if (item === 'potion') return { move: 'drink', ms: 1300 };
  if (item === 'speed') return { move: 'pick', ms: 840 };
  if (item === 'helmet' || item === 'shield') return null;
  return { move: 'hit', ms: 420 };
}
export const swingMs = (item: FightItemId): number => swingMove(item)?.ms ?? 260;
/** The frame of the lift row (11) where both arms are up in front of the body: held the whole time a guard is up. */
export const GUARD_FRAME = 7;
export const GRAB_MS = 400;
/** Picking a thing up from the stall's table. */
export const PICK_MS = 720;

export interface FightFrame {
  row: number;
  col: number;
  /** A second cell drawn over the first (the knife of a stab). */
  eff?: number;
  /** Where the top-left of the potion bottle goes in the cell (it covers the phone of the drinking frames). */
  bottle?: { x: number; y: number };
}

/** The bottle's place on each frame of the phone row (frames 0 and 11 have no phone in the hand). It covers every blue pixel of the phone and the outline around it, on every body. */
export const BOTTLE_AT: Record<number, { x: number; y: number }> = {
  1: { x: 0, y: 21 },
  2: { x: 1, y: 20 },
  3: { x: 3, y: 19 },
  4: { x: 3, y: 19 },
  5: { x: 3, y: 19 },
  6: { x: 3, y: 19 },
  7: { x: 3, y: 19 },
  8: { x: 3, y: 19 },
  9: { x: 1, y: 20 },
  10: { x: 0, y: 21 },
};

const at = (move: FightMove, dir: Dir, i: number): FightFrame => {
  const { row, per } = FIGHT_ROWS[move];
  if (move === 'drink') {
    const col = Math.max(0, Math.min(per - 1, i));
    const bottle = BOTTLE_AT[col];
    return bottle ? { row, col, bottle } : { row, col };
  }
  const col = DIR_INDEX[dir] * per + Math.max(0, Math.min(per - 1, i));
  return move === 'stab' ? { row, col, eff: STAB_EFFECT + col } : { row, col };
};

/** The frame of a hurt person `elapsed` ms after the blow, over `ms`. */
export const hurtFrame = (dir: Dir, elapsed: number, ms: number): FightFrame =>
  at('hurt', dir, Math.floor((elapsed / ms) * FIGHT_ROWS.hurt.per));

/**
 * The frame for a fighter now: the swing that is playing, else a gun stance while a gun is held and they stand still
 * (grabbing it for a moment, then idling), else none (the ordinary walking or idle picture).
 */
export function fightPoseFrame(o: {
  item: FightItemId;
  dir: Dir;
  moving: boolean;
  now: number;
  swing?: { at: number; item: FightItemId };
  heldAt: number;
  /** When they last bought something at the stall (0 when never). */
  pickAt?: number;
  /** A guard is up: the arms stay raised in front (a frame of the lift row). */
  guard?: boolean;
}): FightFrame | null {
  if (o.guard) return at('lift', o.dir, GUARD_FRAME);
  if (o.swing) {
    const sm = swingMove(o.swing.item);
    const el = o.now - o.swing.at;
    if (sm && el >= 0 && el < sm.ms) return at(sm.move, o.dir, Math.floor((el / sm.ms) * FIGHT_ROWS[sm.move].per));
  }
  if (o.pickAt && !o.moving) {
    const el = o.now - o.pickAt;
    if (el >= 0 && el < PICK_MS) return at('pick', o.dir, Math.floor((el / PICK_MS) * FIGHT_ROWS.pick.per));
  }
  if (isGunItem(o.item) && !o.moving) {
    const held = o.now - o.heldAt;
    if (held >= 0 && held < GRAB_MS) return at('grab', o.dir, Math.floor((held / GRAB_MS) * FIGHT_ROWS.grab.per));
    return at('gun', o.dir, Math.floor(o.now / 150) % FIGHT_ROWS.gun.per);
  }
  return null;
}

// ---------- where the hand is ----------

/**
 * The striking hand in each frame of the hit row (13), read off the sheet: cell coordinates (16 x 32, feet at the bottom),
 * for the swing's six frames. A thing held for a swing is gripped here and turned by HIT_PHI. Left is right mirrored.
 */
export const HIT_HAND: Record<Dir, ReadonlyArray<readonly [number, number]>> = {
  right: [
    [11, 26],
    [10, 26],
    [9, 26],
    [15, 25],
    [15, 26],
    [11, 26],
  ],
  left: [
    [4, 26],
    [5, 26],
    [6, 26],
    [0, 25],
    [0, 26],
    [4, 26],
  ],
  up: [
    [14, 26],
    [14, 26],
    [15, 27],
    [15, 23],
    [15, 24],
    [15, 27],
  ],
  down: [
    [14, 27],
    [15, 27],
    [15, 27],
    [13, 27],
    [13, 27],
    [14, 27],
  ],
};
/** Where the business end of a held thing points in each frame of the swing (degrees on the screen, 0 = right, -90 = up), as seen facing right: wound up behind, brought down in front, drawn back. */
export const HIT_PHI = [-80, -105, -130, -25, 35, -45] as const;
/** The hand of someone who holds a thing and is not swinging it. */
export const restHand = (dir: Dir): readonly [number, number] => HIT_HAND[dir][0]!;

/** The way a facing (0..7) looks on the sheet. */
export const dirOfFacing = (facing: number): Dir => {
  const v = facingVector(facing);
  return v.x > 0.5 ? 'right' : v.x < -0.5 ? 'left' : v.y > 0 ? 'down' : 'up';
};
