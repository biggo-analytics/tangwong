// Which frame of the character sheet a fighter shows: the pack's own fight rows (throw, hit, punch, stab, grab gun, gun
// idle, shoot, hurt) of the full sheet. No canvas here, so it is easy to test; art/pose-sprite.ts draws the frame.
import type { FightItemId } from '@tangwong/protocol';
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
} as const;
/** The stab row keeps its knife and slash on a second set of cells this many columns to the right. */
export const STAB_EFFECT = 24;

export type FightMove = keyof typeof FIGHT_ROWS;
const GUNS: ReadonlySet<FightItemId> = new Set(['gun', 'wgun', 'popper']);
export const isGunItem = (id: FightItemId): boolean => GUNS.has(id);

/** The move a swing of this item plays, and how long it lasts (ms). */
export function swingMove(item: FightItemId): { move: FightMove; ms: number } | null {
  if (item === 'hand') return { move: 'punch', ms: 330 };
  if (item === 'knife') return { move: 'stab', ms: 330 };
  if (GUNS.has(item)) return { move: 'shoot', ms: 240 };
  if (item === 'balloon' || item === 'flour') return { move: 'throw', ms: 420 };
  if (item === 'potion' || item === 'speed' || item === 'helmet' || item === 'shield') return null;
  return { move: 'hit', ms: 360 };
}
export const swingMs = (item: FightItemId): number => swingMove(item)?.ms ?? 260;
export const GRAB_MS = 360;

export interface FightFrame {
  row: number;
  col: number;
  /** A second cell drawn over the first (the knife of a stab). */
  eff?: number;
}

const at = (move: FightMove, dir: Dir, i: number): FightFrame => {
  const { row, per } = FIGHT_ROWS[move];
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
}): FightFrame | null {
  if (o.swing) {
    const sm = swingMove(o.swing.item);
    const el = o.now - o.swing.at;
    if (sm && el >= 0 && el < sm.ms) return at(sm.move, o.dir, Math.floor((el / sm.ms) * FIGHT_ROWS[sm.move].per));
  }
  if (isGunItem(o.item) && !o.moving) {
    const held = o.now - o.heldAt;
    if (held >= 0 && held < GRAB_MS) return at('grab', o.dir, Math.floor((held / GRAB_MS) * FIGHT_ROWS.grab.per));
    return at('gun', o.dir, Math.floor(o.now / 150) % FIGHT_ROWS.gun.per);
  }
  return null;
}
